import { failure, jsonBody, response } from "@/lib/http";
import { authorizeSandbox, reconcileSandbox, sandboxCredit } from "@/modules/payments/pancake-sandbox";

export async function POST(request: Request) {
  try {
    authorizeSandbox(request);
    const credit = sandboxCredit.parse(await jsonBody(request));
    return response({ status: await reconcileSandbox(credit, new Date()) });
  } catch (error) {
    return failure(error);
  }
}
