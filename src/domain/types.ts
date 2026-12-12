// The shapes of the data the app works on. See docs/ARCHITECTURE.md for the coordinate systems.

/** A point in pixels: of the photo (image) or of the output (output). */
export interface XY { x: number; y: number }

export type CornerKey = 'tl' | 'tr' | 'br' | 'bl';
export const CORNER_KEYS: readonly CornerKey[] = ['tl', 'tr', 'br', 'bl'];
/** The page's corners on the photo, in image pixels. */
export type Corners = Record<CornerKey, XY>;

export type EdgeKey = 'top' | 'right' | 'bottom' | 'left';
export const EDGE_KEYS: readonly EdgeKey[] = ['top', 'right', 'bottom', 'left'];

/**
 * Each edge runs from one corner to another, in the direction its page coordinate grows:
 * top and bottom left to right (s), left and right top to bottom (t).
 */
export const EDGE_ENDS: Readonly<Record<EdgeKey, readonly [CornerKey, CornerKey]>> = {
  top: ['tl', 'tr'], bottom: ['bl', 'br'], left: ['tl', 'bl'], right: ['tr', 'br'],
};

/**
 * A point on a curved edge, relative to the straight line between its corners (its chord):
 * `along` is 0 at the first corner and 1 at the second; `across` is the distance off the
 * chord, as a fraction of its length, positive to the right when walking from the first corner.
 * Relative, so the curve keeps its shape when a corner moves.
 */
export interface EdgePoint { along: number; across: number }
/** The two points an edge's curve passes through, a third and two thirds of the way along it. */
export type Bend = [EdgePoint, EdgePoint];
export type Bends = Record<EdgeKey, Bend>;

/** What is cut out of the photo: four corners, and when `curved`, edges bent through their bend points. */
export interface CropShape {
  corners: Corners;
  curved: boolean;
  bends: Bends;
}

/** A crop handle: a corner, or one of an edge's two bend points. */
export type HandleId = { kind: 'corner'; key: CornerKey } | { kind: 'bend'; edge: EdgeKey; index: 0 | 1 };

/** The output image: its size, and where the cropped page sits in it (inside the margins), in output pixels. */
export interface OutputLayout {
  width: number;
  height: number;
  page: { x: number; y: number; w: number; h: number };
}
