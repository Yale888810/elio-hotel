import { db } from "@/lib/db";
import { BRANCH_ID } from "./settings";

export function guestSettings() {
  return db().branch.findUnique({ where: { id: BRANCH_ID }, select: {
    contactPhone: true, contactEmail: true, contactFacebook: true, contactMessenger: true,
    contactZalo: true, contactAddress: true, contactMaps: true, policyVi: true, policyEn: true,
  } });
}

export type GuestSettings = Awaited<ReturnType<typeof guestSettings>>;
