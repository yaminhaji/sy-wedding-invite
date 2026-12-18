import type { PhotoDecision } from "@/config/invite";

export type Action = "keep" | "keepOnSite" | "archive" | "toggleSite" | "toggleI130" | "toggleHighlight";

/**
 * The decision after an action, given the photo's current one (undefined = not reviewed yet).
 * - Keep leaves the photo's marks as they are (so marking it, then swiping right, keeps the marks);
 *   Archive clears every mark.
 * - Turning any mark on also keeps the photo; a Highlight also puts it on the website.
 * - Taking a photo off the website also removes its highlight.
 */
export function apply(prev: PhotoDecision | undefined, action: Action): PhotoDecision {
  const kept = prev?.status === "keep";
  const onSite = kept && prev.onSite;
  const highlight = onSite && prev.highlight;
  const i130 = kept && prev.i130;
  switch (action) {
    case "keep":
      return { status: "keep", onSite, highlight, i130 };
    case "keepOnSite":
      return { status: "keep", onSite: true, highlight, i130 };
    case "archive":
      return { status: "archive", onSite: false, highlight: false, i130: false };
    case "toggleSite":
      return { status: "keep", onSite: !onSite, highlight: false, i130 };
    case "toggleI130":
      return { status: "keep", onSite, highlight, i130: !i130 };
    case "toggleHighlight":
      return highlight
        ? { status: "keep", onSite: true, highlight: false, i130 }
        : { status: "keep", onSite: true, highlight: true, i130 };
  }
}

/** Small globe icon for "show on website". */
export function GlobeIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  );
}

/** Small "I-130" tag for the I-130 mark. */
export function I130Icon({ className = "" }: { className?: string }) {
  return (
    <span className={`text-[0.62rem] font-bold leading-none tracking-tight ${className}`} aria-hidden="true">
      I-130
    </span>
  );
}
