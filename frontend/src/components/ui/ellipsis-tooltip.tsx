"use client";

import { useEffect, useRef, useState } from "react";

const SHOW_DELAY = 150;
const VIEWPORT_PAD = 8;

type Anchor = { rect: DOMRect; text: string };

function textOf(el: HTMLElement): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.value.trim();
  }
  return el.innerText?.trim() ?? "";
}

function isClipped(el: HTMLElement): boolean {
  if (
    (el instanceof HTMLInputElement && el.type !== "password") ||
    el instanceof HTMLTextAreaElement
  ) {
    return el.scrollWidth > el.clientWidth + 1;
  }
  const style = window.getComputedStyle(el);
  const clippedX =
    (style.overflowX === "hidden" || style.overflowX === "clip") &&
    el.scrollWidth > el.clientWidth + 1;
  const lineClamped =
    style.webkitLineClamp !== "" &&
    style.webkitLineClamp !== "none" &&
    el.scrollHeight > el.clientHeight + 1;
  return clippedX || lineClamped;
}

function findClipped(target: EventTarget | null): HTMLElement | null {
  let node = target instanceof HTMLElement ? target : null;
  let depth = 0;
  while (node && node !== document.body && depth < 6) {
    if (
      node.closest(
        "[data-slot=tooltip-trigger], [data-slot=tooltip-content], [data-ellipsis-ignore]",
      )
    ) {
      return null;
    }
    if (isClipped(node)) {
      const text = textOf(node);
      if (text) return node;
    }
    node = node.parentElement;
    depth += 1;
  }
  return null;
}

/**
 * Global fallback: hovering ANY clipped element (truncate / line-clamp)
 * shows its full text in a floating popover. Elements already wired with
 * `TruncatedText` (data-slot="tooltip-trigger") are skipped.
 */
export function EllipsisTooltip() {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const activeRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const clear = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = null;
      activeRef.current = null;
      setAnchor(null);
    };

    const onOver = (e: PointerEvent) => {
      const el = findClipped(e.target);
      if (el === activeRef.current) return;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      activeRef.current = el;
      if (!el) {
        setAnchor(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      const text = textOf(el);
      timerRef.current = window.setTimeout(
        () => setAnchor({ rect, text }),
        SHOW_DELAY,
      );
    };

    const onOut = (e: PointerEvent) => {
      const el = activeRef.current;
      if (el && e.relatedTarget instanceof Node && el.contains(e.relatedTarget))
        return;
      if (el) clear();
    };

    document.addEventListener("pointerover", onOver, true);
    document.addEventListener("pointerout", onOut, true);
    document.addEventListener("pointerdown", clear, true);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("resize", clear);
    window.addEventListener("blur", clear);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      document.removeEventListener("pointerover", onOver, true);
      document.removeEventListener("pointerout", onOut, true);
      document.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("resize", clear);
      window.removeEventListener("blur", clear);
    };
  }, []);

  if (!anchor) return null;

  const maxWidth = 384; // max-w-sm
  const left = Math.min(
    Math.max(anchor.rect.left + anchor.rect.width / 2, VIEWPORT_PAD + 40),
    window.innerWidth - VIEWPORT_PAD - 40,
  );
  const showBelow = anchor.rect.top < 48;
  const top = showBelow ? anchor.rect.bottom + 6 : anchor.rect.top - 6;

  return (
    <div
      data-ellipsis-tooltip
      className="pointer-events-none fixed z-[9999] max-w-sm -translate-x-1/2 whitespace-normal break-words rounded-md bg-foreground px-3 py-1.5 text-xs leading-relaxed text-background shadow-xl"
      style={{
        left,
        top,
        maxWidth,
        transform: showBelow
          ? "translate(-50%, 0)"
          : "translate(-50%, -100%)",
      }}
    >
      {anchor.text}
    </div>
  );
}
