// The exported image: its proportions, size and margins, from the export options.

import { bezierAt, edgeBezier } from './curves';
import type { CropShape, EdgeKey, OutputLayout } from './types';

export type AspectChoice = 'auto' | 'iso' | 'letter' | 'square' | '4:3' | '3:2' | '16:9' | 'custom';

/** Fixed proportions, longer side / shorter side. They follow the page's orientation. */
export const ASPECT_PRESETS: readonly { id: AspectChoice; label: string; long?: number }[] = [
  { id: 'auto', label: 'Auto (from the photo)' },
  { id: 'iso', label: 'A4, A5… (1 : √2)', long: Math.SQRT2 },
  { id: 'letter', label: 'US Letter (8.5 : 11)', long: 11 / 8.5 },
  { id: 'square', label: 'Square (1 : 1)', long: 1 },
  { id: '4:3', label: '4 : 3', long: 4 / 3 },
  { id: '3:2', label: '3 : 2', long: 3 / 2 },
  { id: '16:9', label: '16 : 9', long: 16 / 9 },
  { id: 'custom', label: 'Custom' },
];

export const isAspectChoice = (value: unknown): value is AspectChoice => ASPECT_PRESETS.some((preset) => preset.id === value);

export interface AspectOptions { aspect: AspectChoice; customWidth: number; customHeight: number }

/**
 * The page's width / height for the chosen option. `estimated` is the page's own, from the
 * photo; a preset takes its orientation from it (a page that looks wider is landscape).
 */
export function chosenRatio({ aspect, customWidth, customHeight }: AspectOptions, estimated: number): number {
  if (aspect === 'custom') return customWidth > 0 && customHeight > 0 ? customWidth / customHeight : estimated;
  const long = ASPECT_PRESETS.find((preset) => preset.id === aspect)?.long;
  if (!long) return estimated;
  return estimated >= 1 ? long : 1 / long;
}

/** The longest side the output may have: browsers refuse bigger canvases. */
export const MAX_OUTPUT_SIDE = 8192;

/** The page's longer side in photo pixels: the cropped page at the photo's own resolution. */
export function nativeLongSide(shape: CropShape): number {
  const length = (edge: EdgeKey) => {
    const bezier = edgeBezier(shape, edge);
    let sum = 0;
    let last = bezier[0];
    for (let i = 1; i <= 64; i++) {
      const p = bezierAt(bezier, i / 64);
      sum += Math.hypot(p.x - last.x, p.y - last.y);
      last = p;
    }
    return sum;
  };
  return Math.max((length('top') + length('bottom')) / 2, (length('left') + length('right')) / 2);
}

export interface SizeOptions {
  /** The page's width / height. */
  ratio: number;
  /** Its longer side in output pixels, before margins. */
  longSide: number;
  /** Margins as a % of the page's shorter side, so equal percentages are equal widths. Negative trims the page. */
  marginX: number;
  marginY: number;
  /** The output's longest side is kept within this. */
  maxSide?: number;
}

export function outputLayout({ ratio, longSide, marginX, marginY, maxSide = MAX_OUTPUT_SIDE }: SizeOptions): OutputLayout {
  let w = ratio >= 1 ? longSide : longSide * ratio;
  let h = ratio >= 1 ? longSide / ratio : longSide;
  const shorter = Math.min(w, h);
  let mx = (marginX / 100) * shorter;
  let my = (marginY / 100) * shorter;
  const shrink = Math.min(1, maxSide / Math.max(w + 2 * mx, h + 2 * my));
  [w, h, mx, my] = [w * shrink, h * shrink, mx * shrink, my * shrink];
  const width = Math.max(1, Math.round(w + 2 * mx));
  const height = Math.max(1, Math.round(h + 2 * my));
  return { width, height, page: { x: (width - w) / 2, y: (height - h) / 2, w, h } };
}

/** The lowest margin (%) that leaves some of the page: a page trimmed to nothing can't be exported. */
export const MIN_MARGIN = -40;
export const MAX_MARGIN = 100;
