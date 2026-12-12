import { describe, expect, it } from 'vitest';
import { curlStretch, estimateAspect } from '../../src/domain/aspect';
import { bezierAt, bezierThrough, bendPointToImage, imageToBendPoint, straightBends } from '../../src/domain/curves';
import { applyHomography, cornersProblem, invert3, pageToImageTransform, solveHomography } from '../../src/domain/geometry';
import { solveLinear } from '../../src/domain/linear';
import { chosenRatio, nativeLongSide, outputLayout } from '../../src/domain/output';
import type { Corners, CropShape, XY } from '../../src/domain/types';
import { createWarp } from '../../src/domain/warp';

const rectangle: Corners = { tl: { x: 0, y: 0 }, tr: { x: 100, y: 0 }, br: { x: 100, y: 80 }, bl: { x: 0, y: 80 } };
const skewed: Corners = { tl: { x: 120, y: 90 }, tr: { x: 900, y: 140 }, br: { x: 860, y: 700 }, bl: { x: 80, y: 620 } };
const shape = (corners: Corners, curved = false): CropShape => ({ corners, curved, bends: straightBends() });

describe('solveLinear', () => {
  it('solves a system that needs pivoting', () => {
    const x = solveLinear([[0, 2, 1], [1, 1, 1], [2, 1, 0]], [7, 6, 4]);
    expect(x![0]).toBeCloseTo(1);
    expect(x![1]).toBeCloseTo(2);
    expect(x![2]).toBeCloseTo(3);
  });

  it('returns null for a singular system', () => {
    expect(solveLinear([[1, 2], [2, 4]], [3, 6])).toBeNull();
  });
});

describe('homography', () => {
  it('maps the unit square onto the corners exactly, and back', () => {
    const H = pageToImageTransform(skewed);
    const Hinv = invert3(H);
    ([[0, 0, 'tl'], [1, 0, 'tr'], [1, 1, 'br'], [0, 1, 'bl']] as const).forEach(([s, t, key]) => {
      const [x, y] = applyHomography(H, s, t);
      expect(x).toBeCloseTo(skewed[key].x, 6);
      expect(y).toBeCloseTo(skewed[key].y, 6);
      const [bs, bt] = applyHomography(Hinv, x, y);
      expect(bs).toBeCloseTo(s, 9);
      expect(bt).toBeCloseTo(t, 9);
    });
  });

  it('refuses a degenerate quadrilateral', () => {
    expect(() => solveHomography([[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 0], [0, 0], [0, 0], [0, 0]])).toThrow();
  });
});

describe('cornersProblem', () => {
  it('accepts a plain rectangle', () => {
    expect(cornersProblem(rectangle)).toBeNull();
  });

  it('reports twisted corners', () => {
    expect(cornersProblem({ ...rectangle, tl: rectangle.tr, tr: rectangle.tl })).toMatch(/twisted/);
  });

  it('reports a crop too small to use', () => {
    expect(cornersProblem({ tl: { x: 0, y: 0 }, tr: { x: 5, y: 0 }, br: { x: 5, y: 5 }, bl: { x: 0, y: 5 } })).toMatch(/too small/);
  });
});

describe('edge curves', () => {
  it('pass through both corners and both bend points', () => {
    const p0 = { x: 0, y: 0 };
    const q1 = { x: 30, y: 12 };
    const q2 = { x: 70, y: -8 };
    const p3 = { x: 100, y: 5 };
    const bezier = bezierThrough(p0, q1, q2, p3);
    const near = (a: XY, b: XY) => { expect(a.x).toBeCloseTo(b.x, 9); expect(a.y).toBeCloseTo(b.y, 9); };
    near(bezierAt(bezier, 0), p0);
    near(bezierAt(bezier, 1 / 3), q1);
    near(bezierAt(bezier, 2 / 3), q2);
    near(bezierAt(bezier, 1), p3);
  });

  it('keep bend points relative to the edge: positive across is to the right, walking from the first corner', () => {
    const ends: [XY, XY] = [{ x: 10, y: 10 }, { x: 110, y: 10 }];
    expect(bendPointToImage(ends, { along: 0.5, across: 0.1 })).toEqual({ x: 60, y: 20 }); // right of eastward is down
    const back = imageToBendPoint(ends, { x: 35, y: 4 });
    expect(back.along).toBeCloseTo(0.25);
    expect(back.across).toBeCloseTo(-0.06);
  });
});

