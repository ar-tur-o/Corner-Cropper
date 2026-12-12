// What the canvas reads and what it may change. The app hands these in (see ui/workspace.ts);
// the canvas imports no app state of its own, so this file is the whole of its contract.

import type { DeepReadonly } from 'vue';
import type { Step } from '../config/steps';
import type { HandleId, OutputLayout, XY } from '../domain/types';
import type { Warp } from '../domain/warp';
import type { Session } from '../state/session';
import type { Settings } from '../state/settings';
import type { Gesture } from '../state/ui';

/** Read-only views of the state the canvas draws. Reading them inside a draw tracks them. */
export interface CanvasReads {
  session: DeepReadonly<Session>;
  settings: DeepReadonly<Settings>;
  ui: {
    readonly activeHandle: DeepReadonly<HandleId> | null;
    readonly gesture: Gesture;
  };
  step(): Step;
  /** The map from the page to the photo, for the grid across the page; null while the crop is unusable. */
  warp(): Warp | null;
  /** How much of the canvas the floating sidebar hides, in CSS pixels. */
  covered(): Covered;
}

/** The part of the canvas a floating card hides: its right edge (wide windows) or its bottom (a sheet, narrow ones). */
export interface Covered { right: number; bottom: number }

/** Everything the canvas may change. */
export interface CanvasEdits {
  moveHandle(handle: HandleId, at: XY): void;
  setActiveHandle(handle: HandleId | null): void;
  setGesture(gesture: Gesture): void;
  setMagnifying(on: boolean): void;
  setZoom(zoom: number): void;
}

/** What the canvas shows: nothing, the photo (layout null) or the output preview with its layout. */
export interface Background {
  image: HTMLImageElement | HTMLCanvasElement;
  layout: OutputLayout | null;
}
