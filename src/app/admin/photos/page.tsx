import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { isAdmin } from "@/lib/auth";
import { mergeContent, photoLibrary } from "@/lib/invite";
import { listGalleryMedia, readPhotoStatuses, readStoredContent } from "@/lib/store";
import { LoginForm } from "../LoginForm";
import { PhotoLibrary } from "./PhotoLibrary";

export const metadata: Metadata = { title: "Photos" };

export default function PhotosPage() {
  return (
    <Suspense fallback={<p className="p-10 text-center font-serif text-xl">Loading photos…</p>}>
      <PhotosGate />
    </Suspense>
  );
}

async function PhotosGate() {
  // Always render at request time: this screen shows live storage (the Blob listing reads the clock),
  // so it must never be prerendered.
  await connection();
  if (!process.env.ADMIN_PASSWORD || !(await isAdmin())) return <LoginForm />;
  // Read straight from storage (not the page cache), so photos the upload script just added show up,
  // including any that are stored but missing from the content's list.
  const [content, stored, status] = await Promise.all([
    readStoredContent().then(mergeContent),
    listGalleryMedia(),
    readPhotoStatuses(),
  ]);
  return (
    <PhotoLibrary
      photos={photoLibrary(content.gallery, stored)}
      initialStatus={status}
      galleryProtected={Boolean(process.env.GALLERY_PASSWORD)}
    />
  );
}