describe('warp', () => {
  it('is the plain perspective crop when no edge is bent, curved or not', () => {
    const flat = createWarp(shape(skewed), 1.3);
    const curvedButStraight = createWarp(shape(skewed, true), 1.3);
    for (const [s, t] of [[0, 0], [0.3, 0.7], [1, 1], [0.5, 0.5], [-0.1, 1.2]]) {
      const a = flat.toImage(s, t);
      const b = curvedButStraight.toImage(s, t);
      expect(b.x).toBeCloseTo(a.x, 3);
      expect(b.y).toBeCloseTo(a.y, 3);
    }
  });

  it('follows a bent edge: the top of the page runs along its curve', () => {
    const bent = shape(rectangle, true);
    bent.bends.top = [{ along: 1 / 3, across: -0.1 }, { along: 2 / 3, across: -0.1 }]; // bowed upwards
    const warp = createWarp(bent, 100 / 80);
    // The corners stay put.
    expect(warp.toImage(0, 0).x).toBeCloseTo(0, 6);
    expect(warp.toImage(1, 1).y).toBeCloseTo(80, 6);
    // The middle of the top edge is lifted off the chord; the bottom edge is untouched.
    expect(warp.toImage(0.5, 0).y).toBeLessThan(-5);
    expect(warp.toImage(0.5, 1).y).toBeCloseTo(80, 6);
    // Halfway down, halfway between.
    const middle = warp.toImage(0.5, 0.5).y;
    expect(middle).toBeLessThan(40);
    expect(middle).toBeGreaterThan(30);
  });

  it('spaces points evenly along a curved edge, by length', () => {
    const bent = shape(rectangle, true);
    bent.bends.top = [{ along: 1 / 3, across: -0.15 }, { along: 2 / 3, across: 0 }];
    const warp = createWarp(bent, 100 / 80);
    // The length along the curve between s = a and s = b, measured finely.
    const along = (a: number, b: number) => {
      let sum = 0;
      for (let i = 0; i < 100; i++) {
        const p = warp.toImage(a + ((b - a) * i) / 100, 0);
        const q = warp.toImage(a + ((b - a) * (i + 1)) / 100, 0);
        sum += Math.hypot(q.x - p.x, q.y - p.y);
      }
      return sum;
    };
    const steps = [0, 0.25, 0.5, 0.75].map((s) => along(s, s + 0.25));
    for (const step of steps) expect(step / steps[0]).toBeCloseTo(1, 2);
  });

  it('carries on smoothly past the page, into the margins', () => {
    const warp = createWarp(shape(skewed), 1.3);
    const inside = warp.toImage(0, 0.5);
    const outside = warp.toImage(-0.1, 0.5);
    expect(outside.x).toBeLessThan(inside.x);
  });
});

/** Project a w x h rectangle, tilted in 3D, through a pinhole camera of focal length f onto a photo. */
function photographRectangle(w: number, h: number, f: number, tilt: number, turn: number, photo = { width: 4000, height: 3000 }): Corners {
  const [ct, st, cu, su] = [Math.cos(tilt), Math.sin(tilt), Math.cos(turn), Math.sin(turn)];
  const project = (x: number, y: number) => {
    // Rotate about the x axis (tilt), then the y axis (turn), then push away from the camera.
    const y1 = y * ct;
    const z1 = y * st;
    const x2 = x * cu + z1 * su;
    const z2 = -x * su + z1 * cu + 2.5 * Math.max(w, h);
    return { x: photo.width / 2 + (f * x2) / z2, y: photo.height / 2 + (f * y1) / z2 };
  };
  return { tl: project(-w / 2, -h / 2), tr: project(w / 2, -h / 2), br: project(w / 2, h / 2), bl: project(-w / 2, h / 2) };
}

