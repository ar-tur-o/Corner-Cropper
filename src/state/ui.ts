// Short-lived state: what the canvas is doing, messages. Never saved.
//
// The state is private to this module. Everyone else gets a read-only view (`ui`) and changes
// it through the actions below, so each change has a name and one place to look for it.

import { reactive, readonly } from 'vue';
import type { HandleId } from '../domain/types';

/**
 * What the pointer or keyboard is doing on the canvas. Undo steps are recorded only when
 * it is idle, so a whole drag or run of nudges is one step.
 *   drag   a handle follows the mouse button
 *   nudge  arrow keys are moving a handle; it ends after a short pause
 */
export type Gesture = 'idle' | 'drag' | 'nudge';

interface UiState {
  /** The handle last pressed; arrow keys nudge it. */
  activeHandle: HandleId | null;
  gesture: Gesture;
  /** The magnifier is showing (the controls card steps aside for it). */
  magnifying: boolean;
  /** Canvas zoom: screen pixels per image pixel. */
  zoom: number;
  storageAvailable: boolean;
  /** True once saved work has been loaded (or there was none). */
  restored: boolean;
  toast: string;
  /** What the app is busy with, shown on the canvas ('' when idle). */
  busy: string;
}

const state = reactive<UiState>({
  activeHandle: null,
  gesture: 'idle',
  magnifying: false,
  zoom: 1,
  storageAvailable: true,
  restored: false,
  toast: '',
  busy: '',
});

export const ui = readonly(state);

export function setActiveHandle(handle: HandleId | null) { state.activeHandle = handle; }
export function setGesture(gesture: Gesture) { state.gesture = gesture; }
export function setMagnifying(on: boolean) { state.magnifying = on; }
export function setZoom(zoom: number) { state.zoom = zoom; }
export function setStorageAvailable(available: boolean) { state.storageAvailable = available; }
export function markRestored() { state.restored = true; }
export function setBusy(message: string) { state.busy = message; }

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** A short message at the bottom of the window, gone after a few seconds. */
export function toast(message: string) {
  state.toast = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = ''; }, 3500);
}

/** What doesn't carry over to a new photo. */
export function forgetImage() {
  state.activeHandle = null;
}
