import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { PACKAGES, BRANCH_ID } from "@/modules/catalog/settings";
import { DAY, localStart } from "@/modules/booking/time";
import { dateKey, surchargeFor } from "@/modules/booking/prices";
import { rateFor } from "@/modules/pricing/pricing";
import { audit } from "./audit";
import { requireRole, type Actor } from "./orders";

const date = z.iso.date();
const packageCode = z.enum(PACKAGES);
const money = z.number().int().positive().max(100_000_000);
const contactPhone = z.string().trim().max(32).regex(/^[+\d ()-]*$/).refine((value) => {
  if (!value) return true;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && !value.slice(1).includes("+");
});
const contactLink = (provider: "facebook" | "messenger" | "zalo" | "maps") => z.string().trim().max(500).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname === "/") return false;
    const hosts = { facebook: ["facebook.com", "www.facebook.com", "m.facebook.com"],
      messenger: ["m.me", "messenger.com", "www.messenger.com"], zalo: ["zalo.me", "oa.zalo.me"], maps: ["maps.app.goo.gl", "maps.google.com"] };
    return hosts[provider].includes(url.hostname) || provider === "maps" &&
      (["google.com", "www.google.com", "goo.gl"].includes(url.hostname) && /^\/maps(?:\/|$)/.test(url.pathname));
  } catch { return false; }
});
const rateInput = z.object({ kind: z.literal("rate"), roomTypeId: z.string().max(64), package: packageCode,
  rule: z.enum(["BASE", "WEEKEND", "DATE"]), date: date.optional(), amount: money });
export const ratePreviewInput = z.object({ change: rateInput, previewDate: date });
const fields = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("hotel"), buffer: z.number().int().min(0).max(180), horizon: z.number().int().min(1).max(180),
    phone: z.string().max(32).regex(/^[+\d ()-]*$/), email: z.union([z.literal(""), z.email().max(254)]), policyVi: z.string().max(4000), policyEn: z.string().max(4000) }),
  z.object({ kind: z.literal("contact"), phone: contactPhone,
    email: z.union([z.literal(""), z.email().max(254)]), address: z.string().trim().max(240),
    facebook: contactLink("facebook"), messenger: contactLink("messenger"), zalo: contactLink("zalo"), maps: contactLink("maps") }),
  z.object({ kind: z.literal("package"), package: packageCode, duration: z.number().int().min(30).max(1440),
    interval: z.number().int().min(15).max(120), first: z.number().int().min(0).max(1439), last: z.number().int().min(0).max(1439) }),
  rateInput,
  z.object({ kind: z.literal("surcharge"), date, amount: z.number().int().min(0).max(100_000_000) }),
  z.object({ kind: z.literal("room"), roomId: z.string().max(64), code: z.string().trim().min(1).max(12), enabled: z.boolean() }),
  z.object({ kind: z.literal("type"), roomTypeId: z.string().max(64), name: z.string().trim().min(2).max(80),
    vi: z.string().max(1600), en: z.string().max(1600), amenitiesVi: z.string().max(800), amenitiesEn: z.string().max(800) }),
  z.object({ kind: z.literal("voucher"), code: z.string().regex(/^[A-Z0-9-]{3,24}$/), amount: money,
    maxUses: z.number().int().min(1).max(50_000), starts: date, ends: date, package: packageCode.optional(),
    roomTypeId: z.string().max(64).optional(), enabled: z.boolean() }),
]);
export const configInput = z.object({ revision: z.number().int().positive(), change: fields });

function rateCriteria(change: z.infer<typeof rateInput>) {
  if ((change.rule === "DATE") !== Boolean(change.date)) throw new Problem("INVALID_INPUT", 422);
  return { roomTypeId: change.roomTypeId, package: change.package, kind: change.rule, date: change.date ? dateKey(change.date) : null };
}

export async function previewRate(actor: Actor, { change, previewDate }: z.infer<typeof ratePreviewInput>) {
  requireRole(actor, ["OWNER"]);
  const criteria = rateCriteria(change);
  const client = db();
  const arrival = localStart(previewDate, "00:00");
  const now = new Date();
  const [type, surcharge, reserved] = await Promise.all([
    client.roomType.findFirst({ where: { id: criteria.roomTypeId, branchId: BRANCH_ID },
      select: { rates: { where: { package: criteria.package } } } }),
    surchargeFor(client, previewDate),
    client.booking.count({ where: { branchId: BRANCH_ID, room: { roomTypeId: criteria.roomTypeId }, package: criteria.package,
      startAt: { gte: arrival, lt: new Date(+arrival + DAY) },
      OR: [{ status: "PAID" }, { status: "HELD", holdExpiresAt: { gt: now } }] } }),
  ]);
  if (!type) throw new Problem("NOT_FOUND", 404);
  const proposed = { ...criteria, amount: change.amount };
  const remaining = type.rates.filter((rate) => rate.kind !== criteria.kind || rate.date?.valueOf() !== criteria.date?.valueOf());
  const current = rateFor(type.rates, criteria.package, previewDate);
  const next = rateFor([...remaining, proposed], criteria.package, previewDate);
  return { date: previewDate, current: current ? current.amount + surcharge : null,
    next: next ? next.amount + surcharge : null, applies: next === proposed, reserved };
}

