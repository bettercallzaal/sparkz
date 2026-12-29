"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

const WIDTH = 248;
const GAP = 10;

/**
 * A pulse count that explains itself: hover it, or tap it on a phone, and a small bubble
 * says what a pulse is (IMan, 29 Dec 2026). Often sits inside a card or a link that does
 * something when pressed, so a press on it stays here.
 */
export default function PulseInfo({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const hovering = useRef(false);
  const id = useId();
  const [at, setAt] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const open = at !== null;

  const show = () => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const middle = box.left + box.width / 2 - WIDTH / 2;
    const below = box.top < 150;
    setAt({
      left: Math.max(12, Math.min(middle, window.innerWidth - WIDTH - 12)),
      top: below ? box.bottom + GAP : box.top - GAP,
      below,
    });
  };
  const press = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (open && !hovering.current) setAt(null);
    else show();
  };

  useEffect(() => {
    if (!open) return;
    const close = () => setAt(null);
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      role="button"
      tabIndex={0}
      aria-describedby={open ? id : undefined}
      aria-expanded={open}
      onClick={press}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") press(e);
      }}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        hovering.current = true;
        show();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        hovering.current = false;
        setAt(null);
      }}
      onBlur={() => setAt(null)}
      // The unseen edge makes a small number easy to hit with a thumb.
      className={`relative cursor-help before:absolute before:-inset-x-1.5 before:-inset-y-3 before:content-[''] ${className}`}
    >
      {children}
      {at
        ? createPortal(
            <span
              id={id}
              role="tooltip"
              style={{ position: "fixed", left: at.left, top: at.top, width: WIDTH, zIndex: 2147482000, transform: at.below ? undefined : "translateY(-100%)" }}
              className="pointer-events-none block whitespace-normal rounded-xl border border-border bg-card p-3 text-left text-xs font-normal leading-relaxed text-foreground shadow-lg"
            >
              <strong className="mb-1 block text-sm">What is a pulse?</strong>
              A listener on SONGCHAINN marking the exact moment a song hits them. It sends a wave across every SONGCHAINN screen open right then.
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
