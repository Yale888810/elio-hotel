export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { localMockEnabled } = await import("./lib/env");
    localMockEnabled();
  }
}
