/**
 * Server-side storage for the editable invite content.
 *
 * - On Vercel (a Blob store is connected, so BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID is set):
 *   a single private JSON blob.
 * - Locally (no Blob env vars): .data/invite.json in the project folder.
 */
import { get, list, put } from "@vercel/blob";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { InviteContent, PhotoDecision } from "@/config/invite";

const BLOB_PATH = "invite/content.json";
const LOCAL_FILE = path.join(process.cwd(), ".data", "invite.json");

export const usingBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export async function readStoredContent(): Promise<Partial<InviteContent> | null> {
  try {
    if (usingBlob()) {
      const res = await get(BLOB_PATH, { access: "private", useCache: false });
      if (!res || res.statusCode !== 200) return null;
      return JSON.parse(await new Response(res.stream).text());
    }
    return JSON.parse(await readFile(LOCAL_FILE, "utf8"));
  } catch {
    // Missing file/blob or unreadable JSON: fall back to defaults.
    return null;
  }
}

export async function writeStoredContent(content: InviteContent): Promise<void> {
  const json = JSON.stringify(content, null, 2);
  if (usingBlob()) {
    await put(BLOB_PATH, json, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return;
  }
  await mkdir(path.dirname(LOCAL_FILE), { recursive: true });
  await writeFile(LOCAL_FILE, json, "utf8");
}

/* ---------- Photo review decisions (a CSV in storage) ---------- */

/**
 * One row per reviewed photo, so it opens in Excel or Google Sheets:
 *   photo,status,show_on_site,i130,highlight
 *   /media/gallery/dsc00001-….jpg,keep,yes,no,yes
 * Kept apart from the content so saving one never overwrites the other.
 */
const PHOTOS_CSV = "invite/photos.csv";
const LOCAL_PHOTOS_CSV = path.join(process.cwd(), ".data", "photos.csv");
/** The earlier JSON format; read once if no CSV exists yet, then replaced by the CSV on the next save. */
const OLD_PHOTOS_JSON = "invite/photos.json";
const OLD_LOCAL_PHOTOS_JSON = path.join(process.cwd(), ".data", "photos.json");
const CSV_HEADER = "photo,status,show_on_site,i130,highlight";

async function readText(blobPath: string, localFile: string): Promise<string | null> {
  try {
    if (usingBlob()) {
      const res = await get(blobPath, { access: "private", useCache: false });
      if (!res || res.statusCode !== 200) return null;
      return await new Response(res.stream).text();
    }
    return await readFile(localFile, "utf8");
  } catch {
    return null;
  }
}

/** Splits one CSV line, honouring double-quoted fields. */
function csvCells(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      cells.push(cur);
      cur = "";
    } else cur += c;
  }
  cells.push(cur);
  return cells.map((v) => v.trim());
}

const csvField = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function parsePhotoCsv(text: string): Record<string, PhotoDecision> {
  const out: Record<string, PhotoDecision> = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [photo, status, site, i130, highlight] = csvCells(line);
    const s = status?.toLowerCase();
    if (!photo || (s !== "keep" && s !== "archive")) continue; // also skips the header
    const yes = (v: string | undefined) => s === "keep" && /^(yes|y|true|1)$/i.test(v ?? "");
    // Rows written before a column existed simply read as "no". A highlight is always on the website.
    out[photo] = { status: s, onSite: yes(site), highlight: yes(site) && yes(highlight), i130: yes(i130) };
  }
  return out;
}

export function photoCsv(decisions: Record<string, PhotoDecision>): string {
  const rows = Object.entries(decisions)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([photo, d]) => {
      const flag = (on: boolean) => (d.status === "keep" && on ? "yes" : "no");
      return [csvField(photo), d.status, flag(d.onSite), flag(d.i130), flag(d.onSite && d.highlight)].join(",");
    });
  return [CSV_HEADER, ...rows].join("\n") + "\n";
}

/** Each reviewed photo's decision, keyed by its /media URL. */
export async function readPhotoStatuses(): Promise<Record<string, PhotoDecision>> {
  const csv = await readText(PHOTOS_CSV, LOCAL_PHOTOS_CSV);
  if (csv !== null) return parsePhotoCsv(csv);
  // No CSV yet: carry over decisions saved in the earlier JSON format.
  const old = await readText(OLD_PHOTOS_JSON, OLD_LOCAL_PHOTOS_JSON);
  if (!old) return {};
  try {
    const status = (JSON.parse(old) as { status?: Record<string, string> }).status ?? {};
    const out: Record<string, PhotoDecision> = {};
    for (const [url, s] of Object.entries(status)) {
      if (s === "site") out[url] = { status: "keep", onSite: true, highlight: false, i130: false };
      else if (s === "bookmark") out[url] = { status: "keep", onSite: false, highlight: false, i130: false };
      else if (s === "hidden") out[url] = { status: "archive", onSite: false, highlight: false, i130: false };
    }
    return out;
  } catch {
    return {};
  }
}

