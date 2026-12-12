// The page's true shape: its aspect ratio (width / height), worked out from the photo.
//
// Four corners of a rectangle seen in perspective say how it is tilted, and with that its
// true proportions, if the camera is known. The camera's focal length can itself be
// worked out from the corners (Zhang and He, "Whiteboard scanning and image enhancement",
// 2007), assuming square pixels and the lens centred on the photo, as for phones and
// scanners. When the page is nearly square-on the focal length can't be told, but then it
// barely matters, so a typical phone lens is assumed.
//
// For a curved page the corners give the rectangle between them (the chord); the curved
// edges are longer than their chords, and the page is that much wider or taller.

import type { Corners, XY } from './types';
import type { Warp } from './warp';

/** Focal length of a typical phone camera, as a share of the photo's longer side (about 26 mm, full-frame equivalent). */
export const TYPICAL_FOCAL = 0.75;
/** Focal lengths outside this range (shares of the longer side) are taken as unreliable: from a fisheye to a long zoom. */
const PLAUSIBLE_FOCAL: readonly [number, number] = [0.3, 6];

export interface AspectEstimate {
  /** Width / height of the page. */
  ratio: number;
  /** The focal length used, in pixels. */
  focal: number;
  /** Whether the focal length was measured from the corners, or a typical one assumed. */
  focalSource: 'measured' | 'assumed';
}

type Vec3 = [number, number, number];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The flat rectangle's width / height from its four corners on a photo of the given size. */
export function estimateAspect(corners: Corners, image: { width: number; height: number }): AspectEstimate {
  const cx = image.width / 2;
  const cy = image.height / 2;
  const h = ({ x, y }: XY): Vec3 => [x - cx, y - cy, 1];
  const m1 = h(corners.tl);
  const m2 = h(corners.tr);
  const m3 = h(corners.bl);
  const m4 = h(corners.br);
  const m14 = cross(m1, m4);
  const k2 = dot(m14, m3) / dot(cross(m2, m4), m3);
  const k3 = dot(m14, m2) / dot(cross(m3, m4), m2);
  // The directions of the top and left edges, up to scale, in camera coordinates.
  const n2: Vec3 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 * m2[2] - m1[2]];
  const n3: Vec3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 * m3[2] - m1[2]];

  const longer = Math.max(image.width, image.height);
  const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  const measured = Math.sqrt(f2);
  const plausible = Number.isFinite(measured) && measured >= PLAUSIBLE_FOCAL[0] * longer && measured <= PLAUSIBLE_FOCAL[1] * longer;
  const focal = plausible ? measured : TYPICAL_FOCAL * longer;

  const span = (n: Vec3) => (n[0] ** 2 + n[1] ** 2) / focal ** 2 + n[2] ** 2;
  const ratio = Math.sqrt(span(n2) / span(n3));
  return { ratio, focal, focalSource: plausible ? 'measured' : 'assumed' };
}

/**
 * How much longer the curved edges are than the flat rectangle between the corners: the
 * page's width and height as multiples of the chord rectangle's. `ratio` is that
 * rectangle's width / height, so lengths are measured in its true proportions.
 */
export function curlStretch(warp: Warp, ratio: number): { width: number; height: number } {
  if (!warp.curved) return { width: 1, height: 1 };
  const { top, bottom, left, right } = warp.curves;
  // Page space is the unit square; in true proportions it is ratio wide and 1 tall.
  const width = (top.scaledLength(ratio, 1) + bottom.scaledLength(ratio, 1)) / 2 / ratio;
  const height = (left.scaledLength(ratio, 1) + right.scaledLength(ratio, 1)) / 2;
  return { width, height };
}
