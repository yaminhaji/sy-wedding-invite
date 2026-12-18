"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PhotoDecision } from "@/config/invite";
import { apply, GlobeIcon, I130Icon, type Action } from "./decisions";

/** How far (px) a card must be dragged to count as a decision. */
const THRESHOLD = 100;
const LEAVE_MS = 230;

/** right = Keep · left = Archive · down (or up) = Keep and show on website */
type Dir = "left" | "right" | "down" | "up";
const ACTION: Record<Dir, Action> = { right: "keep", left: "archive", down: "keepOnSite", up: "keepOnSite" };

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function describe(d: PhotoDecision | undefined) {
  if (!d) return null;
  if (d.status === "archive") return "Archived";
  return ["Kept", d.onSite && "on website", d.onSite && d.highlight && "★ highlight", d.i130 && "I-130"]
    .filter(Boolean)
    .join(" · ");
}

/**
 * A Bumble/Tinder-style card stack: one photo card at a time with the next ones stacked behind.
 * Swipe right = Keep, left = Archive, down (or up) = Keep + show on website.
 * Buttons and arrow keys do the same; Z undoes.
 */
export function SwipeReview({
  list,
  start,
  decisions,
  number,
  onDecide,
  onClose,
}: {
  list: string[];
  start: number;
  decisions: Record<string, PhotoDecision>;
  number: Map<string, number>;
  onDecide: (url: string, d: PhotoDecision | null) => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [leaving, setLeaving] = useState<Dir | null>(null);
  const [history, setHistory] = useState<{ url: string; prev: PhotoDecision | null; index: number; dir: Dir }[]>([]);
  const origin = useRef<{ x: number; y: number; id: number } | null>(null);

  const url = list[index];
  const done = index >= list.length;
  const tally = {
    keep: history.filter((h) => h.dir === "right").length,
    site: history.filter((h) => h.dir === "down" || h.dir === "up").length,
    archive: history.filter((h) => h.dir === "left").length,
  };

  // Lock page scroll while open, and preload the next photos so each swipe shows the next one instantly.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  useEffect(() => {
    for (const next of list.slice(index + 1, index + 4)) new window.Image().src = next;
  }, [index, list]);

  const commit = useCallback(
    (dir: Dir) => {
      if (done || leaving) return;
      setLeaving(dir);
      window.setTimeout(() => {
        setHistory((h) => [...h, { url, prev: decisions[url] ?? null, index, dir }]);
        onDecide(url, apply(decisions[url], ACTION[dir]));
        setIndex((i) => i + 1);
        setDrag({ x: 0, y: 0, active: false });
        setLeaving(null);
      }, LEAVE_MS);
    },
    [done, leaving, url, decisions, index, onDecide],
  );

  const undo = useCallback(() => {
    if (leaving) return;
    const last = history.at(-1);
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    onDecide(last.url, last.prev);
    setIndex(last.index);
  }, [history, leaving, onDecide]);

  /** Toggles a mark on the current photo without moving on (marking also keeps it). */
  const toggle = useCallback(
    (action: "toggleI130" | "toggleHighlight") => {
      if (done || leaving || !url) return;
      onDecide(url, apply(decisions[url], action));
    },
    [done, leaving, url, decisions, onDecide],
  );
  const toggleI130 = useCallback(() => toggle("toggleI130"), [toggle]);
  const toggleHighlight = useCallback(() => toggle("toggleHighlight"), [toggle]);
  const cur = url ? decisions[url] : undefined;
  const curI130 = cur?.status === "keep" && cur.i130;
  const curHighlight = cur?.status === "keep" && cur.onSite && cur.highlight;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") commit("right");
      else if (e.key === "ArrowLeft") commit("left");
      else if (e.key === "ArrowDown") commit("down");
      else if (e.key === "ArrowUp") commit("up");
      else if (e.key === "z" || e.key === "Z" || e.key === "Backspace") undo();
      else if (e.key === "i" || e.key === "I") toggleI130();
      else if (e.key === "h" || e.key === "H") toggleHighlight();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, undo, toggleI130, toggleHighlight, onClose]);

  /* ---------- dragging ---------- */
  function onPointerDown(e: React.PointerEvent) {
    if (leaving || done) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    origin.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    setDrag({ x: 0, y: 0, active: true });
  }
  function onPointerMove(e: React.PointerEvent) {
    const o = origin.current;
    if (!o || o.id !== e.pointerId) return;
    setDrag({ x: e.clientX - o.x, y: e.clientY - o.y, active: true });
  }
  function onPointerUp(e: React.PointerEvent) {
    const o = origin.current;
    if (!o || o.id !== e.pointerId) return;
    origin.current = null;
    const { x, y } = drag;
    const vertical = Math.abs(y) > Math.abs(x);
    if (vertical && y > THRESHOLD) commit("down");
    else if (vertical && y < -THRESHOLD) commit("up");
    else if (!vertical && x > THRESHOLD) commit("right");
    else if (!vertical && x < -THRESHOLD) commit("left");
    else setDrag({ x: 0, y: 0, active: false });
  }

  // How strongly each decision is "lit" while dragging.
  const vertical = Math.abs(drag.y) > Math.abs(drag.x);
  const glow = {
    keep: vertical ? 0 : clamp01(drag.x / THRESHOLD),
    archive: vertical ? 0 : clamp01(-drag.x / THRESHOLD),
    site: vertical ? clamp01(Math.abs(drag.y) / THRESHOLD) : 0,
  };

  let transform = `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 16}deg)`;
  if (leaving === "right") transform = `translate(150vw, ${drag.y}px) rotate(28deg)`;
  if (leaving === "left") transform = `translate(-150vw, ${drag.y}px) rotate(-28deg)`;
  if (leaving === "down") transform = `translate(${drag.x}px, 150vh)`;
  if (leaving === "up") transform = `translate(${drag.x}px, -150vh)`;

  const status = describe(url ? decisions[url] : undefined);
  const behind = list.slice(index + 1, index + 3);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-[#2a1d1b] to-[#120d0c] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Swipe through photos"
    >
      {/* top bar */}
      <div className="flex items-center gap-3 px-4 py-3 text-sm">
        <button type="button" onClick={onClose} className="rounded-full px-3 py-1.5 hover:bg-white/10" aria-label="Close">
          ✕ Close
        </button>
        <p className="tabular-nums text-white/80">
          {done ? list.length : index + 1} / {list.length}
        </p>
        <div className="ml-auto flex gap-3 tabular-nums text-white/80">
          <span title="Kept this session">♥ {tally.keep + tally.site}</span>
          <span title="Shown on website this session" className="flex items-center gap-1">
            <GlobeIcon className="size-3.5" /> {tally.site}
          </span>
          <span title="Archived this session">✕ {tally.archive}</span>
        </div>
      </div>
      <div className="mx-4 h-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-white/70 transition-[width] duration-300"
          style={{ width: `${(Math.min(index, list.length) / list.length) * 100}%` }}
        />
      </div>

      {/* the card stack */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-4">
        {done ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-3xl font-semibold">All done</p>
            <p className="text-white/70">
              {tally.keep + tally.site} kept ({tally.site} on website) · {tally.archive} archived
            </p>
            <div className="flex gap-3">
              {history.length > 0 && (
                <button type="button" onClick={undo} className="rounded-full border border-white/40 px-5 py-2 hover:bg-white/10">
                  ↶ Undo last
                </button>
              )}
              <button type="button" onClick={onClose} className="rounded-full bg-white px-6 py-2 font-medium text-black">
                Back to photos
              </button>
            </div>
          </div>
        ) : (
          <div className="relative aspect-[3/4] h-full max-h-[min(72vh,640px)] max-w-full">
            {/* next photos, stacked behind like a deck */}
            {behind
              .map((src, k) => (
                <Card key={src} src={src} className="opacity-90" style={{ transform: `translateY(${(k + 1) * 12}px) scale(${1 - (k + 1) * 0.05})` }} />
              ))
              .reverse()}

            <Card
              key={url}
              src={url}
              alt={`Photo ${number.get(url)}`}
              className="cursor-grab touch-none select-none shadow-2xl active:cursor-grabbing"
              style={{
                transform,
                transition: drag.active && !leaving ? "none" : `transform ${LEAVE_MS}ms ease-out`,
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {/* stamps that light up while dragging */}
              <Stamp className="left-5 top-8 -rotate-12 border-emerald-400 text-emerald-300" opacity={glow.keep}>
                Keep
              </Stamp>
              <Stamp className="right-5 top-8 rotate-12 border-stone-300 text-stone-200" opacity={glow.archive}>
                Archive
              </Stamp>
              <Stamp
                className="left-1/2 top-8 -translate-x-1/2 border-sky-300 text-sky-200"
                opacity={glow.site}
              >
                Keep + website
              </Stamp>

              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pb-4 pt-16">
                <span className="text-lg font-semibold">Photo {number.get(url)}</span>
                {status && <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs">{status}</span>}
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* decision buttons, Tinder-style */}
      {!done && (
        <div className="px-4 pb-5">
          <div className="flex items-end justify-center gap-1.5 sm:gap-6">
            <RoundButton label="Undo" hint="Z" onClick={undo} disabled={!history.length} className="size-11 border-white/30 bg-white/5 text-lg text-white/80">
              ↶
            </RoundButton>
            <RoundButton
              label="Archive"
              hint="←"
              onClick={() => commit("left")}
              className="size-16 border-stone-300 bg-white/5 text-2xl text-stone-200 hover:bg-white/15"
              glow={glow.archive}
            >
              ✕
            </RoundButton>
            <RoundButton
              label="Website"
              hint="↓"
              onClick={() => commit("down")}
              className="size-14 border-sky-300 bg-white/5 text-sky-200 hover:bg-sky-400/20"
              glow={glow.site}
            >
              <GlobeIcon className="size-6" />
            </RoundButton>
            <RoundButton
              label="Keep"
              hint="→"
              onClick={() => commit("right")}
              className="size-16 border-emerald-400 bg-white/5 text-2xl text-emerald-300 hover:bg-emerald-500/20"
              glow={glow.keep}
            >
              ♥
            </RoundButton>
            <RoundButton
              label="Highlight"
              hint="H"
              pressed={curHighlight}
              onClick={toggleHighlight}
              className={`size-11 text-lg ${
                curHighlight
                  ? "border-amber-300 bg-amber-500 text-white"
                  : "border-amber-300/70 bg-white/5 text-amber-200 hover:bg-amber-400/20"
              }`}
            >
              ★
            </RoundButton>
            <RoundButton
              label="I-130"
              hint="I"
              pressed={curI130}
              onClick={toggleI130}
              className={`size-11 ${
                curI130
                  ? "border-orange-300 bg-orange-700 text-white"
                  : "border-orange-300/70 bg-white/5 text-orange-200 hover:bg-orange-500/20"
              }`}
            >
              <I130Icon />
            </RoundButton>
          </div>
          <p className="mt-3 text-center text-xs text-white/50">
            Swipe right to keep · left to archive · down to keep and show on the website · ★ highlights it on the
            Gallery · I-130 marks it for the petition
          </p>
        </div>
      )}
    </div>
  );
}

/** One photo card: the whole photo, on a blurred copy of itself so it fills the card like a dating-app profile. */
function Card({
  src,
  alt = "",
  className = "",
  style,
  children,
  ...pointer
}: {
  src: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
} & Pick<React.HTMLAttributes<HTMLDivElement>, "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel">) {
  return (
    <div className={`absolute inset-0 overflow-hidden rounded-3xl bg-black ${className}`} style={style} {...pointer}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="pointer-events-none relative size-full object-contain" draggable={false} />
      {children}
    </div>
  );
}

function Stamp({ className, opacity, children }: { className: string; opacity: number; children: React.ReactNode }) {
  return (
    <span
      className={`pointer-events-none absolute whitespace-nowrap rounded-lg border-4 bg-black/30 px-3 py-1 text-2xl font-extrabold uppercase tracking-wider ${className}`}
      style={{ opacity }}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

function RoundButton({
  label,
  hint,
  onClick,
  disabled,
  className,
  glow = 0,
  pressed,
  children,
}: {
  pressed?: boolean;
  label: string;
  hint: string;
  onClick: () => void;
  disabled?: boolean;
  className: string;
  glow?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={`${label} (${hint})`}
        aria-pressed={pressed}
        className={`flex items-center justify-center rounded-full border-2 shadow-lg transition-transform active:scale-90 disabled:opacity-30 ${className}`}
        style={{ transform: glow ? `scale(${1 + glow * 0.18})` : undefined }}
      >
        {children}
      </button>
      <span className="text-xs text-white/70">{label}</span>
    </div>
  );
}
