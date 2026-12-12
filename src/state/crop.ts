// The edits the canvas and the sidebar make to the crop.

import { imageToBendPoint, edgeEnds, straightBends } from '../domain/curves';
import { clamp } from '../domain/geometry';
import type { CornerKey, EdgeKey, HandleId, XY } from '../domain/types';
import { commit } from './history';
import { session } from './session';

/** Keep a point on the photo. */
function onPhoto({ x, y }: XY): XY {
  const width = session.image?.width ?? Infinity;
  const height = session.image?.height ?? Infinity;
  return { x: clamp(x, 0, width), y: clamp(y, 0, height) };
}

export function moveCorner(key: CornerKey, at: XY) {
  if (session.corners) session.corners[key] = onPhoto(at);
}

/** Move one of an edge's bend points to `at` (image pixels). */
export function moveBend(edge: EdgeKey, index: 0 | 1, at: XY) {
  if (!session.corners) return;
  session.bends[edge][index] = imageToBendPoint(edgeEnds({ corners: session.corners }, edge), onPhoto(at));
}

/** Move whichever handle `handle` is. */
export function moveHandle(handle: HandleId, at: XY) {
  if (handle.kind === 'corner') moveCorner(handle.key, at);
  else moveBend(handle.edge, handle.index, at);
}

/** Turn curved edges on or off. Their bends are kept, so turning them back on restores them. */
export function setCurved(curved: boolean) {
  session.curved = curved;
  commit('crop');
}

/** Make every edge straight again (as one undo step). */
export function straightenEdges() {
  session.bends = straightBends();
  commit('crop');
}
