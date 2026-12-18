"use server";

import { cookies } from "next/headers";
import { GALLERY_COOKIE, galleryToken, safeEqual } from "@/lib/auth";

/** Checks the gallery password and remembers the visitor for 90 days. Returns an error message or null. */
export async function galleryLogin(_prev: string | null, formData: FormData): Promise<string | null> {
  const expected = process.env.GALLERY_PASSWORD;
  if (!expected) return null;
  const pw = String(formData.get("password") ?? "").trim();
  if (!safeEqual(pw, expected)) return "That password isn't right. Please try again.";
  (await cookies()).set(GALLERY_COOKIE, galleryToken()!, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
  return null;
}
