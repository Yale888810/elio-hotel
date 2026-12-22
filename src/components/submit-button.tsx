"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ label, working, className = "button" }: { label: string; working: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending} aria-busy={pending}>
    {pending && <span className="button-spinner" aria-hidden />}{pending ? working : label}
  </button>;
}
