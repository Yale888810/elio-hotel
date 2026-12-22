import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { audit } from "@/modules/operations/audit";
import { requireRole, type Actor } from "@/modules/operations/orders";
import { BRANCH_ID } from "./settings";

const limit = 8 * 1024 * 1024;
const directory = () => resolve(/* turbopackIgnore: true */ process.env.IMAGE_VOLUME || ".local/uploads");

export async function storeRoomImage(actor: Actor, roomId: string, file: File, options: { cover: boolean; altVi: string; altEn: string }) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  if (!file.size || file.size > limit) throw new Problem("INVALID_INPUT", 413);
  const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 20_000_000, failOn: "error" });
  let data: Buffer;
  try {
    const meta = await image.metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format) || (meta.pages ?? 1) > 1) throw new Error("invalid image");
    data = await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer();
  } catch {
    throw new Problem("INVALID_INPUT", 422);
  }
  await mkdir(directory(), { recursive: true, mode: 0o750 });
  const name = randomUUID() + ".webp";
  const path = resolve(directory(), name);
  await writeFile(path, data, { flag: "wx", mode: 0o640 });
  try {
    return await db().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;
      const room = await tx.room.findFirst({ where: { id: roomId, branchId: BRANCH_ID } });
      if (!room) throw new Problem("NOT_FOUND", 404);
      const existing = await tx.roomImage.findMany({ where: { roomId }, orderBy: { position: "desc" }, take: 12 });
      if (existing.length >= 12) throw new Problem("INVALID_STATE", 409);
      if (options.cover) await tx.roomImage.updateMany({ where: { roomId }, data: { cover: false } });
      const photo = await tx.roomImage.create({ data: {
        roomId, path: name, position: (existing[0]?.position ?? -1) + 1, altVi: options.altVi, altEn: options.altEn,
        cover: options.cover || !existing.length,
      } });
      await audit(tx, "catalog.photo_uploaded", photo.id, actor.id, { roomId });
      return photo.id;
    });
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
}

export async function makeCover(actor: Actor, id: string) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  await db().$transaction(async (tx) => {
    const photo = await tx.roomImage.findFirst({ where: { id, room: { branchId: BRANCH_ID } } });
    if (!photo) throw new Problem("NOT_FOUND", 404);
    await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${photo.roomId} FOR UPDATE`;
    await tx.roomImage.updateMany({ where: { roomId: photo.roomId }, data: { cover: false } });
    await tx.roomImage.update({ where: { id }, data: { cover: true } });
    await audit(tx, "catalog.photo_cover", id, actor.id);
  });
}

export async function photoData(id: string) {
  const image = await db().roomImage.findFirst({ where: { id, room: { enabled: true, branchId: BRANCH_ID } }, select: { path: true } });
  if (!image || !/^[a-f0-9-]{36}\.webp$/.test(image.path)) throw new Problem("NOT_FOUND", 404);
  return readFile(/* turbopackIgnore: true */ resolve(directory(), image.path)).catch(() => { throw new Problem("NOT_FOUND", 404); });
}
