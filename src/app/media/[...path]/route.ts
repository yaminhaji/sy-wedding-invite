import { isAllowedMediaPath, loadMedia } from "@/lib/store";

/**
 * Public address for uploaded photos: /media/gallery/<file>. The Blob store itself stays private.
 * Add ?download=1 (optionally &name=Nice-Name.jpg) to make the browser save the file instead of showing it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const pathname = path.map(decodeURIComponent).join("/");
  if (!isAllowedMediaPath(pathname)) return new Response("Not found", { status: 404 });

  const media = await loadMedia(pathname);
  if (!media) return new Response("Not found", { status: 404 });

  const headers: Record<string, string> = {
    "Content-Type": media.contentType,
    // File names are unique per upload, so they can be cached for a year.
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  const query = new URL(req.url).searchParams;
  if (query.has("download")) {
    // Only letters, digits, dots, dashes and underscores, so the header can't be tampered with.
    const fallback = pathname.split("/").pop() ?? "photo.jpg";
    const name = (query.get("name") || fallback).replace(/[^a-z0-9._-]+/gi, "-").slice(0, 80) || "photo.jpg";
    headers["Content-Disposition"] = `attachment; filename="${name}"`;
  }

  return new Response(media.body as BodyInit, { headers });
}
