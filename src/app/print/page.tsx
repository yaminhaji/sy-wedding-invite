import type { Metadata } from "next";
import QRCode from "qrcode";
import { Flourish, Rosette } from "@/components/Ornaments";
import { SITE_URL, type Person } from "@/config/invite";
import { formatHijri, formatTimeRange, scheduleLines } from "@/lib/dates";
import { getInvite } from "@/lib/invite";
import { lineTileSvg, mix } from "@/lib/svg";
import { makeFill } from "@/lib/tags";
import { PrintButton } from "./PrintButton";
import { VectorPattern } from "./Vector";

export const metadata: Metadata = { title: "Printable Invitation" };

/** Sheet size in CSS px (96 px per inch), for laying out the vector pattern. */
const SHEET_W = (148 * 96) / 25.4;
const SHEET_H = (210 * 96) / 25.4;
/** The date panel takes 38% of the width. */
const PANEL_W = SHEET_W * 0.38;

/**
 * A one-page A5 invitation card (148 × 210 mm) with the site's content and styling, laid out like
 * "The Day" on the site: a burgundy date panel beside an ivory card. Each fact appears once.
 * Open /print and use "Print / Save as PDF". Sizes are fixed so screen and paper match.
 */
export default async function PrintPage() {
  const { invite, sortedEvents } = await getInvite();
  const { bride, groom, timeZone, city, theme } = invite;
  const main = sortedEvents[0];
  const fill = makeFill(main, timeZone);
  const hijri = main ? formatHijri(main.start, timeZone) : null;

  // Same as the site: the evening's range ("6:00 – 11:00 PM") and the order of the evening.
  const timeRange = main ? formatTimeRange(main, timeZone) : "";
  const schedule = main ? scheduleLines(main, timeZone) : [];
  const part = (o: Intl.DateTimeFormatOptions) =>
    main ? new Intl.DateTimeFormat("en-GB", { ...o, timeZone }).format(new Date(main.start)) : "";
  // The date panel already says when the Nikaah and Walima happen, so skip notes that repeat it.
  const notes = (main?.notes ?? []).filter(
    (n) => !/\{(time|nikaahTime)\}/.test(n) && !/maghrib/i.test(n) && !/walima.*follow/i.test(n),
  );

  // QR code to the website, as vector paths in the text colour.
  const qrSvg = await QRCode.toString(SITE_URL, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: theme.text, light: "#0000" },
  });
  const siteLabel = SITE_URL.replace(/^https?:\/\/(www\.)?/, "");

  // Solid colour for the lattice (same look as the site's translucent overlay, but print-safe).
  const bandLattice = lineTileSvg(mix("#e0c88f", theme.highlight, 0.2));
  // A light, see-through-looking field to write the guest's name and number of persons in. Pre-mixed as a solid
  // colour, because real CSS transparency is rasterized (blurry) when Chrome prints to PDF.
  const fieldTint = mix(mix(theme.background, "#ffffff", 0.45), theme.highlight, 0.28);

  return (
    <>
      {/* on-screen toolbar (hidden when printing) */}
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 border-b border-gold/60 bg-ivory/95 px-4 py-4 text-center backdrop-blur">
        <p className="font-serif text-lg text-ink">
          A5 card. For best results, turn on <strong>Background graphics</strong> and set margins to{" "}
          <strong>None</strong>.
        </p>
        <PrintButton />
      </div>
      {invite.status === "draft" && (
        <p className="no-print bg-rosegold-deep px-4 py-2 text-center font-serif text-base text-ivory">
          The site is in Draft, so these details may still change.
        </p>
      )}

      <div className="print-stack">
        <section className="sheet grid grid-cols-[38fr_62fr]" aria-label="Invitation">
          {/* ---------- the facts, in the order a guest needs them: when → where → persons → how to get there ---------- */}
          {/*
            One centred stack on a single axis, 8-pt spacing scale: 32px between groups, 4–8px inside
            a group, and the whole stack centred vertically so the space above and below is equal.
          */}
          <div className="relative flex flex-col items-center justify-center bg-rosegold px-3 py-8 text-center">
            <VectorPattern id="band-lattice" tile={bandLattice} size={72} width={PANEL_W} height={SHEET_H} x={-14} />

            <div className="relative flex w-full flex-col items-center gap-8">
              {main ? (
                <>
                  {/* when */}
                  <div>
                    <p className="caps text-[1.05rem] font-semibold tracking-[0.2em] text-gold-light">
                      {part({ weekday: "long" })}
                    </p>
                    <p className="mt-1 font-serif text-[5.75rem] font-semibold leading-none text-ivory">
                      {part({ day: "numeric" })}
                    </p>
                    <p className="caps mt-2 text-[1rem] font-semibold text-ivory">
                      {part({ month: "long", year: "numeric" })}
                    </p>
                    {hijri && <p className="mt-1 font-serif text-[0.92rem] leading-tight text-ivory/90">{hijri}</p>}
                    <p className="caps mt-4 text-[1rem] font-semibold text-gold-light">{timeRange}</p>
                    <p className="mt-1 font-serif text-[0.88rem] italic leading-snug text-ivory">
                      {schedule.map((line) => (
                        <span key={line} className="block">
                          {line}
                        </span>
                      ))}
                    </p>
                  </div>

                  {/* where */}
                  <div>
                    <p className="caps text-[0.9rem] font-semibold tracking-[0.2em] text-gold-light">Venue</p>
                    <p className="mt-1 text-balance font-serif text-[1.15rem] font-semibold leading-tight text-ivory">
                      {main.venue}
                    </p>
                    <p className="mx-auto mt-1 max-w-[11rem] text-balance font-serif text-[0.78rem] leading-snug text-ivory/90">
                      {main.address}
                    </p>
                  </div>
                </>
              ) : (
                <p className="font-serif text-xl text-ivory">{city}</p>
              )}

              {/* the guest: their name, then how many persons (1, 2, 3…, which is how plus-ones are given),
                  both written in by hand. A two-column form: labels left-aligned on one edge,
                  the name field spans the panel width, the number box is sized for a handwritten number, both fields share a left edge, and
                  every word sits on its field's gold line (baseline alignment). */}
              <div className="grid w-full grid-cols-[auto_1fr] items-baseline gap-x-[2mm] gap-y-[3mm] font-serif text-[1rem] italic leading-none text-ivory">
                <span className="justify-self-start">Name</span>
                <span
                  className="block h-[7mm] w-full border-b-[1.5px] border-gold-light"
                  style={{ backgroundColor: fieldTint }}
                  aria-label="Guest name"
                />
                <span className="justify-self-start">For</span>
                <span className="flex items-baseline gap-[2mm]">
                  <span
                    className="block h-[7mm] w-[14mm] shrink-0 border-b-[1.5px] border-gold-light"
                    style={{ backgroundColor: fieldTint }}
                    aria-label="Number of persons"
                  />
                  <span>persons</span>
                </span>
              </div>

              {/* how to get there */}
              <div>
                <div className="mx-auto box-border size-[22mm] border border-gold-light bg-ivory p-[1.5mm]">
                  <div className="print-qr size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                </div>
                <p className="mt-2 font-serif text-[0.8rem] font-semibold leading-tight text-ivory">{siteLabel}</p>
                <p className="mt-0.5 font-serif text-[0.78rem] italic leading-tight text-ivory">Scan for map &amp; details</p>
              </div>
            </div>
          </div>

          {/* ---------- the invitation: who invites, whose wedding, families, then blessings and notes ---------- */}
          <div className="invite-card flex flex-col items-center justify-between px-[6mm] py-[5mm] text-center">
            <div className="w-full">
              <p className="font-arabic text-[1.25rem] leading-[1.7] text-gold-deep" lang="ar" dir="rtl">
                ﷽
              </p>
              <p className="font-serif text-[0.78rem] italic leading-tight text-muted">
                In the name of Allah, the Most Gracious, the Most Merciful
              </p>
              <p className="eyebrow mt-1.5 text-balance text-[0.62rem] tracking-[0.12em]">
                With the blessings of <span className="whitespace-nowrap">Allah (SWT)</span> and our families
              </p>
              {main && (
                <p className="mx-auto mt-1 max-w-[17rem] text-balance font-serif text-[0.95rem] leading-snug text-muted">
                  we invite you to celebrate the {main.title} of
                </p>
              )}

              <h1 className="mt-1.5">
                <span className="block whitespace-nowrap font-script text-[1.95rem] leading-[1.2] text-ink">
                  {bride.name}
                </span>
                <span className="block font-script text-[1.4rem] leading-[1.1] text-rosegold">and</span>
                <span className="block whitespace-nowrap font-script text-[1.95rem] leading-[1.2] text-ink">
                  {groom.name}
                </span>
              </h1>

              <Flourish className="mx-auto mt-1.5 w-32" />
            </div>

            {/* families */}
            <div className="grid w-full grid-cols-[1fr_auto_1fr] items-start gap-2">
              <Family person={bride} label="The Bride" />
              <div className="pt-1">
                <Rosette size={16} />
              </div>
              <Family person={groom} label="The Groom" />
            </div>

            {/* verse */}
            <div className="w-full">
              <p className="text-balance font-serif text-[0.9rem] italic leading-snug text-ink">
                &ldquo;And of His signs is that He created for you from yourselves mates that you may find tranquillity
                in them, and He placed between you affection and mercy.&rdquo;
              </p>
              <p className="caps mt-1 text-[0.56rem] text-gold-deep">Surah Ar-Rum · 30:21</p>
            </div>

            {notes.length > 0 && (
              <div className="w-full">
                <p className="eyebrow text-[0.62rem]">Kindly note</p>
                <ul className="mt-1 font-serif text-[0.88rem] italic leading-snug text-ink">
                  {notes.map((n, i) => (
                    <li key={n} className="mx-auto max-w-[18rem] text-balance">
                      {i > 0 && (
                        <span aria-hidden="true" className="block py-1 text-[0.5rem] not-italic leading-none text-rosegold">
                          ◆
                        </span>
                      )}
                      {fill(n)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* closing blessing */}
            <div className="w-full">
              <Flourish className="mx-auto mb-1.5 w-24" />
              <p className="text-balance font-script text-[1.45rem] leading-[1.2] text-rosegold">{invite.bringNote}</p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

function Family({ person, label }: { person: Person; label: string }) {
  return (
    <div>
      <p className="eyebrow text-[0.64rem]">{label}</p>
      {person.parents && (
        <div className="mt-0.5">
          <p className="caps text-[0.55rem] font-semibold text-gold-deep">{person.relation}</p>
          {person.parents.split("&").map((name) => (
            <p key={name} className="font-serif text-[0.8rem] font-semibold leading-tight text-ink">
              {name.trim()}
            </p>
          ))}
        </div>
      )}
      {person.siblings.length > 0 && (
        <div className="mt-1">
          <p className="caps text-[0.55rem] font-semibold text-gold-deep">{person.siblingsLabel}</p>
          {person.siblings.map((name) => (
            <p key={name} className="font-serif text-[0.8rem] font-semibold leading-tight text-ink">
              {name}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
