// Perspective geometry: the projective map between the page and the photo.
//
// Coordinate systems:
//
//   image   Pixels of the photo (x right, y down).
//   page    The page, normalised: s = 0 on its left edge and 1 on its right, t = 0 at its
//           top and 1 at its bottom. Values outside 0..1 are the margins around it.
//   output  Pixels of the exported image: the page plus its margins.
//
// The corners the user marks are any quadrilateral (a photo is rarely square-on). A
// homography, a 3x3 projective matrix, maps the unit square of page space onto it exactly.

import { solveLinear } from './linear';
import type { Corners, XY } from './types';

export type Matrix3 = [[number, number, number], [number, number, number], [number, number, number]];
type Pair = readonly [number, number];

/**
 * Solve for the homography H that maps four `from` points onto four `to` points.
 * Each pair (x, y) -> (X, Y) gives two linear equations in the unknowns h0..h7 (h8 = 1):
 *   X = (h0 x + h1 y + h2) / (h6 x + h7 y + 1)
 *   Y = (h3 x + h4 y + h5) / (h6 x + h7 y + 1)
 * Throws if the points are degenerate (e.g. three of them on one line).
 */
export function solveHomography(from: readonly Pair[], to: readonly Pair[]): Matrix3 {
  const A: number[][] = [];
  const b: number[] = [];
  from.forEach(([x, y], i) => {
    const [X, Y] = to[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(Y);
  });
  const h = solveLinear(A, b);
  if (!h || h.some((value) => !Number.isFinite(value))) throw new Error('Degenerate frame');
  return [
    [h[0], h[1], h[2]],
    [h[3], h[4], h[5]],
    [h[6], h[7], 1],
  ];
}

/** Apply a homography to one point, including the perspective divide. */
export function applyHomography(H: Matrix3, x: number, y: number): [number, number] {
  const w = H[2][0] * x + H[2][1] * y + H[2][2];
  return [
    (H[0][0] * x + H[0][1] * y + H[0][2]) / w,
    (H[1][0] * x + H[1][1] * y + H[1][2]) / w,
  ];
}

/** The inverse of a 3x3 matrix (a homography's inverse is a homography). */
export function invert3([[a, b, c], [d, e, f], [g, h, i]]: Matrix3): Matrix3 {
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) throw new Error('Singular matrix');
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

/** The homography from page space (unit square, t down) to image pixels. */
export function pageToImageTransform(corners: Corners): Matrix3 {
  const page: Pair[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const image: Pair[] = [corners.tl, corners.tr, corners.br, corners.bl].map((p) => [p.x, p.y] as const);
  return solveHomography(page, image);
}

/**
 * Check that the four corners make a usable crop: a convex quadrilateral of some size,
 * with the corners in the right order. Returns a message, or null if it is fine.
 */
export function cornersProblem(corners: Corners): string | null {
  const ring = [corners.tl, corners.tr, corners.br, corners.bl];
  const turns = ring.map((p, i) => {
    const q = ring[(i + 1) % 4];
    const r = ring[(i + 2) % 4];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
  });
  // In image coordinates (y down) a clockwise tl -> tr -> br -> bl ring turns positive.
  if (turns.some((turn) => turn <= 0)) {
    return 'The crop is twisted or folded. Each handle should sit on its own corner of the page.';
  }
  const area = turns.reduce((sum, turn) => sum + turn, 0) / 4;
  if (area < 400) return 'The crop is too small. Drag the handles to the corners of the page.';
  return null;
}

export const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
