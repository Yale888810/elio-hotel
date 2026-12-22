"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { message, type Locale } from "@/lib/locale";

const images = [
  { file: "hero.webp", position: "center 58%", vi: "Sảnh ELIO", en: "Elio lobby" },
  { file: "hero-courtyard.webp", position: "center 55%", vi: "Sân trong", en: "Courtyard" },
  { file: "lumiere.webp", position: "center 48%", vi: "Phòng Lumière", en: "Lumière room" },
  { file: "hero-lounge.webp", position: "center 58%", vi: "Góc đọc sách", en: "Reading lounge" },
  { file: "serein.webp", position: "center 52%", vi: "Phòng Serein", en: "Serein room" },
  { file: "hero-detail.webp", position: "center 53%", vi: "Góc nhìn ra vườn", en: "Garden view" },
];

const pauseBetweenPhotos = 6000;
const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeMotion(update: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

const readMotionPreference = () => window.matchMedia(motionQuery).matches;
const readServerMotionPreference = () => true;

export function HeroCarousel({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [active, setActive] = useState(0);
  const [target, setTarget] = useState(0);
  const [mount, setMount] = useState([0]);
  const [loaded, setLoaded] = useState([0]);
  const [playing, setPlaying] = useState<boolean>();
  const [hovered, setHovered] = useState(false);
  const [visible, setVisible] = useState(false);
  const prefersStill = useSyncExternalStore(subscribeMotion, readMotionPreference, readServerMotionPreference);
  const autoPlay = playing ?? !prefersStill;
  const hero = useRef<HTMLElement>(null);
  const requested = useRef(0);
  const pointer = useRef<{ id: number; x: number; y: number }>(null);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const show = useCallback((index: number) => {
    const next = (index + images.length) % images.length;
    requested.current = next;
    setTarget(next);
    setMount((current) => current.includes(next) ? current : [...current, next]);
    if (loaded.includes(next)) setActive(next);
  }, [loaded]);

  useEffect(() => {
    if (!hero.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(hero.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!autoPlay || hovered || !visible || active !== target) return;
    const interval = window.setInterval(() => {
      if (!document.hidden && !pointer.current) show(requested.current + 1);
    }, pauseBetweenPhotos);
    return () => window.clearInterval(interval);
  }, [active, autoPlay, hovered, show, target, visible]);

  function start(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || (event.target instanceof Element && event.target.closest("a,button"))) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function end(event: PointerEvent<HTMLElement>) {
    const from = pointer.current;
    pointer.current = null;
    if (from?.id !== event.pointerId) return;
    const distance = event.clientX - from.x;
    if (Math.abs(distance) >= 46 && Math.abs(distance) > Math.abs(event.clientY - from.y) * 1.4) {
      show(requested.current + (distance < 0 ? 1 : -1));
    }
  }

  return <section ref={hero} className="hero outer hero-carousel" aria-label={t("Không gian ELIO", "The spaces of ELIO")}
    onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
    onPointerLeave={(event) => {
      if (event.pointerType === "mouse") setHovered(false);
      pointer.current = null;
    }}
    onFocusCapture={(event) => {
      if (event.target.matches(":focus-visible") && !event.currentTarget.contains(event.relatedTarget)) setPlaying(false);
    }}
    onPointerDown={start} onPointerUp={end} onPointerCancel={() => { pointer.current = null; }}
    onKeyDown={(event) => {
      if (!(event.target instanceof Element) || !event.target.closest(".hero-controls")) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      show(requested.current + (event.key === "ArrowRight" ? 1 : -1));
    }}>
    <div className="hero-images" aria-hidden="true">
      {mount.map((index) => <div key={index} className="hero-slide" data-current={active === index}>
        <Image src={"/images/" + images[index].file} alt="" fill sizes="100vw" draggable={false} priority={index === 0}
          style={{ objectPosition: images[index].position }}
          onLoad={() => {
            setLoaded((current) => current.includes(index) ? current : [...current, index]);
            if (requested.current === index) setActive(index);
          }}
          onError={() => { if (requested.current === index) { requested.current = active; setTarget(active); } }} />
      </div>)}
    </div>
    <div className="hero-shade" />
    {children}
    <div className="hero-controls" aria-label={t("Điều khiển bộ ảnh", "Photo controls")} role="group">
      <span className="hero-slide-caption" aria-live={autoPlay && !hovered ? "off" : "polite"}>
        <span>{String(active + 1).padStart(2, "0")} / {String(images.length).padStart(2, "0")}</span>
        <span className="sr-only">{t(images[active].vi, images[active].en)}</span>
      </span>
      <div className="hero-dots">
        {images.map((photo, index) => <button key={photo.file} type="button" aria-current={active === index ? "true" : undefined}
          data-target={target === index} onClick={() => show(index)} aria-label={t("Ảnh ", "Photo ") + (index + 1) + " · " + t(photo.vi, photo.en)} />)}
      </div>
      <button type="button" className="hero-arrow hero-toggle" onClick={() => setPlaying(!autoPlay)}
        aria-label={autoPlay ? t("Tạm dừng tự chuyển ảnh", "Pause slideshow") : t("Phát tự động", "Play slideshow")}>
        {autoPlay ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
      </button>
      <button type="button" className="hero-arrow" onClick={() => show(requested.current - 1)} aria-label={t("Ảnh trước", "Previous photo")}><ChevronLeft size={18} aria-hidden /></button>
      <button type="button" className="hero-arrow" onClick={() => show(requested.current + 1)} aria-label={t("Ảnh sau", "Next photo")}><ChevronRight size={18} aria-hidden /></button>
    </div>
  </section>;
}
