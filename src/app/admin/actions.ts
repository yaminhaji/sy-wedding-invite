"use server";

import { cookies } from "next/headers";
import { updateTag } from "next/cache";
import type { InviteContent, PhotoDecision } from "@/config/invite";
import { isAdmin, safeEqual, SESSION_COOKIE, sessionToken } from "@/lib/auth";
import { INVITE_TAG, mergeContent } from "@/lib/invite";
import { readPhotoStatuses, readStoredContent, writePhotoStatuses, writeStoredContent } from "@/lib/store";

export async function login(_prev: string | null, formData: FormData): Promise<string | null> {
  const expectedPw = process.env.ADMIN_PASSWORD;
  if (!expectedPw) return "ADMIN_PASSWORD is not set on the server.";
  const pw = String(formData.get("password") ?? "");
  if (!safeEqual(pw, expectedPw)) return "Incorrect password.";
  (await cookies()).set(SESSION_COOKIE, sessionToken()!, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return null;
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export async function saveContent(content: InviteContent): Promise<{ ok: boolean; error?: string }> {
  if (!(await isAdmin())) return { ok: false, error: "Your session has expired. Please log in again." };

  const clean = mergeContent(content);
  if (!clean.bride.name.trim() || !clean.groom.name.trim()) {
    return { ok: false, error: "Bride and groom names are required." };
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: clean.timeZone });
  } catch {
    return { ok: false, error: `"${clean.timeZone}" is not a valid time zone (e.g. Asia/Kolkata).` };
  }
  for (const e of clean.events) {
    if (!DATE_RE.test(e.date)) return { ok: false, error: `"${e.title}" needs a valid date.` };
    if (!TIME_RE.test(e.time)) return { ok: false, error: `"${e.title}" needs a valid time.` };
    e.durationHours = Number(e.durationHours) > 0 ? Number(e.durationHours) : 3;
    e.notes = e.notes.map((n) => n.trim()).filter(Boolean);
  }
  for (const p of [clean.bride, clean.groom]) p.siblings = p.siblings.map((t) => t.trim()).filter(Boolean);
  if (clean.status !== "draft" && clean.status !== "live") clean.status = "live";
  clean.messages.intimate = clean.messages.intimate.filter((t) => t.trim());
  clean.messages.announce = clean.messages.announce.filter((t) => t.trim());
  clean.saveTheDate.preParagraphs = clean.saveTheDate.preParagraphs.filter((t) => t.trim());
  clean.saveTheDate.reasons = clean.saveTheDate.reasons.map((t) => t.trim()).filter(Boolean);
  if (!["auto", "before", "after"].includes(clean.saveTheDate.mode)) clean.saveTheDate.mode = "auto";
  clean.chat.suggestions = clean.chat.suggestions.map((t) => t.trim()).filter(Boolean).slice(0, 6);
  clean.chat.extraInfo = clean.chat.extraInfo.slice(0, 4000);
  clean.faqs = clean.faqs.filter((f) => f.q.trim());
  clean.contacts = clean.contacts.filter((c) => c.name.trim() || c.phone.trim());
  // The photo list is managed on /admin/photos and by the upload script, so keep what is stored:
  // saving here must never drop photos added since this page was opened.
  const stored = await readStoredContent().catch(() => null);
  clean.gallery = Array.isArray(stored?.gallery) ? stored.gallery : clean.gallery.map((g) => g.trim()).filter(Boolean);
  clean.travel.arrive = clean.travel.arrive.filter((a) => a.label.trim() || a.text.trim());

  try {
    await writeStoredContent(clean);
  } catch (err) {
    return { ok: false, error: `Could not save: ${err instanceof Error ? err.message : String(err)}` };
  }
  updateTag(INVITE_TAG);
  return { ok: true };
}

/* ---------- Photos (/admin/photos) ---------- */

const GALLERY_URL = /^\/media\/gallery\/[a-z0-9][a-z0-9._-]*$/i;
const EXPIRED = "Your session has expired. Please log in again.";

/** Saves a batch of review decisions (null clears a decision, back to "to review"). */
export async function savePhotoStatuses(
  changes: Record<string, PhotoDecision | null>,
): Promise<{ ok: boolean; error?: string }> {
  if (!(await isAdmin())) return { ok: false, error: EXPIRED };
  try {
    const decisions = await readPhotoStatuses();
    for (const [url, d] of Object.entries(changes)) {
      if (!GALLERY_URL.test(url)) continue;
      if (d === null) delete decisions[url];
      else if (d.status === "keep" || d.status === "archive") {
        // Only kept photos can be on the site or marked for the I-130; a highlight must be on the site.
        const keep = d.status === "keep";
        const onSite = keep && Boolean(d.onSite);
        decisions[url] = { status: d.status, onSite, highlight: onSite && Boolean(d.highlight), i130: keep && Boolean(d.i130) };
      }
    }
    await writePhotoStatuses(decisions);
  } catch (err) {
    return { ok: false, error: `Could not save: ${err instanceof Error ? err.message : String(err)}` };
  }
  updateTag(INVITE_TAG);
  return { ok: true };
}

/** Adds newly uploaded photos to the end of the photo list. Returns the full list. */
export async function addGalleryPhotos(urls: string[]): Promise<{ ok: boolean; gallery?: string[]; error?: string }> {
  if (!(await isAdmin())) return { ok: false, error: EXPIRED };
  try {
    const content = mergeContent(await readStoredContent());
    const have = new Set(content.gallery);
    for (const url of urls) if (GALLERY_URL.test(url) && !have.has(url)) content.gallery.push(url);
    await writeStoredContent(content);
    updateTag(INVITE_TAG);
    return { ok: true, gallery: content.gallery };
  } catch (err) {
    return { ok: false, error: `Could not save: ${err instanceof Error ? err.message : String(err)}` };
  }
}
