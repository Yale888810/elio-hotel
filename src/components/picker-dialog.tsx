"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, X } from "lucide-react";
import { message, type Locale } from "@/lib/locale";

export function PickerDialog({ locale, label, value, icon, onOpen, children, wide }: {
  locale: Locale; label: string; value: string; icon: ReactNode; wide?: boolean;
  onOpen?: () => void; children: ReactNode;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function open() {
    const panel = dialog.current;
    const rect = trigger.current?.getBoundingClientRect();
    if (!panel || !rect || panel.open) return;
    onOpen?.();
    panel.style.setProperty("--picker-left", String(rect.left) + "px");
    panel.style.setProperty("--picker-top", String(rect.bottom + 7) + "px");
    panel.style.setProperty("--picker-above", String(window.innerHeight - rect.top + 7) + "px");
    const below = window.innerHeight - rect.bottom;
    const above = below < Math.min(410, rect.top);
    panel.dataset.side = above ? "above" : "below";
    panel.style.setProperty("--picker-room", String(Math.max(0, (above ? rect.top : below) - 15)) + "px");
    panel.showModal();
    setVisible(true);
    requestAnimationFrame(() => {
      const selected = panel.querySelector<HTMLElement>("[data-picker-focus]");
      selected?.focus({ preventScroll: true });
      selected?.scrollIntoView({ block: "nearest" });
    });
  }

  return <div className="picker-field">
    <button type="button" ref={trigger} className="picker-trigger" aria-haspopup="dialog" aria-expanded={visible}
      aria-controls={id} aria-labelledby={id + "-label " + id + "-value"} onClick={open}>
      <span id={id + "-label"} className="picker-label">{icon}{label}</span>
      <span id={id + "-value"} className="picker-value">{value}<ChevronDown aria-hidden size={15} /></span>
    </button>
    <dialog id={id} className={"picker-dialog" + (wide ? " picker-wide" : "")} ref={dialog}
      aria-labelledby={id + "-heading"}
      onClick={(event) => {
        if (event.target === event.currentTarget || (event.target instanceof Element && event.target.closest("[data-picker-choice]"))) {
          event.currentTarget.close();
        }
      }}
      onClose={() => {
        setVisible(false);
        trigger.current?.focus({ preventScroll: true });
      }}>
      <div className="picker-surface">
        <div className="picker-heading">
          <h2 id={id + "-heading"}>{label}</h2>
          <button type="button" className="picker-icon" onClick={() => dialog.current?.close()}
            aria-label={message(locale, "Đóng", "Close")}><X size={18} aria-hidden /></button>
        </div>
        {children}
      </div>
    </dialog>
  </div>;
}
