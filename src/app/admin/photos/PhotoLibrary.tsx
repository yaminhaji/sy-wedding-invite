"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PhotoDecision } from "@/config/invite";
import { addGalleryPhotos, savePhotoStatuses } from "../actions";
import { UploadButton } from "../PhotoUpload";
import { apply, GlobeIcon, I130Icon } from "./decisions";
import { useDownloadAll } from "./downloadAll";
import { SwipeReview } from "./SwipeReview";

type Filter = "review" | "keep" | "site" | "highlight" | "i130" | "archive" | "all";
type Decisions = Record<string, PhotoDecision>;


const FILTERS: { key: Filter; label: string; hint: string }[] = [
  { key: "review", label: "To review", hint: "No decision yet" },
  { key: "keep", label: "Keep", hint: "Your final picks" },
  { key: "site", label: "On website", hint: "Kept and shown on the Gallery page" },
  { key: "highlight", label: "Highlights", hint: "Featured at the top of the Gallery page" },
  { key: "i130", label: "I-130", hint: "Kept and marked as evidence for the I-130 petition" },
  { key: "archive", label: "Archive", hint: "Not kept" },
  { key: "all", label: "All", hint: "Every photo" },
];

function matches(filter: Filter, d: PhotoDecision | undefined) {
  switch (filter) {
    case "review":
      return !d;
    case "keep":
      return d?.status === "keep";
    case "site":
      return d?.status === "keep" && d.onSite;
    case "highlight":
      return d?.status === "keep" && d.onSite && d.highlight;
    case "i130":
      return d?.status === "keep" && d.i130;
    case "archive":
      return d?.status === "archive";
    default:
      return true;
  }
}

/**
 * The photo library: a Google-Drive-style grid with filters, plus a Bumble/Tinder-style card reviewer.
 * Decisions apply instantly and are saved in the background (batched, one request at a time) to a CSV.
 */
