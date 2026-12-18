"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { Medallion } from "@/components/Ornaments";
import { galleryLogin } from "./actions";

/** Shown instead of the photos when GALLERY_PASSWORD is set and the visitor hasn't entered it yet. */
export function GalleryLogin() {
  const router = useRouter();
  const [error, action, pending] = useActionState(async (prev: string | null, fd: FormData) => {
    const err = await galleryLogin(prev, fd);
    if (!err) router.refresh();
    return err;
  }, null);

  return (
    <div className="mx-auto max-w-md">
      <div className="card px-8 py-12 text-center">
        <Medallion className="mx-auto" size={44} />
        <h2 className="mt-4 font-serif text-3xl font-semibold text-ink">Our photos are private</h2>
        <p className="mt-2 font-serif text-xl text-muted">Please enter the password we shared with you.</p>
        <form action={action} className="mt-8 space-y-6 text-left">
          <label className="block">
            <span className="caps text-sm text-gold-deep">Password</span>
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              className="field"
            />
          </label>
          {error && (
            <p className="font-serif text-lg text-rosegold" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={pending} className="gold-btn gold-btn-solid w-full disabled:opacity-60">
            {pending ? "Opening…" : "View photos"}
          </button>
        </form>
      </div>
    </div>
  );
}
