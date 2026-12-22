import { checkPancake } from "@/modules/payments/pancake";

async function main() {
  const shopId = process.env.PANCAKE_SHOP_ID?.trim();
  const key = process.env.PANCAKE_API_KEY?.trim();
  if (!shopId || !key) throw new Error("Missing PANCAKE_SHOP_ID or PANCAKE_API_KEY in .env");
  console.log(await checkPancake(shopId, key));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error && /^(POS_|SHOP_|CHECK_|HISTORY_|Missing )/.test(error.message)
    ? error.message : "Invalid Pancake configuration");
  process.exitCode = 1;
});
