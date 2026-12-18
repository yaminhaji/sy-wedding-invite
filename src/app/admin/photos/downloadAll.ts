"use client";

import { downloadZip } from "client-zip";
import { useCallback, useRef, useState } from "react";

type State =
  | { kind: "idle" }
  | { kind: "running"; done: number; total: number }
  | { kind: "done" | "error"; message: string };

/** The parts of the File System Access API used here (Chrome and Edge on desktop). */
type SavePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array>> }>;

/** "0007-dsc00007.jpg": the photo's number, then its original name without the storage's random suffix. */
function fileName(url: string, n: number) {
  const file = url.split("/").pop() ?? "photo.jpg";
  const ext = (file.match(/\.([a-z0-9]+)$/i)?.[1] ?? "jpg").toLowerCase();
  const base = file.replace(/\.[^.]+$/, "").replace(/-[A-Za-z0-9]{20,}$/, "") || "photo";
  return `${String(n).padStart(4, "0")}-${base}.${ext}`;
}

/**
 * Downloads a list of photos as one zip, built in the browser (Vercel can't zip hundreds of MB on the server).
 * Where the browser can save straight to disk (Chrome/Edge desktop) the zip streams to the chosen file, so even
 * the whole library is fine; elsewhere the zip is assembled in memory, then downloaded.
 */
export function useDownloadAll() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const abort = useRef<AbortController | null>(null);

  const cancel = useCallback(() => abort.current?.abort(), []);

  const start = useCallback(async (urls: string[], label: string, number: Map<string, number>) => {
    if (!urls.length) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const total = urls.length;
    const zipName = `Wedding-Photos-${label.replace(/[^a-z0-9]+/gi, "-")}-${new Date().toISOString().slice(0, 10)}.zip`;

    // Ask where to save first, while the click still counts as a user action.
    const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
    let target: WritableStream<Uint8Array> | null = null;
    if (picker) {
      try {
        const handle = await picker({
          suggestedName: zipName,
          types: [{ description: "Zip archive", accept: { "application/zip": [".zip"] } }],
        });
        target = await handle.createWritable();
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // closed the save dialog
        target = null; // picker not allowed here: fall back to an in-memory zip
      }
    }

    let done = 0;
    setState({ kind: "running", done, total });
    async function* files() {
      for (const url of urls) {
        if (ctrl.signal.aborted) return;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`Could not download photo ${number.get(url) ?? ""} (${res.status}).`);
        yield { name: fileName(url, number.get(url) ?? done + 1), input: res, lastModified: new Date() };
        done++;
        setState({ kind: "running", done, total });
      }
    }

    try {
      const zip = downloadZip(files());
      if (target) {
        await zip.body!.pipeTo(target, { signal: ctrl.signal });
      } else {
        const blob = await zip.blob();
        if (ctrl.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = zipName;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      }
      setState({ kind: "done", message: `Saved ${total} photos as ${zipName}` });
    } catch (e) {
      if (ctrl.signal.aborted) setState({ kind: "done", message: "Download cancelled." });
      else setState({ kind: "error", message: e instanceof Error ? e.message : "The download failed." });
    } finally {
      abort.current = null;
    }
  }, []);

  return { state, start, cancel };
}
