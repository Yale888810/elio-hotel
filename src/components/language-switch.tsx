"use client";

import type { MouseEvent } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { Locale } from "@/lib/locale";

export function LanguageSwitch({ locale }: { locale: Locale }) {
  const path = usePathname();
  const params = useSearchParams();
  const other = locale === "vi" ? "en" : "vi";
  const query = params.toString();
  const href = "/" + other + path.slice(3) + (query ? "?" + query : "");

  function switchLanguage(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const form = document.querySelector<HTMLFormElement>("[data-stay-search]");
    const current = new URL(window.location.href);
    const next = new URL(event.currentTarget.href);
    if (!form) {
      next.search = current.search;
      next.hash = current.hash;
    } else {
      const selected = new FormData(form);
      for (const name of ["date", "time", "package"]) {
        const value = selected.get(name);
        if (typeof value === "string" && value) next.searchParams.set(name, value);
      }
    }
    event.preventDefault();
    window.location.assign(next);
  }

  return <a className="lang-switch" href={href} onClick={switchLanguage}
    hrefLang={other} lang={other} aria-label={other === "en" ? "English" : "Tiếng Việt"}>
    <span className={locale === "vi" ? "selected" : ""}>VI</span><span aria-hidden> / </span>
    <span className={locale === "en" ? "selected" : ""}>EN</span>
  </a>;
}
