import { db } from "@/lib/db";
import { BRANCH_ID } from "./settings";

export function guestSettings() {
  return db().branch.findUnique({ where: { id: BRANCH_ID }, select: {
    contactPhone: true, contactEmail: true, policyVi: true, policyEn: true,
  } });
}
