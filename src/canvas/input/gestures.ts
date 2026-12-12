// Gestures: what a press on the canvas turns into, and what moving the pointer then does.
//
// A gesture is one of a fixed set of kinds, each carrying exactly what it needs. Only one
// can be under way; when none is, the canvas is idle.

import type { HandleId, XY } from '../../domain/types';

export type CanvasGesture =
  /** Space+drag, the middle button, or a drag on empty space: moves the view. */
  | { type: 'pan'; startClient: XY; startCamera: XY }
  /** A corner or bend point follows the pointer. */
  | { type: 'handle'; handle: HandleId };

/** Whether a gesture changes the session (so is one undo step), as opposed to the view. */
export const editsSession = (gesture: { type: CanvasGesture['type'] }) => gesture.type === 'handle';
