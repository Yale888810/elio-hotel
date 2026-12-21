"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { message, type Locale } from "@/lib/locale";

export function MobileBook({ locale }: { locale: Locale }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const dock = document.getElementById("dat-phong");
    if (!dock) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);

  return visible ? <Link href="#dat-phong" className="button mobile-book">
    {message(locale, "Chọn giờ lưu trú", "Choose stay times")} <ArrowRight size={16} aria-hidden />
  </Link> : null;
}
