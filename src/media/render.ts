// Drawing the straightened page: for every output pixel, ask where it comes from in the
// photo (output -> page -> image, see domain/warp.ts) and sample the photo there. Working
// backwards like this leaves no holes in the output.
//
// The page's curves depend only on s across a row and only on t down a column, so they are
// looked up once per column and once per row, and each pixel is a few multiplications.

import { applyHomography } from '../domain/geometry';
import type { OutputLayout } from '../domain/types';
import { coons, type Warp } from '../domain/warp';
import type { Pyramid } from './pyramid';

/** A colour as [r, g, b, a], 0-255. */
export type Rgba = [number, number, number, number];

export interface RenderOptions {
  /** Where the output runs past the edge of the photo, and in the margins unless they show the photo. */
  fill: Rgba;
  /** The margins show the photo around the page; otherwise they are filled. */
  marginsShowPhoto: boolean;
}

/** The pixels of each copy of the photo, read once: reading them back from a canvas is slow. */
const pixelCache = new WeakMap<CanvasImageSource, ImageData>();

function pixelsOf(source: HTMLImageElement | HTMLCanvasElement): ImageData {
  let pixels = pixelCache.get(source);
  if (!pixels) {
    const width = (source as HTMLImageElement).naturalWidth || source.width;
    const height = (source as HTMLImageElement).naturalHeight || source.height;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(source, 0, 0);
    pixels = context.getImageData(0, 0, width, height);
    pixelCache.set(source, pixels);
  }
  return pixels;
}

/**
 * Straighten the page into a new canvas laid out as `layout`. `photo` is the photo's pyramid;
 * `pagePixels` is the page's longer side at the photo's own resolution, to pick the copy of
 * the photo with about as many pixels as the output needs.
 */
export function renderPage(photo: Pyramid, warp: Warp, layout: OutputLayout, pagePixels: number, { fill, marginsShowPhoto }: RenderOptions): HTMLCanvasElement {
  const outputLong = Math.max(layout.page.w, layout.page.h);
  const source = photo.forWidth(photo.width * Math.min(1, outputLong / pagePixels));
  const pixels = pixelsOf(source);
  const k = pixels.width / photo.width; // source pixels per photo pixel

  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext('2d')!;
  const result = context.createImageData(layout.width, layout.height);
  const out = result.data;
  const { page } = layout;

  // The curves at each column's s; the left and right curves are looked up per row.
  const top = { x: 0, y: 0 };
  const bottom = { x: 0, y: 0 };
  const left = { x: 0, y: 0 };
  const right = { x: 0, y: 0 };
  const columns = layout.width;
  const topX = new Float64Array(columns);
  const topY = new Float64Array(columns);
  const bottomX = new Float64Array(columns);
  const bottomY = new Float64Array(columns);
  const ss = new Float64Array(columns);
  for (let x = 0; x < columns; x++) {
    const s = (x + 0.5 - page.x) / page.w;
    ss[x] = s;
    if (warp.curved) {
      warp.curves.top.at(s, top);
      warp.curves.bottom.at(s, bottom);
      [topX[x], topY[x], bottomX[x], bottomY[x]] = [top.x, top.y, bottom.x, bottom.y];
    }
  }

  const H = warp.H;
  for (let y = 0; y < layout.height; y++) {
    const t = (y + 0.5 - page.y) / page.h;
    if (warp.curved) {
      warp.curves.left.at(t, left);
      warp.curves.right.at(t, right);
    }
    for (let x = 0; x < columns; x++) {
      const s = ss[x];
      const offset = (y * columns + x) * 4;
      if (!marginsShowPhoto && (s < 0 || s > 1 || t < 0 || t > 1)) {
        out.set(fill, offset);
        continue;
      }
      let ps = s;
      let pt = t;
      if (warp.curved) {
        top.x = topX[x]; top.y = topY[x]; bottom.x = bottomX[x]; bottom.y = bottomY[x];
        [ps, pt] = coons(s, t, top, bottom, left, right);
      }
      const [ix, iy] = applyHomography(H, ps, pt);
      // Sample at pixel centres.
      sampleBilinear(pixels, ix * k - 0.5, iy * k - 0.5, out, offset, fill);
    }
  }
  context.putImageData(result, 0, 0);
  return canvas;
}

/** Blend the four photo pixels around (x, y), weighted by distance; past the photo's edge, `fill`. */
function sampleBilinear(source: ImageData, x: number, y: number, out: Uint8ClampedArray, offset: number, fill: Rgba) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (!(x0 >= 0 && y0 >= 0 && x0 < source.width - 1 && y0 < source.height - 1)) {
    out.set(fill, offset);
    return;
  }
  const fx = x - x0;
  const fy = y - y0;
  const row = source.width * 4;
  const topLeft = (y0 * source.width + x0) * 4;
  const topRight = topLeft + 4;
  const bottomLeft = topLeft + row;
  const bottomRight = bottomLeft + 4;
  const d = source.data;
  for (let channel = 0; channel < 4; channel++) {
    const upper = d[topLeft + channel] * (1 - fx) + d[topRight + channel] * fx;
    const lower = d[bottomLeft + channel] * (1 - fx) + d[bottomRight + channel] * fx;
    out[offset + channel] = upper * (1 - fy) + lower * fy;
  }
}

/** '#rrggbb' as a colour, opaque or fully transparent. */
export function fillColour(hex: string, transparent: boolean): Rgba {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255, transparent ? 0 : 255];
}
