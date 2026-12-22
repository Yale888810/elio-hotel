import { failure, jsonBody, response } from "@/lib/http";
import { Problem } from "@/lib/problem";
import { verifyOrigin } from "@/lib/security";
import { configInput, ownerConfig, previewRate, ratePreviewInput, updateConfig } from "@/modules/operations/config";
import { getStaff } from "@/modules/staff/session";

export async function GET() {
  try {
    const staff = await getStaff();
    if (!staff) throw new Problem("FORBIDDEN", 401);
    return response(await ownerConfig(staff));
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    verifyOrigin(request);
    const staff = await getStaff();
    if (!staff) throw new Problem("FORBIDDEN", 401);
    return response(await updateConfig(staff, configInput.parse(await jsonBody(request))));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const staff = await getStaff();
    if (!staff) throw new Problem("FORBIDDEN", 401);
    return response(await previewRate(staff, ratePreviewInput.parse(await jsonBody(request))));
  } catch (error) {
    return failure(error);
  }
}
