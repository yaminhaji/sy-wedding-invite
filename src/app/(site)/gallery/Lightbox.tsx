"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface LightboxItem {
  src: string;
  alt: string;
  fileName: string;
}

/** How far (px) a swipe must travel to change photo or close. */
const SWIPE = 60;

/**
 * Full-screen photo viewer for the Gallery. Photo links carry data-lightbox="<index>"; tapping one opens it here
 * instead of a new page. Arrows (on screen or keyboard) and swipes move between photos; swipe down, Esc, ✕ or the
 * phone's Back button close it. Without JavaScript the links still open the photo directly.
 */
export function Lightbox({ items }: { items: LightboxItem[] }) {
  const [index, setIndex] = useState<number | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const origin = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  const count = items.length;
  const open = index !== null;

  // Open from any photo link on the page (plain clicks only, so Cmd/Ctrl-click still opens a new tab).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[data-lightbox]");
      if (!link) return;
      const i = Number(link.getAttribute("data-lightbox"));
      if (!Number.isInteger(i) || i < 0 || i >= count) return;
      e.preventDefault();
      // An extra history entry, so the phone's Back button closes the viewer instead of leaving the page.
      window.history.pushState({ lightbox: true }, "");
      setIndex(i);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [count]);

  useEffect(() => {
    const onPop = () => setIndex(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const close = useCallback(() => {
    if ((window.history.state as { lightbox?: boolean } | null)?.lightbox) window.history.back();
    else setIndex(null);
  }, []);

  const go = useCallback(
    (step: number) => setIndex((i) => (i === null ? i : (i + step + count) % count)),
    [count],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, close, go]);

  // Load the neighbours ahead of time so moving left or right is instant.
  useEffect(() => {
    if (index === null || count < 2) return;
    for (const step of [1, -1]) new window.Image().src = items[(index + step + count) % count].src;
  }, [index, count, items]);

  if (index === null) return null;
  const item = items[index];

  /* ---------- swipe ---------- */
  function onPointerDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    origin.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
    setDrag({ x: 0, y: 0, active: true });
  }
  function onPointerMove(e: React.PointerEvent) {
    const o = origin.current;
    if (!o || o.id !== e.pointerId) return;
    const x = e.clientX - o.x;
    const y = e.clientY - o.y;
    if (Math.abs(x) > 6 || Math.abs(y) > 6) o.moved = true;
    setDrag({ x, y, active: true });
  }
  function onPointerUp(e: React.PointerEvent) {
    const o = origin.current;
    if (!o || o.id !== e.pointerId) return;
    origin.current = null;
    const { x, y } = drag;
    setDrag({ x: 0, y: 0, active: false });
    if (Math.abs(x) > Math.abs(y)) {
      if (x < -SWIPE) go(1);
      else if (x > SWIPE) go(-1);
    } else if (y > SWIPE * 1.5) close();
    else if (!o.moved && e.target === e.currentTarget) close(); // a tap beside the photo
  }

  const horizontal = Math.abs(drag.x) >= Math.abs(drag.y);
  const shift = drag.active ? (horizontal ? `translateX(${drag.x}px)` : `translateY(${Math.max(0, drag.y)}px)`) : "none";

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-[#14100f] text-ivory"
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${index + 1} of ${count}`}
    >
      {/* top bar */}
      <div className="flex items-center gap-3 px-4 py-3">
        <p className="caps text-sm tabular-nums text-gold-light">
          {index + 1} / {count}
        </p>
        <div className="ml-auto flex items-center gap-2">
          <a
            href={`${item.src}?download=1&name=${item.fileName}`}
            download={item.fileName}
            className="caps inline-flex items-center gap-1.5 border border-gold-light px-3 py-2 text-[0.7rem] font-semibold tracking-[0.14em] text-gold-light hover:bg-gold-light hover:text-rosegold-deep"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Download
          </a>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="flex size-10 items-center justify-center rounded-full text-2xl leading-none hover:bg-white/10"
          >
            ✕
          </button>
        </div>
      </div>

      {/* the photo */}
      <div
        className="relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 pb-2 sm:px-20"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={item.src}
          src={item.src}
          alt={item.alt}
          draggable={false}
          className="pointer-events-none max-h-full max-w-full object-contain shadow-2xl"
          style={{ transform: shift, transition: drag.active ? "none" : "transform 200ms ease-out" }}
        />

        {count > 1 && (
          <>
            <NavButton side="left" onClick={() => go(-1)} />
            <NavButton side="right" onClick={() => go(1)} />
          </>
        )}
      </div>

      <p className="pb-3 text-center font-serif text-sm text-ivory/60 sm:hidden">
        Swipe for more · swipe down to close
      </p>
    </div>
  );
}

function NavButton({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      className={`absolute top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full border border-gold-light/70 bg-black/40 text-gold-light transition-colors hover:bg-gold-light hover:text-rosegold-deep sm:flex ${
        side === "left" ? "left-4" : "right-4"
      }`}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d={side === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
