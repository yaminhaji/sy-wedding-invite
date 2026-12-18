import type { PhotoDecision } from "@/config/invite";

/** The three decisions you can make about a photo. */
export const KEEP: PhotoDecision = { status: "keep", onSite: false };
export const KEEP_ON_SITE: PhotoDecision = { status: "keep", onSite: true };
export const ARCHIVE: PhotoDecision = { status: "archive", onSite: false };

/** Small globe icon for "show on website". */
export function GlobeIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  );
}