export async function writePhotoStatuses(decisions: Record<string, PhotoDecision>): Promise<void> {
  const csv = photoCsv(decisions);
  if (usingBlob()) {
    await put(PHOTOS_CSV, csv, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "text/csv; charset=utf-8",
    });
    return;
  }
  await mkdir(path.dirname(LOCAL_PHOTOS_CSV), { recursive: true });
  await writeFile(LOCAL_PHOTOS_CSV, csv, "utf8");
}

/* ---------- Photos (gallery & portraits) ---------- */

const MEDIA_DIR = path.join(process.cwd(), ".data", "media");
const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const TYPE_BY_EXT: Record<string, string> = Object.fromEntries(Object.entries(EXT_BY_TYPE).map(([t, e]) => [e, t]));

/** Only these top-level folders may be uploaded to / served. */
export const MEDIA_FOLDERS = ["gallery", "couple"] as const;

export function isAllowedMediaPath(p: string) {
  return (
    !p.includes("..") &&
    !p.startsWith("/") &&
    /^[a-z0-9][a-z0-9._/-]*$/i.test(p) &&
    MEDIA_FOLDERS.some((f) => p.startsWith(`${f}/`))
  );
}

/**
 * Saves an uploaded image. On Vercel it goes into the private Blob store under
 * `<folder>/…` (random suffix added, so names never collide); locally into .data/media.
 * Returns the pathname to store, e.g. "gallery/photo-x7Kq2.jpg".
 */
export async function saveMedia(folder: (typeof MEDIA_FOLDERS)[number], file: File): Promise<string> {
  const ext = EXT_BY_TYPE[file.type];
  if (!ext) throw new Error("Please upload a JPG, PNG, WebP or GIF image.");
  const base =
    file.name
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "photo";

  if (usingBlob()) {
    const r = await put(`${folder}/${base}.${ext}`, file, {
      access: "private",
      addRandomSuffix: true,
      contentType: file.type,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    });
    return r.pathname;
  }
  const rel = `${folder}/${base}-${Date.now().toString(36)}.${ext}`;
  const full = path.join(MEDIA_DIR, rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, Buffer.from(await file.arrayBuffer()));
  return rel;
}

/**
 * Every photo actually stored in the gallery folder, as /media URLs in file-name order (camera order for
 * DSC0001.jpg-style names). Photos can be in storage without being in the content's list, e.g. when an
 * upload stopped part-way, so the photo screens use this as well as the list.
 */
export async function listGalleryMedia(): Promise<string[]> {
  try {
    const paths: string[] = [];
    if (usingBlob()) {
      let cursor: string | undefined;
      do {
        const page = await list({ prefix: "gallery/", cursor, limit: 1000 });
        paths.push(...page.blobs.map((b) => b.pathname));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    } else {
      const dir = path.join(MEDIA_DIR, "gallery");
      paths.push(...(await readdir(dir)).filter((f) => !f.startsWith(".")).map((f) => `gallery/${f}`));
    }
    return paths
      .filter((p) => isAllowedMediaPath(p) && /\.(jpe?g|png|webp|gif)$/i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((p) => `/media/${p}`);
  } catch {
    return [];
  }
}

/** Reads a stored image for serving. Returns null if it doesn't exist. */
export async function loadMedia(
  pathname: string,
): Promise<{ body: ReadableStream<Uint8Array> | Uint8Array; contentType: string } | null> {
  try {
    if (usingBlob()) {
      const res = await get(pathname, { access: "private" });
      if (!res || res.statusCode !== 200) return null;
      return { body: res.stream, contentType: res.blob.contentType };
    }
    const buf = await readFile(path.join(MEDIA_DIR, pathname));
    const ext = pathname.split(".").pop()?.toLowerCase() ?? "";
    return { body: new Uint8Array(buf), contentType: TYPE_BY_EXT[ext] ?? "application/octet-stream" };
  } catch {
    return null;
  }
}
