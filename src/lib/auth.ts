import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "invite_admin";

/** Session token derived from ADMIN_PASSWORD, so changing the password logs everyone out. */
export function sessionToken(): string | null {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return null;
  return createHmac("sha256", pw).update("invite-admin-session-v1").digest("hex");
}

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export const GALLERY_COOKIE = "invite_gallery";

/** Gallery session token derived from GALLERY_PASSWORD (null when the gallery is open to everyone). */
export function galleryToken(): string | null {
  const pw = process.env.GALLERY_PASSWORD;
  if (!pw) return null;
  return createHmac("sha256", pw).update("invite-gallery-session-v1").digest("hex");
}

/** True when GALLERY_PASSWORD is unset, the visitor entered it, or they are signed in as admin. */
export async function canViewGallery(): Promise<boolean> {
  // Read the request first, always: this keeps the gallery rendered per visitor, so it can never be
  // baked into a static page that skips the password check.
  const jar = await cookies();
  const expected = galleryToken();
  if (!expected) return true;
  if (await isAdmin()) return true;
  const got = jar.get(GALLERY_COOKIE)?.value;
  return !!got && safeEqual(got, expected);
}

export async function isAdmin(): Promise<boolean> {
  const expected = sessionToken();
  if (!expected) return false;
  const got = (await cookies()).get(SESSION_COOKIE)?.value;
  return !!got && safeEqual(got, expected);
}
