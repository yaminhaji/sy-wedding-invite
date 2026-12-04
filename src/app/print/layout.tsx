import type { Metadata } from "next";
import { getInvite } from "@/lib/invite";
import "./print.css";

export const metadata: Metadata = {
  title: "Printable Invitation",
  // A print sheet, not a page for search engines.
  robots: { index: false, follow: false },
};

/** Bare layout: no header, footer, chat or draft ribbon, so only the card itself prints. */
export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  const { invite } = await getInvite();
  return (
    <main className="print-root flex-1" data-status={invite.status}>
      {children}
    </main>
  );
}
