/**
 * Upload every photo in a folder to the gallery (Vercel Blob) and add them to the site.
 *
 *   node scripts/upload-gallery.mjs
 *   node scripts/upload-gallery.mjs "/Volumes/Lexar/8.12.2026 Sana Yamin Nikah"
 *
 * Needs BLOB_READ_WRITE_TOKEN in .env. Run it from Terminal so macOS allows the USB drive.
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { get, put } from "@vercel/blob";

const exec = promisify(execFile);
const DEFAULT_DIR = "/Volumes/Lexar/8.12.2026 Sana Yamin Nikah";
const IMAGE = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif", ".tif", ".tiff"]);
const CONCURRENCY = 3;

function loadEnv() {
  const text = readFileSync(new URL("../.env", import.meta.url), "utf8");
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    const key = t.slice(0, i).trim();
    const value = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is missing from .env");
  }
}

async function listImages(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listImages(full)));
    else if (IMAGE.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

async function toJpeg(src, dest) {
  await exec("sips", [
    "-s", "format", "jpeg",
    "-s", "formatOptions", "85",
    "--resampleHeightWidthMax", "2400",
    src,
    "--out", dest,
  ]);
}

function slug(filePath) {
  const base = path.basename(filePath, path.extname(filePath));
  return base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "photo";
}

async function uploadOne(src, workDir, index) {
  const dest = path.join(workDir, `${index}.jpg`);
  await toJpeg(src, dest);
  const body = await readFile(dest);
  const blob = await put(`gallery/${slug(src)}.jpg`, body, {
    access: "private",
    addRandomSuffix: true,
    contentType: "image/jpeg",
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  });
  return `/media/${blob.pathname}`;
}

async function addToGallery(urls) {
  const res = await get("invite/content.json", { access: "private", useCache: false });
  if (!res || res.statusCode !== 200) throw new Error("Could not read invite/content.json");
  const content = JSON.parse(await new Response(res.stream).text());
  const gallery = Array.isArray(content.gallery) ? content.gallery : [];
  const have = new Set(gallery);
  for (const url of urls) if (!have.has(url)) gallery.push(url);
  content.gallery = gallery;
  await put("invite/content.json", JSON.stringify(content, null, 2), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  return gallery.length;
}

async function main() {
  loadEnv();
  const dir = process.argv[2] || DEFAULT_DIR;
  let files;
  try {
    files = await listImages(dir);
  } catch (err) {
    if (err && err.code === "EPERM") {
      throw new Error(
        `macOS blocked access to ${dir}.\n` +
          `Cursor cannot read USB drives. Run this same command in Terminal.app,\n` +
          `or allow Cursor under System Settings → Privacy & Security → Files and Folders → Removable Volumes.`,
      );
    }
    throw err;
  }
  if (!files.length) {
    console.log(`No photos in ${dir}`);
    return;
  }
  console.log(`Uploading ${files.length} photos from ${dir}`);
  const workDir = await mkdtemp(path.join(tmpdir(), "nikah-gallery-"));
  const urls = [];
  const failed = [];
  let next = 0;

  async function worker() {
    while (next < files.length) {
      const i = next++;
      const file = files[i];
      try {
        const url = await uploadOne(file, workDir, i);
        urls.push(url);
        console.log(`${urls.length + failed.length}/${files.length}  ${path.basename(file)}`);
      } catch (err) {
        failed.push(file);
        console.error(`FAILED ${path.basename(file)}: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await rm(workDir, { recursive: true, force: true });
  if (!urls.length) throw new Error("Nothing uploaded.");
  const total = await addToGallery(urls);
  console.log(`Done. ${urls.length} uploaded, ${failed.length} failed. Gallery now has ${total} photos.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