export function PhotoLibrary({
  photos: initialPhotos,
  initialStatus,
  galleryProtected,
}: {
  photos: string[];
  initialStatus: Decisions;
  galleryProtected: boolean;
}) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [decisions, setDecisions] = useState<Decisions>(initialStatus);
  const [filter, setFilter] = useState<Filter>(() =>
    initialPhotos.some((p) => !initialStatus[p]) ? "review" : "all",
  );
  const [viewer, setViewer] = useState<{ list: string[]; start: number } | null>(null);

  /* ---------- background saving ---------- */
  const queue = useRef<Record<string, PhotoDecision | null>>({});
  const inFlight = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const [save, setSave] = useState<{ state: "idle" | "saving" | "error"; error?: string }>({ state: "idle" });

  const flush = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    // Send what's queued, then anything decided meanwhile, one request at a time.
    while (Object.keys(queue.current).length) {
      const batch = queue.current;
      queue.current = {};
      setSave({ state: "saving" });
      const res = await savePhotoStatuses(batch).catch((e: unknown) => ({
        ok: false,
        error: e instanceof Error ? e.message : "Could not save.",
      }));
      if (!res.ok) {
        // Put the batch back (newer decisions win) so a retry sends everything.
        queue.current = { ...batch, ...queue.current };
        inFlight.current = false;
        setSave({ state: "error", error: res.error });
        return;
      }
    }
    inFlight.current = false;
    setSave({ state: "idle" });
  }, []);

  const decide = useCallback(
    (url: string, d: PhotoDecision | null) => {
      setDecisions((prev) => {
        const next = { ...prev };
        if (d === null) delete next[url];
        else next[url] = d;
        return next;
      });
      queue.current[url] = d;
      setSave({ state: "saving" });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 400);
    },
    [flush],
  );

  // Warn before leaving with decisions not yet saved.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (Object.keys(queue.current).length || inFlight.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);

  /* ---------- lists & counts ---------- */
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { review: 0, keep: 0, site: 0, highlight: 0, i130: 0, archive: 0, all: photos.length };
    for (const p of photos) {
      const d = decisions[p];
      if (!d) c.review++;
      else if (d.status === "archive") c.archive++;
      else {
        c.keep++;
        if (d.onSite) c.site++;
        if (d.onSite && d.highlight) c.highlight++;
        if (d.i130) c.i130++;
      }
    }
    return c;
  }, [photos, decisions]);

  const visible = useMemo(() => photos.filter((p) => matches(filter, decisions[p])), [photos, decisions, filter]);
  const number = useMemo(() => new Map(photos.map((p, i) => [p, i + 1])), [photos]);

  const download = useDownloadAll();
  const filterLabel = FILTERS.find((f) => f.key === filter)?.label ?? "Photos";

  function openReview(start = 0) {
    if (visible.length) setViewer({ list: [...visible], start });
  }

  async function onUploaded(urls: string[]) {
    const res = await addGalleryPhotos(urls);
    if (res.ok && res.gallery) {
      const added = res.gallery;
      setPhotos((prev) => [...prev, ...added.filter((u) => !prev.includes(u))]);
      setFilter("review");
    } else setSave({ state: "error", error: res.error ?? "Could not add the photos." });
  }

  return (
    <div className="min-h-screen bg-[#f8f9fa] pb-16 font-sans text-[#1f1f1f]">
      {/* ---------- top bar ---------- */}
      <header className="sticky top-0 z-30 border-b border-black/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <a href="/admin" className="rounded-full px-3 py-1.5 text-sm text-[#444] hover:bg-black/5">
            ← Admin
          </a>
          <h1 className="text-xl font-medium">Photos</h1>
          <SaveBadge save={save} onRetry={() => void flush()} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <UploadButton
              multiple
              folder="gallery"
              onUploaded={(urls) => void onUploaded(urls)}
              className="rounded-full border border-black/20 bg-white px-4 py-2 text-sm font-medium text-[#0b57d0] hover:bg-[#f0f4fb]"
            >
              Upload
            </UploadButton>
            <button
              type="button"
              disabled={!visible.length}
              onClick={() => openReview(0)}
              className="rounded-full bg-[#0b57d0] px-5 py-2 text-sm font-medium text-white shadow-sm hover:bg-[#0842a0] disabled:opacity-40"
            >
              {filter === "review" ? "Start swiping" : "Swipe these"}
            </button>
          </div>
        </div>

        {/* filter chips, like Drive's */}
        <nav className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3" aria-label="Filter photos">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              title={f.hint}
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                filter === f.key
                  ? "border-[#c2e7ff] bg-[#c2e7ff] font-medium text-[#001d35]"
                  : "border-black/15 bg-white text-[#444] hover:bg-black/5"
              }`}
            >
              {f.label} <span className="tabular-nums text-[#666]">{counts[f.key]}</span>
            </button>
          ))}
        </nav>

        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 pb-3 text-sm">
          {download.state.kind === "running" ? (
            <>
              <span className="tabular-nums text-[#333]">
                Downloading {download.state.done} / {download.state.total}…
              </span>
              <span className="h-1.5 w-40 overflow-hidden rounded-full bg-black/10">
                <span
                  className="block h-full rounded-full bg-[#0b57d0] transition-[width]"
                  style={{ width: `${(download.state.done / Math.max(1, download.state.total)) * 100}%` }}
                />
              </span>
              <button type="button" onClick={download.cancel} className="rounded-full px-3 py-1 text-[#b3261e] hover:bg-black/5">
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!visible.length}
              onClick={() => void download.start(visible, filterLabel, number)}
              className="flex items-center gap-1.5 rounded-full border border-black/20 bg-white px-4 py-1.5 font-medium text-[#0b57d0] hover:bg-[#f0f4fb] disabled:opacity-40"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Download all {visible.length} ({filterLabel})
            </button>
          )}
          {download.state.kind === "done" && <span className="text-[#146c2e]">{download.state.message}</span>}
          {download.state.kind === "error" && <span className="text-[#b3261e]">{download.state.message}</span>}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-5">
        <p className="mb-4 text-sm text-[#555]">
          <strong>Keep</strong> your favourites and <strong>Archive</strong> the rest. Only kept photos marked{" "}
          <strong>On website</strong> appear on the Gallery page
          {galleryProtected ? " (password protected)" : " (open to everyone: set GALLERY_PASSWORD to protect it)"}.{" "}
          <strong>★ Highlights</strong> are featured at the top of the Gallery. Mark the photos for your I-130 petition
          with <strong>I-130</strong>.
        </p>

        {visible.length ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
            {visible.map((src, i) => {
              const d = decisions[src];
              const kept = d?.status === "keep";
              const onSite = kept && d.onSite;
              const i130 = kept && d.i130;
              const highlight = onSite && d.highlight;
              return (
                <li key={src} className="group overflow-hidden rounded-xl border border-black/10 bg-white shadow-sm">
                  <button
                    type="button"
                    onClick={() => openReview(i)}
                    className="relative block aspect-square w-full bg-[#e9eef6]"
                    aria-label={`Open photo ${number.get(src)}`}
                  >
                    <Image
                      src={src}
                      alt=""
                      fill
                      sizes="(min-width: 640px) 200px, 50vw"
                      loading={i < 12 ? "eager" : "lazy"}
                      className={`object-cover transition-transform duration-200 group-hover:scale-[1.03] ${
                        d?.status === "archive" ? "opacity-50 grayscale" : ""
                      }`}
                    />
                    {d && (
                      <span className="absolute left-2 top-2 flex gap-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium shadow ${
                            kept ? "bg-emerald-600 text-white" : "bg-stone-600 text-white"
                          }`}
                        >
                          {kept ? "Keep" : "Archive"}
                        </span>
                        {onSite && (
                          <span className="flex items-center gap-1 rounded-full bg-[#0b57d0] px-2 py-0.5 text-xs font-medium text-white shadow">
                            <GlobeIcon className="size-3" /> Website
                          </span>
                        )}
                        {highlight && (
                          <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-medium text-white shadow">★ Highlight</span>
                        )}
                        {i130 && (
                          <span className="rounded-full bg-[#7c2d12] px-2 py-0.5 text-xs font-medium text-white shadow">I-130</span>
                        )}
                      </span>
                    )}
                  </button>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                    <span className="truncate text-sm text-[#333]">Photo {number.get(src)}</span>
                    <span className="flex gap-0.5">
                      <QuickButton
                        label="Archive"
                        active={d?.status === "archive"}
                        activeClass="bg-stone-600 text-white"
                        onClick={() => decide(src, d?.status === "archive" ? null : apply(d, "archive"))}
                      >
                        ✕
                      </QuickButton>
                      <QuickButton
                        label="Keep"
                        active={kept}
                        activeClass="bg-emerald-600 text-white"
                        onClick={() => decide(src, kept ? null : apply(d, "keep"))}
                      >
                        ♥
                      </QuickButton>
                      <QuickButton
                        label={onSite ? "Remove from website" : "Keep and show on website"}
                        active={onSite}
                        activeClass="bg-[#0b57d0] text-white"
                        onClick={() => decide(src, apply(d, "toggleSite"))}
                      >
                        <GlobeIcon />
                      </QuickButton>
                      <QuickButton
                        label={highlight ? "Remove from highlights" : "Highlight on the Gallery page"}
                        active={highlight}
                        activeClass="bg-amber-500 text-white"
                        onClick={() => decide(src, apply(d, "toggleHighlight"))}
                      >
                        ★
                      </QuickButton>
                      <QuickButton
                        label={i130 ? "Remove I-130 mark" : "Keep and mark for I-130"}
                        active={i130}
                        activeClass="bg-[#7c2d12] text-white"
                        onClick={() => decide(src, apply(d, "toggleI130"))}
                      >
                        <I130Icon />
                      </QuickButton>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState filter={filter} total={photos.length} onShowAll={() => setFilter("all")} />
        )}
      </main>

      {viewer && (
        <SwipeReview
          list={viewer.list}
          start={viewer.start}
          decisions={decisions}
          number={number}
          onDecide={decide}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}

function QuickButton({
  label,
  active,
  activeClass,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  activeClass: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm transition-colors ${
        active ? activeClass : "text-[#666] hover:bg-black/5"
      }`}
    >
      {children}
    </button>
  );
}

function SaveBadge({ save, onRetry }: { save: { state: string; error?: string }; onRetry: () => void }) {
  if (save.state === "error")
    return (
      <span className="flex items-center gap-2 text-sm text-[#b3261e]" role="alert">
        {save.error ?? "Not saved."}
        <button type="button" onClick={onRetry} className="rounded-full border border-current px-2.5 py-0.5">
          Retry
        </button>
      </span>
    );
  return (
    <span className="text-sm text-[#666]" role="status">
      {save.state === "saving" ? "Saving…" : "All changes saved"}
    </span>
  );
}

function EmptyState({ filter, total, onShowAll }: { filter: Filter; total: number; onShowAll: () => void }) {
  const text = !total
    ? "No photos yet. Upload some, or run the upload script."
    : filter === "review"
      ? "All caught up. Every photo has a decision."
      : "No photos here yet.";
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-black/20 bg-white px-6 py-16 text-center">
      <p className="text-lg text-[#333]">{text}</p>
      {total > 0 && filter !== "all" && (
        <button type="button" onClick={onShowAll} className="rounded-full border border-black/20 px-4 py-1.5 text-sm hover:bg-black/5">
          Show all photos
        </button>
      )}
    </div>
  );
}
