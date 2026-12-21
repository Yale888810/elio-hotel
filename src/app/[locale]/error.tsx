"use client";

import { usePathname } from "next/navigation";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const english = usePathname().startsWith("/en");
  return <section className="content page-space">
    <h1>{english ? "This page is temporarily unavailable" : "Trang này tạm thời không tải được"}</h1>
    <button className="button" onClick={reset}>{english ? "Try again" : "Thử lại"}</button>
  </section>;
}