describe('aspect estimate', () => {
  it('recovers an A4 page and the focal length from a tilted photo', () => {
    const corners = photographRectangle(210, 297, 3000, 0.6, 0.35);
    const estimate = estimateAspect(corners, { width: 4000, height: 3000 });
    expect(estimate.focalSource).toBe('measured');
    expect(estimate.focal).toBeCloseTo(3000, -1);
    expect(estimate.ratio).toBeCloseTo(210 / 297, 3);
  });

  it('is right for a page seen almost square-on, with a typical lens assumed', () => {
    const corners = photographRectangle(300, 200, 3000, 0.0001, 0);
    const estimate = estimateAspect(corners, { width: 4000, height: 3000 });
    expect(estimate.focalSource).toBe('assumed');
    expect(estimate.ratio).toBeCloseTo(1.5, 3);
  });

  it('beats the plain edge lengths when the page is steeply tilted', () => {
    const corners = photographRectangle(210, 297, 3000, 0.9, 0);
    const naive = (Math.hypot(corners.tr.x - corners.tl.x, corners.tr.y - corners.tl.y) + Math.hypot(corners.br.x - corners.bl.x, corners.br.y - corners.bl.y))
      / (Math.hypot(corners.bl.x - corners.tl.x, corners.bl.y - corners.tl.y) + Math.hypot(corners.br.x - corners.tr.x, corners.br.y - corners.tr.y));
    const estimate = estimateAspect(corners, { width: 4000, height: 3000 });
    expect(Math.abs(estimate.ratio - 210 / 297)).toBeLessThan(0.002);
    expect(Math.abs(naive - 210 / 297)).toBeGreaterThan(0.1);
  });

  it('makes a page with curved edges longer than the rectangle between its corners', () => {
    const bent = shape(rectangle, true);
    bent.bends.top = [{ along: 1 / 3, across: -0.2 }, { along: 2 / 3, across: -0.2 }];
    bent.bends.bottom = [{ along: 1 / 3, across: 0.2 }, { along: 2 / 3, across: 0.2 }];
    const stretch = curlStretch(createWarp(bent, 100 / 80), 100 / 80);
    expect(stretch.width).toBeGreaterThan(1.05);
    expect(stretch.height).toBeCloseTo(1, 6);
    expect(curlStretch(createWarp(shape(rectangle), 1.25), 1.25)).toEqual({ width: 1, height: 1 });
  });
});

describe('output layout', () => {
  it('takes a preset in the page\'s orientation, and a custom ratio as given', () => {
    expect(chosenRatio({ aspect: 'iso', customWidth: 1, customHeight: 1 }, 0.7)).toBeCloseTo(1 / Math.SQRT2);
    expect(chosenRatio({ aspect: 'iso', customWidth: 1, customHeight: 1 }, 1.3)).toBeCloseTo(Math.SQRT2);
    expect(chosenRatio({ aspect: 'custom', customWidth: 5, customHeight: 2 }, 0.5)).toBe(2.5);
    expect(chosenRatio({ aspect: 'auto', customWidth: 5, customHeight: 2 }, 0.62)).toBe(0.62);
  });

  it('adds equal margins for equal percentages, measured on the shorter side', () => {
    const layout = outputLayout({ ratio: 0.5, longSide: 1000, marginX: 10, marginY: 10 });
    expect(layout.page).toEqual({ x: 50, y: 50, w: 500, h: 1000 });
    expect([layout.width, layout.height]).toEqual([600, 1100]);
  });

  it('trims the page with negative margins, and stays within the largest size', () => {
    const trimmed = outputLayout({ ratio: 1, longSide: 1000, marginX: -10, marginY: 0 });
    expect([trimmed.width, trimmed.height]).toEqual([800, 1000]);
    const huge = outputLayout({ ratio: 2, longSide: 20000, marginX: 0, marginY: 0, maxSide: 8000 });
    expect([huge.width, huge.height]).toEqual([8000, 4000]);
  });

  it('measures the page at the photo\'s resolution', () => {
    expect(nativeLongSide(shape(rectangle))).toBeCloseTo(100, 6);
  });
});
