import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  distDir: process.env.ELIO_PANCAKE_DYNAMIC_DIST === "1" ? ".next-pancake-dynamic" : process.env.ELIO_PANCAKE_PREVIEW_DIST === "1" ? ".next-pancake" : process.env.ELIO_TEST_DIST === "1" ? ".next-e2e" : ".next",
  async headers() {
    const noStore = [{ key: "Cache-Control", value: "private, no-store" }];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
      { source: "/:locale(vi|en)/checkout", headers: noStore },
      { source: "/:locale(vi|en)/account", headers: noStore },
      { source: "/admin/:path*", headers: noStore },
    ];
  },
};
export default config;
