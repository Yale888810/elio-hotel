import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { z } from "zod";
import { db } from "@/lib/db";
import { localPreview, publicUrl } from "@/lib/env";
import { guestAccess } from "@/modules/operations/access";
import { timeLabel, MINUTE } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";
import { bookingMailKinds } from "./jobs";

function smtpConfig() {
  const email = z.email().safeParse(process.env.MAIL_FROM);
  const port = Number(process.env.SMTP_PORT || "587");
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: pass } = process.env;
  return host && user && pass && email.success && (port === 465 || port === 587)
    ? { host, port, auth: { user, pass }, from: email.data }
    : null;
}

function status() {
  if (localPreview()) return "preview";
  return publicUrl().protocol === "https:" && smtpConfig() ? "smtp" : "disabled";
}

function smtpTransport(config: NonNullable<ReturnType<typeof smtpConfig>>) {
  return nodemailer.createTransport({
    host: config.host, port: config.port, auth: config.auth, secure: config.port === 465, requireTLS: config.port !== 465,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
  });
}

export async function checkBookingMail() {
  const config = smtpConfig();
  if (!config) throw new Error("SMTP_NOT_CONFIGURED");
  const transport = smtpTransport(config);
  try { await transport.verify(); }
  finally { transport.close(); }
}

export async function mailStatus() {
  const sql = db().outboxJob;
  const where = { kind: { in: [...bookingMailKinds] }, doneAt: null };
  const [pending, retrying] = await Promise.all([
    sql.count({ where }),
    sql.count({ where: { ...where, lastError: { not: null } } }),
  ]);
  return { mode: status(), pending, retrying };
}

async function deliver(id: string, to: string, subject: string, text: string, preview: boolean) {
  const message = {
    to, subject, text,
    messageId: "<" + id + "@" + (preview ? "elio.test" : publicUrl().hostname) + ">",
    disableFileAccess: true, disableUrlAccess: true,
  };
  if (preview) {
    const transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
    const { message: content } = await transport.sendMail({ ...message, from: "ELIO Hotel <notifications@elio.test>" });
    const folder = join(process.cwd(), ".local", "mail-preview");
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const file = await open(join(folder, id + ".eml"), "w", 0o600);
    try { await file.writeFile(content); } finally { await file.close(); }
    return;
  }

  const config = smtpConfig();
  if (!config) throw new Error("SMTP_DISABLED");
  const transport = smtpTransport(config);
  try {
    const result = await transport.sendMail({ ...message, from: { name: "ELIO Hotel", address: config.from } });
    if (!result.accepted.length || result.rejected.length) throw new Error("SMTP_REJECTED");
  } finally { transport.close(); }
}

export async function processBookingMail(now = new Date()) {
  const mode = status();
  if (mode === "disabled") return false;
  const client = db();
  const job = await client.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM outbox_jobs
      WHERE kind IN ('MAIL_HELD', 'MAIL_PAID', 'MAIL_ACCESS') AND "doneAt" IS NULL
        AND "dueAt" <= ${now} AND (lease IS NULL OR lease <= ${now})
      ORDER BY "dueAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
    `;
    if (!row) return null;
    return tx.outboxJob.update({ where: { id: row.id }, data: {
      lease: new Date(+now + 3 * MINUTE), attempts: { increment: 1 },
    } });
  });
  if (!job) return false;

  const lease = { id: job.id, lease: job.lease, doneAt: null };
  try {
    const booking = await client.booking.findUnique({ where: { id: job.bookingId }, include: {
      accessGrant: true, room: { include: { roomType: true } },
    } });
    if (booking?.guestEmail && (mode === "preview" ? booking.environment === "TEST" : booking.environment === "LIVE")) {
      const checkInMail = job.kind === "MAIL_ACCESS";
      const paid = job.kind === "MAIL_PAID";
      const currentGrant = booking.accessGrant;
      const sentGrant = currentGrant && job.key === "MAIL_ACCESS:" + booking.id + ":" + currentGrant.updatedAt.toISOString();
      const shouldSend = checkInMail
        ? booking.status === "PAID" && booking.stayStatus !== "CHECKED_OUT" && sentGrant && currentGrant?.status === "ACTIVE" && currentGrant.endsAt > now
        : paid ? booking.status === "PAID" : booking.status === "PAID" || (booking.status === "HELD" && booking.holdExpiresAt > now);
      if (shouldSend) {
        if (checkInMail && !await guestAccess(booking.id, now)) throw new Error("ACCESS_WAITING");
        const link = new URL("/vi/checkout", publicUrl());
        link.searchParams.set("id", booking.id);
        const subject = checkInMail ? "Mã nhận phòng đã sẵn sàng" : paid ? "Xác nhận đặt phòng" : "Đã ghi nhận yêu cầu đặt phòng";
        const text = [subject + " tại ELIO Hotel", booking.room.roomType.name + " · " + booking.room.code,
          "Nhận phòng " + timeLabel(booking.startAt, "vi"), "Trả phòng " + timeLabel(booking.endAt, "vi"),
          "Tổng giá " + money(booking.amount, "vi"),
          ...(job.kind === "MAIL_HELD" && booking.status === "HELD" ? ["Giữ phòng tới " + timeLabel(booking.holdExpiresAt, "vi")] : []),
          checkInMail ? "Mở đơn đã xác thực để xem mã nhận phòng." : "Mở đơn để xem trạng thái.",
          link.href,
        ].join("\n");
        await deliver(job.id, booking.guestEmail, (mode === "preview" ? "[TEST] " : "") + subject, text, mode === "preview");
      }
    }
    await client.outboxJob.updateMany({ where: lease, data: { doneAt: now, lease: null, lastError: null } });
  } catch (error) {
    const reason = error instanceof Error && error.message === "ACCESS_WAITING" ? "ACCESS_WAITING" : "MAIL_DELIVERY_FAILED";
    await client.outboxJob.updateMany({ where: lease, data: {
      lease: null, dueAt: new Date(+now + Math.min(15 * MINUTE, 2 ** Math.min(job.attempts + 4, 10) * 1000)), lastError: reason,
    } });
  }
  return true;
}