export async function ownerConfig(actor: Actor) {
  requireRole(actor, ["OWNER"]);
  const client = db();
  const [branch, funds, review, vouchers, staff, surcharge] = await Promise.all([
    client.branch.findUniqueOrThrow({
      where: { id: BRANCH_ID },
      include: {
        packages: { orderBy: { code: "asc" } }, roomTypes: { include: { rates: true } },
        rooms: { orderBy: { code: "asc" }, include: { images: { orderBy: { position: "asc" } } } },
      },
    }),
    client.paymentAttempt.groupBy({ by: ["provider"], _sum: { amount: true }, where: { booking: { branchId: BRANCH_ID } } }),
    client.paymentEvent.findMany({ where: { status: "PENDING" }, take: 50, orderBy: { receivedAt: "desc" },
      select: { id: true, provider: true, transaction: true, amount: true, reason: true, bookingId: true, receivedAt: true } }),
    client.voucher.findMany({ where: { branchId: BRANCH_ID }, include: { _count: { select: { uses: true } } } }),
    client.staff.findMany({ orderBy: { username: "asc" }, select: { id: true, username: true, role: true, enabled: true } }),
    client.dateSurcharge.findMany({ where: { branchId: BRANCH_ID }, orderBy: { date: "asc" } }),
  ]);
  return { branch, funds, review, vouchers, staff, surcharge };
}

async function requireType(tx: Prisma.TransactionClient, id: string) {
  if (!await tx.roomType.findFirst({ where: { id, branchId: BRANCH_ID } })) throw new Problem("NOT_FOUND", 404);
}

function words(value: string) {
  return value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean).slice(0, 20);
}

export async function updateConfig(actor: Actor, value: z.infer<typeof configInput>) {
  requireRole(actor, ["OWNER"]);
  const change = value.change;
  return db().$transaction(async (tx) => {
    const version = await tx.branch.updateMany({
      where: { id: BRANCH_ID, policyRevision: value.revision }, data: { policyRevision: { increment: 1 } },
    });
    if (!version.count) throw new Problem("VERSION_CONFLICT", 409);
    if (change.kind === "hotel") {
      await tx.branch.update({ where: { id: BRANCH_ID }, data: {
        cleaningBufferMinutes: change.buffer, horizonDays: change.horizon, contactPhone: change.phone || null,
        contactEmail: change.email || null, policyVi: change.policyVi || null, policyEn: change.policyEn || null,
      } });
    } else if (change.kind === "contact") {
      await tx.branch.update({ where: { id: BRANCH_ID }, data: {
        contactPhone: change.phone || null, contactEmail: change.email || null, contactAddress: change.address || null,
        contactFacebook: change.facebook || null, contactMessenger: change.messenger || null,
        contactZalo: change.zalo || null, contactMaps: change.maps || null,
      } });
    } else if (change.kind === "package") {
      if (change.last < change.first) throw new Problem("INVALID_START", 422);
      await tx.stayPackage.update({ where: { branchId_code: { branchId: BRANCH_ID, code: change.package } }, data: {
        durationMinutes: change.duration, stepMinutes: change.interval, firstStartMinute: change.first, lastStartMinute: change.last,
      } });
    } else if (change.kind === "rate") {
      await requireType(tx, change.roomTypeId);
      const criteria = rateCriteria(change);
      const rate = await tx.rateRule.findFirst({ where: criteria });
      if (rate) await tx.rateRule.update({ where: { id: rate.id }, data: { amount: change.amount } });
      else await tx.rateRule.create({ data: { ...criteria, id: crypto.randomUUID(), amount: change.amount } });
    } else if (change.kind === "surcharge") {
      await tx.dateSurcharge.upsert({
        where: { branchId_date: { branchId: BRANCH_ID, date: dateKey(change.date) } }, update: { amount: change.amount },
        create: { branchId: BRANCH_ID, date: dateKey(change.date), amount: change.amount },
      });
    } else if (change.kind === "room") {
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${change.roomId} FOR UPDATE`;
      const now = new Date();
      if (!change.enabled && await tx.booking.findFirst({
        where: {
          roomId: change.roomId, OR: [{ status: "HELD", holdExpiresAt: { gt: now } },
            { status: "PAID", OR: [{ endAt: { gt: now } }, { stayStatus: "IN_HOUSE" }] }],
        },
      })) throw new Problem("ROOM_UNAVAILABLE", 409);
      if (!(await tx.room.updateMany({ where: { branchId: BRANCH_ID, id: change.roomId }, data: { code: change.code, enabled: change.enabled } })).count) {
        throw new Problem("NOT_FOUND", 404);
      }
    } else if (change.kind === "type") {
      await requireType(tx, change.roomTypeId);
      await tx.roomType.update({ where: { id: change.roomTypeId }, data: {
        name: change.name, descriptionVi: change.vi || null, descriptionEn: change.en || null,
        amenitiesVi: words(change.amenitiesVi), amenitiesEn: words(change.amenitiesEn),
      } });
    } else {
      if (change.roomTypeId) await requireType(tx, change.roomTypeId);
      const startsAt = localStart(change.starts, "00:00");
      const endsAt = new Date(+localStart(change.ends, "00:00") + DAY);
      if (endsAt <= startsAt) throw new Problem("INVALID_START", 422);
      const terms = { branchId: BRANCH_ID, startsAt, endsAt, amount: change.amount, maxUses: change.maxUses,
        package: change.package ?? null, roomTypeId: change.roomTypeId ?? null, enabled: change.enabled };
      await tx.voucher.upsert({ where: { code: change.code }, create: { ...terms, code: change.code }, update: terms });
    }
    await audit(tx, "configuration." + change.kind, BRANCH_ID, actor.id);
    return { revision: value.revision + 1 };
  });
}
