import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { readTheme, themeCookie } from "@/lib/theme";
import "@fontsource-variable/cormorant-garamond";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Elio Hotel · Cần Thơ", template: "%s · Elio Hotel" },
  description: "Một khoảng riêng giữa Cần Thơ. Chọn giờ nhận phòng và thời lượng lưu trú tại Elio Hotel.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [requestHeaders, preferences] = await Promise.all([headers(), cookies()]);
  const locale = requestHeaders.get("x-elio-locale") === "en" ? "en" : "vi";
  return <html lang={locale} data-theme={readTheme(preferences.get(themeCookie)?.value)}><body>{children}</body></html>;
}
