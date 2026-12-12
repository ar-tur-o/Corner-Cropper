// The map from the page to the photo: for any page point (s, t), where it is in the photo.
//
// Two steps. First the perspective: the homography H maps the unit square onto the four
// corners, which straightens a flat page exactly. Then, for a curved page, a Coons patch
// inside that: each edge's curve is taken back through H into page space (where a flat
// page's edges are the sides of the unit square), and the patch blends the four curves
// across the page. The page is mapped through the patch, then through H.
//
// Each curve is measured by its length, so equal steps across the output are equal
// distances along the curved edge: text spacing stays even across the curl. Lengths are
// measured in the page's true proportions (page space stretched to its width / height),
// or a bulge across a long edge would count for more than the same bulge across a short one. With straight
// edges the patch is exactly the identity, so the result is the plain perspective crop.
//
// Outside the page (the margins) the curves carry on along their end tangents, so the
// photo around the page is mapped smoothly too.

import { bezierAt, edgeBezier } from './curves';
import { applyHomography, invert3, pageToImageTransform, type Matrix3 } from './geometry';
import type { CropShape, EdgeKey, XY } from './types';

/** Points per curve: enough that the straight pieces between them are far below a pixel. */
const CURVE_SAMPLES = 256;

/** A curve in page space, as points at equal steps of its length, from 0 to 1. */
export class Curve {
  /** x and y of CURVE_SAMPLES + 1 points, evenly spaced along the curve. */
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  /**
   * `points` along the curve, in page space; `sx` and `sy` scale page space to true
   * proportions for measuring length.
   */
  constructor(points: readonly XY[], sx = 1, sy = 1) {
    const cumulative = [0];
    for (let i = 1; i < points.length; i++) {
      cumulative.push(cumulative[i - 1] + Math.hypot((points[i].x - points[i - 1].x) * sx, (points[i].y - points[i - 1].y) * sy));
    }
    const length = cumulative[cumulative.length - 1];
    this.xs = new Float64Array(CURVE_SAMPLES + 1);
    this.ys = new Float64Array(CURVE_SAMPLES + 1);
    let j = 0;
    for (let i = 0; i <= CURVE_SAMPLES; i++) {
      const target = (i / CURVE_SAMPLES) * length;
      while (j < points.length - 2 && cumulative[j + 1] < target) j++;
      const span = cumulative[j + 1] - cumulative[j] || 1;
      const f = Math.min(1, Math.max(0, (target - cumulative[j]) / span));
      this.xs[i] = points[j].x + (points[j + 1].x - points[j].x) * f;
      this.ys[i] = points[j].y + (points[j + 1].y - points[j].y) * f;
    }
  }

  /** The length with x and y scaled, e.g. by the page's true width and height. */
  scaledLength(sx: number, sy: number): number {
    let sum = 0;
    for (let i = 1; i <= CURVE_SAMPLES; i++) sum += Math.hypot((this.xs[i] - this.xs[i - 1]) * sx, (this.ys[i] - this.ys[i - 1]) * sy);
    return sum;
  }

  /** The point a fraction `f` of the way along; beyond the ends, along the end tangents. */
  at(f: number, out: { x: number; y: number }) {
    const n = CURVE_SAMPLES;
    let i: number;
    let k: number;
    if (f <= 0) { i = 0; k = f * n; } else if (f >= 1) { i = n - 1; k = f * n - i; } else {
      const position = f * n;
      i = Math.min(n - 1, Math.floor(position));
      k = position - i;
    }
    out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * k;
    out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * k;
  }
}

export interface Warp {
  /** The perspective: page space to image pixels. */
  readonly H: Matrix3;
  readonly curves: Readonly<Record<EdgeKey, Curve>>;
  /** Whether any edge is curved: if not, the patch is the identity and can be skipped. */
  readonly curved: boolean;
  /** Where a page point is in the photo, in image pixels. */
  toImage(s: number, t: number): XY;
}

/** The edge's curve in page space, sampled finely. */
function pageCurve(shape: CropShape, edge: EdgeKey, Hinv: Matrix3, ratio: number): Curve {
  const bezier = edgeBezier(shape, edge);
  const points: XY[] = [];
  for (let i = 0; i <= CURVE_SAMPLES; i++) {
    const p = bezierAt(bezier, i / CURVE_SAMPLES);
    const [x, y] = applyHomography(Hinv, p.x, p.y);
    points.push({ x, y });
  }
  return new Curve(points, ratio, 1);
}

/**
 * The map for a crop. `ratio` is the true width / height of the rectangle between its
 * corners (see aspect.ts), for measuring the curves' lengths.
 */
export function createWarp(shape: CropShape, ratio: number): Warp {
  const H = pageToImageTransform(shape.corners);
  const Hinv = invert3(H);
  const curves = {
    top: pageCurve(shape, 'top', Hinv, ratio),
    bottom: pageCurve(shape, 'bottom', Hinv, ratio),
    left: pageCurve(shape, 'left', Hinv, ratio),
    right: pageCurve(shape, 'right', Hinv, ratio),
  };
  const curved = shape.curved;
  const a = { x: 0, y: 0 };
  const b = { x: 0, y: 0 };
  const c = { x: 0, y: 0 };
  const d = { x: 0, y: 0 };
  return {
    H, curves, curved,
    toImage(s, t) {
      if (!curved) {
        const [x, y] = applyHomography(H, s, t);
        return { x, y };
      }
      curves.top.at(s, a);
      curves.bottom.at(s, b);
      curves.left.at(t, c);
      curves.right.at(t, d);
      const [x, y] = coons(s, t, a, b, c, d);
      const [ix, iy] = applyHomography(H, x, y);
      return { x: ix, y: iy };
    },
  };
}

/**
 * The bilinearly blended Coons patch at (s, t), from the four boundary points there:
 * top(s), bottom(s), left(t), right(t). The corners of page space are the unit square's.
 */
export function coons(s: number, t: number, top: XY, bottom: XY, left: XY, right: XY): [number, number] {
  const u = 1 - s;
  const v = 1 - t;
  // Corners (0,0), (1,0), (0,1), (1,1): the bilinear term is just (s, t).
  return [
    v * top.x + t * bottom.x + u * left.x + s * right.x - s,
    v * top.y + t * bottom.y + u * left.y + s * right.y - t,
  ];
}
