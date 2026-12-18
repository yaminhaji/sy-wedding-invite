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

  // Downloads are named like "Sana-Yamin-Photo-07.jpg".
  const filePrefix = coupleTitle.replace(/&/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  const pad = String(photos.length).length;

  return (
    <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
      {photos.map((src, i) => {
        const name = `${filePrefix}-Photo-${String(i + 1).padStart(Math.max(2, pad), "0")}.jpg`;
        return (
          <figure key={src} className="card relative mb-4 break-inside-avoid p-2">
            <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`Open photo ${i + 1} full size`}>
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
            <a
              href={`${src}?download=1&name=${name}`}
              download={name}
              aria-label={`Download photo ${i + 1}`}
              className="caps absolute bottom-4 right-4 inline-flex items-center gap-1.5 border border-gold bg-ivory/95 px-3 py-2 text-[0.7rem] font-semibold tracking-[0.14em] text-rosegold-deep shadow-md transition-colors hover:bg-rosegold hover:text-ivory"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Download
            </a>
          </figure>
        );
      })}
    </div>
  );
}
