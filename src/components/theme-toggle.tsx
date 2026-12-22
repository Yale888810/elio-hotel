"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { message, type Locale } from "@/lib/locale";
import { readTheme, themeCookie } from "@/lib/theme";

const systemScheme = "(prefers-color-scheme: dark)";
const themeChange = "elio:theme-change";

function subscribe(notify: () => void) {
  const system = window.matchMedia(systemScheme);
  system.addEventListener("change", notify);
  window.addEventListener(themeChange, notify);
  return () => {
    system.removeEventListener("change", notify);
    window.removeEventListener(themeChange, notify);
  };
}

function isDark() {
  const explicit = readTheme(document.documentElement.dataset.theme);
  return explicit ? explicit === "dark" : window.matchMedia(systemScheme).matches;
}

function serverSnapshot() {
  return false;
}

export function ThemeToggle({ locale }: { locale: Locale }) {
  const dark = useSyncExternalStore(subscribe, isDark, serverSnapshot);
  function toggle() {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = themeCookie + "=" + next + "; Path=/; Max-Age=31536000; SameSite=Lax" + secure;
    window.dispatchEvent(new Event(themeChange));
  }

  return <button type="button" className="theme-toggle" aria-label={message(locale, "Chế độ tối", "Dark mode")}
    aria-pressed={dark} onClick={toggle}>
    <Moon className="theme-moon" size={18} aria-hidden />
    <Sun className="theme-sun" size={18} aria-hidden />
  </button>;
}
