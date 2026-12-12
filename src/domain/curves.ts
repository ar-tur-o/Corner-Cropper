// The crop's edges as curves: each a cubic Bézier through its two corners and two bend
// points, a third and two thirds of the way along it. The points lie on the curve, so they
// can be dragged straight onto the page's edge in the photo; the Bézier's control points
// are worked out from them.

import { EDGE_ENDS, type Bend, type Bends, type CropShape, type EdgeKey, type EdgePoint, type XY } from './types';

/** Bend points on the chord: the edge is straight. */
export const straightBend = (): Bend => [{ along: 1 / 3, across: 0 }, { along: 2 / 3, across: 0 }];
export const straightBends = (): Bends => ({ top: straightBend(), right: straightBend(), bottom: straightBend(), left: straightBend() });

export const isStraight = (bend: Bend) => bend.every((point) => Math.abs(point.across) < 1e-9);

/** An edge's corners, in the direction it runs (see EDGE_ENDS). */
export function edgeEnds(shape: Pick<CropShape, 'corners'>, edge: EdgeKey): [XY, XY] {
  const [from, to] = EDGE_ENDS[edge];
  return [shape.corners[from], shape.corners[to]];
}

/** A bend point in image pixels. */
export function bendPointToImage([a, b]: [XY, XY], { along, across }: EdgePoint): XY {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // (−dy, dx) is the chord turned a quarter to the right in image coordinates (y down).
  return { x: a.x + along * dx - across * dy, y: a.y + along * dy + across * dx };
}

/** An image point as a bend point of the edge from a to b. */
export function imageToBendPoint([a, b]: [XY, XY], p: XY): EdgePoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy || 1;
  const px = p.x - a.x;
  const py = p.y - a.y;
  return { along: (px * dx + py * dy) / length2, across: (py * dx - px * dy) / length2 };
}

/** The edge's two bend points in image pixels. */
export function bendPoints(shape: CropShape, edge: EdgeKey): [XY, XY] {
  const ends = edgeEnds(shape, edge);
  const [first, second] = shape.bends[edge];
  return [bendPointToImage(ends, first), bendPointToImage(ends, second)];
}

/**
 * The control points of the cubic Bézier that passes through p0, q1, q2 and p3 at
 * t = 0, 1/3, 2/3 and 1. From B(1/3) = q1 and B(2/3) = q2:
 *   c1 = (−5 p0 + 18 q1 − 9 q2 + 2 p3) / 6
 *   c2 = (2 p0 − 9 q1 + 18 q2 − 5 p3) / 6
 */
export function bezierThrough(p0: XY, q1: XY, q2: XY, p3: XY): [XY, XY, XY, XY] {
  const mix = (k0: number, k1: number, k2: number, k3: number): XY => ({
    x: (k0 * p0.x + k1 * q1.x + k2 * q2.x + k3 * p3.x) / 6,
    y: (k0 * p0.y + k1 * q1.y + k2 * q2.y + k3 * p3.y) / 6,
  });
  return [p0, mix(-5, 18, -9, 2), mix(2, -9, 18, -5), p3];
}

/** A point on a cubic Bézier. */
export function bezierAt([p0, c1, c2, p3]: readonly XY[], t: number): XY {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * c1.x + c * c2.x + d * p3.x, y: a * p0.y + b * c1.y + c * c2.y + d * p3.y };
}

/** The edge's Bézier control points in image pixels: a straight edge when the shape isn't curved. */
export function edgeBezier(shape: CropShape, edge: EdgeKey): [XY, XY, XY, XY] {
  const [a, b] = edgeEnds(shape, edge);
  if (!shape.curved) return bezierThrough(a, lerp(a, b, 1 / 3), lerp(a, b, 2 / 3), b);
  const [q1, q2] = bendPoints(shape, edge);
  return bezierThrough(a, q1, q2, b);
}

const lerp = (a: XY, b: XY, t: number): XY => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
