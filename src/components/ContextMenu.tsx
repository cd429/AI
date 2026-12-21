"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface MenuItem {
  label: string;
  run?: () => void;
  disabled?: string; // reason shown when disabled
  icon?: React.ReactNode;
}

/** Positioned menu that clamps to the viewport, traps arrow keys, and returns focus on close. */
export function ContextMenu({ x, y, title, items, onClose }: { x: number; y: number; title?: string; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const prev = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
  }, [x, y]);
  useEffect(() => {
    prev.current = document.activeElement;
    ref.current?.querySelector<HTMLElement>("[role=menuitem]:not([aria-disabled=true])")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
        e.preventDefault();
        const els = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
        const i = els.indexOf(document.activeElement as HTMLElement);
        const n = e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length;
        els[n]?.focus();
      }
      if (e.key === "Tab") e.preventDefault();
    };
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("touchstart", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("touchstart", onDown);
      (prev.current as HTMLElement | null)?.focus?.();
    };
  }, [onClose]);
  return (
    <div ref={ref} className="menu" role="menu" aria-label={title ?? "Actions"} style={pos} onContextMenu={(e) => e.preventDefault()}>
      {title && <div className="menu-head">{title}</div>}
      {items.map((it) => (
        <button
          key={it.label}
          role="menuitem"
          aria-disabled={it.disabled ? true : undefined}
          title={it.disabled}
          onClick={() => {
            if (it.disabled) return;
            onClose();
            it.run?.();
          }}
        >
          {it.icon}
          <span>
            {it.label}
            {it.disabled && <span className="meta" style={{ display: "block" }}>{it.disabled}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
