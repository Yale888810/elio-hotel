"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { message, type Locale } from "@/lib/locale";

export function RoomGallery({ photos, locale }: { photos: { source: string; alt: string }[]; locale: Locale }) {
  const [index, setIndex] = useState(0);
  const touch = useRef(0);
  const photo = photos[index];
  const t = (vi: string, en: string) => message(locale, vi, en);
  if (!photo) return null;
  const move = (step: number) => setIndex((current) => (current + step + photos.length) % photos.length);
  return <section className="room-detail-photo" aria-label={t("Thư viện ảnh", "Room gallery")}
    onKeyDown={(event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); move(event.key === "ArrowLeft" ? -1 : 1); }
    }}>
    <figure className="editorial-photo" onTouchStart={(event) => { touch.current = event.changedTouches[0].screenX; }}
      onTouchEnd={(event) => { const distance = event.changedTouches[0].screenX - touch.current; if (Math.abs(distance) > 42) move(distance > 0 ? -1 : 1); }}>
      <Image src={photo.source} alt={photo.alt} fill sizes="(max-width: 700px) 95vw, 780px" unoptimized={photo.source.startsWith("/api/")} />
    </figure>
    {photos.length > 1 && <div className="gallery-controls">
      <button className="button" type="button" aria-label={t("Ảnh trước", "Previous photo")} onClick={() => move(-1)}><ArrowLeft size={18} /></button>
      <output>{index + 1}/{photos.length}</output>
      <button className="button" type="button" aria-label={t("Ảnh sau", "Next photo")} onClick={() => move(1)}><ArrowRight size={18} /></button>
    </div>}
    {photo.source.startsWith("/images/") && <p>{t("Hình minh họa kiến trúc", "Architectural concept image")}</p>}
  </section>;
}
