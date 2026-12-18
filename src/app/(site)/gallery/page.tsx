import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { Medallion } from "@/components/Ornaments";
import { PageHeader } from "@/components/PageHeader";
import { canViewGallery } from "@/lib/auth";
import { getGalleryMedia, getInvite, getPhotoStatuses, photoLibrary } from "@/lib/invite";
import { GalleryLogin } from "./GalleryLogin";

export const metadata: Metadata = { title: "Gallery" };

export default function GalleryPage() {
  return (
    <>
      <PageHeader eyebrow="Moments" title="Gallery" />
      <div className="pattern-strip" />

      <section className="mx-auto max-w-6xl px-5 py-16 sm:py-24">
        <Suspense fallback={<p className="text-center font-serif text-2xl text-muted">Loading photos…</p>}>
          <GalleryContent />
        </Suspense>
      </section>
    </>
  );
}

/** Password check (GALLERY_PASSWORD), then only the photos marked Keep + "show on site" in /admin/photos. */
async function GalleryContent() {
  if (!(await canViewGallery())) return <GalleryLogin />;

  const [{ invite, coupleTitle }, stored, status] = await Promise.all([
    getInvite(),
    getGalleryMedia(),
    getPhotoStatuses(),
  ]);
  // Only photos marked Keep + "show on site" in /admin/photos.
  const photos = photoLibrary(invite.gallery, stored).filter((src) => status[src]?.status === "keep" && status[src].onSite);

  if (!photos.length) {
    return (
      <>
        <p className="mb-10 text-center font-serif text-3xl font-semibold text-rosegold-deep sm:text-4xl">
          Photos coming soon
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              className={`flex items-center justify-center border border-gold/60 bg-blush ${
                i % 3 === 1 ? "aspect-[3/4]" : "aspect-square"
              }`}
            >
              <Medallion size={44} />
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
      {photos.map((src, i) => (
        <a
          key={src}
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="card mb-4 block break-inside-avoid p-2"
          aria-label={`Open photo ${i + 1} full size`}
        >
          {/* width/height only set the placeholder shape; the photo keeps its own proportions once loaded */}
          <Image
            src={src}
            alt={`${coupleTitle} photo ${i + 1}`}
            width={1200}
            height={800}
            sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
            className="h-auto w-full"
          />
        </a>
      ))}
    </div>
  );
}
