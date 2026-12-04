import { svgInner } from "@/lib/svg";

/*
 * Print-only drawing. When Chrome prints to PDF it turns CSS background images, CSS opacity/masks
 * and even SVG <pattern> fills into 72-dpi bitmaps, which look pixelated on paper. So on the card
 * every pattern is laid out as repeated copies of the tile (<use>), each clipped to its cell, in
 * solid colours. Everything stays vector and prints sharp at any size.
 */

/** Top-left corners of the tiles needed to cover a w × h area, with the grid offset by (x0, y0). */
function grid(w: number, h: number, size: number, x0 = 0, y0 = 0) {
  const sx = (((x0 % size) + size) % size) - size;
  const sy = (((y0 % size) + size) % size) - size;
  const out: [number, number][] = [];
  for (let y = sy; y < h; y += size) for (let x = sx; x < w; x += size) out.push([x, y]);
  return out;
}

/** <defs> for one tile, drawn at `size` and clipped to its own cell. `tile` is a complete 100 × 100 SVG string. */
function TileDef({ id, tile, size }: { id: string; tile: string; size: number }) {
  return (
    <defs>
      <clipPath id={`${id}-cell`}>
        {/* a hair of overlap hides anti-aliasing seams between neighbouring tiles */}
        <rect x="-0.6" y="-0.6" width="101.2" height="101.2" />
      </clipPath>
      <g id={id}>
        <g
          transform={`scale(${size / 100})`}
          clipPath={`url(#${id}-cell)`}
          dangerouslySetInnerHTML={{ __html: svgInner(tile) }}
        />
      </g>
    </defs>
  );
}

/** Fills its (positioned) parent, which is `width` × `height` CSS px, with a repeating tile. */
export function VectorPattern({
  id,
  tile,
  size,
  width,
  height,
  x = 0,
  y = 0,
}: {
  id: string;
  tile: string;
  size: number;
  width: number;
  height: number;
  x?: number;
  y?: number;
}) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 size-full"
      aria-hidden="true"
    >
      <TileDef id={id} tile={tile} size={size} />
      {grid(width, height, size, x, y).map(([tx, ty]) => (
        <use key={`${tx},${ty}`} href={`#${id}`} x={tx} y={ty} />
      ))}
    </svg>
  );
}
