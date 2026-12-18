import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { Flourish, Medallion } from "@/components/Ornaments";
import { PageHeader } from "@/components/PageHeader";
import { canViewGallery } from "@/lib/auth";
import { getGalleryMedia, getInvite, getPhotoStatuses, photoLibrary } from "@/lib/invite";
import { GalleryLogin } from "./GalleryLogin";
import { Lightbox } from "./Lightbox";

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
  // Only photos marked Keep + "show on site" in /admin/photos; ★ highlights are featured first.
  const photos = photoLibrary(invite.gallery, stored).filter((src) => status[src]?.status === "keep" && status[src].onSite);
  const highlights = photos.filter((src) => status[src].highlight);
  const rest = photos.filter((src) => !status[src].highlight);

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

  // Downloads are named like "Sana-Yamin-Photo-07.jpg", numbered in page order (highlights first).
  const filePrefix = coupleTitle.replace(/&/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  const pad = Math.max(2, String(photos.length).length);
  const fileName = (n: number) => `${filePrefix}-Photo-${String(n).padStart(pad, "0")}.jpg`;
  // The viewer steps through the photos in page order: highlights, then the rest.
  const ordered = [...highlights, ...rest].map((src, i) => ({
    src,
    alt: `${coupleTitle} photo ${i + 1}`,
    fileName: fileName(i + 1),
  }));

  return (
    <>
      <Lightbox items={ordered} />
      {highlights.length > 0 && (
        <section aria-labelledby="highlights" className={rest.length ? "mb-20 sm:mb-28" : ""}>
          <div className="text-center">
            <p className="eyebrow">Chosen by {coupleTitle}</p>
            <h2 id="highlights" className="mt-2 font-script text-6xl leading-tight text-ink sm:text-7xl">
              Our Highlights
            </h2>
            <Flourish className="mx-auto mt-3 w-48 sm:w-60" />
          </div>
          <div className="mt-10 columns-1 gap-6 md:columns-2">
            {highlights.map((src, i) => (
              <PhotoCard
                key={src}
                src={src}
                n={i + 1}
                alt={`${coupleTitle} highlight ${i + 1}`}
                fileName={fileName(i + 1)}
                sizes="(min-width: 1024px) 560px, (min-width: 768px) 50vw, 100vw"
                featured
              />
            ))}
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section aria-labelledby={highlights.length ? "more-moments" : undefined}>
          {highlights.length > 0 && (
            <div className="mb-10 text-center">
              <h2 id="more-moments" className="font-script text-5xl leading-tight text-ink sm:text-6xl">
                More moments
              </h2>
              <Flourish className="mx-auto mt-3 w-40 sm:w-52" />
            </div>
          )}
          <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
            {rest.map((src, i) => {
              const n = highlights.length + i + 1;
              return (
                <PhotoCard
                  key={src}
                  src={src}
                  n={n}
                  alt={`${coupleTitle} photo ${n}`}
                  fileName={fileName(n)}
                  sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
                />
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

/** One photo: opens full size when tapped, with a Download button that saves it under a friendly name. */
function PhotoCard({
  src,
  n,
  alt,
  fileName,
  sizes,
  featured = false,
}: {
  src: string;
  n: number;
  alt: string;
  fileName: string;
  sizes: string;
  featured?: boolean;
}) {
  return (
    <figure className={`card relative break-inside-avoid ${featured ? "mb-6 p-3" : "mb-4 p-2"}`}>
      <a href={src} data-lightbox={n - 1} aria-label={`Open photo ${n}`}>
        {/* width/height only set the placeholder shape; the photo keeps its own proportions once loaded */}
        <Image src={src} alt={alt} width={1200} height={800} sizes={sizes} className="h-auto w-full" />
      </a>
      <a
        href={`${src}?download=1&name=${fileName}`}
        download={fileName}
        aria-label={`Download photo ${n}`}
        className={`caps absolute inline-flex items-center gap-1.5 border border-gold bg-ivory/95 px-3 py-2 text-[0.7rem] font-semibold tracking-[0.14em] text-rosegold-deep shadow-md transition-colors hover:bg-rosegold hover:text-ivory ${
          featured ? "bottom-5 right-5" : "bottom-4 right-4"
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Download
      </a>
    </figure>
  );
}
