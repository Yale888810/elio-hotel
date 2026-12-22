"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { message, type Locale } from "@/lib/locale";

export function MobileBook({ locale }: { locale: Locale }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const dock = document.getElementById("dat-phong");
    if (!dock) return;
    let frame = 0;
    const update = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        setVisible(dock.getBoundingClientRect().bottom <= 0);
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return visible ? <Link href="#dat-phong" className="button mobile-book">
    {message(locale, "Chọn giờ lưu trú", "Choose stay times")} <ArrowRight size={16} aria-hidden />
  </Link> : null;
}

export function HeaderBook({ locale }: { locale: Locale }) {
  const home = "/" + locale;
  const current = usePathname();
  const content = <>{message(locale, "Đặt phòng", "Book a room")} <ArrowUpRight size={15} aria-hidden /></>;
  return current === home ? <a className="button header-book" href="#dat-phong">{content}</a>
    : <Link className="button header-book" href={home + "#dat-phong"}>{content}</Link>;
}
