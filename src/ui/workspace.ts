// The canvas, wired to the app's state: what it reads, what it may change, and what it shows
// in each step. Components use the few commands exported here, never the canvas itself.

import { computed, readonly, shallowRef, watch } from 'vue';
import { createCropCanvas, type CanvasElements, type CropCanvas } from '../canvas/crop-canvas';
import type { Background, CanvasEdits, CanvasReads } from '../canvas/context';
import { bendPoints } from '../domain/curves';
import type { EdgeKey, XY } from '../domain/types';
import { moveHandle } from '../state/crop';
import { currentStep } from '../state/derived';
import { cropShape, photo, warp } from '../state/photo';
import { session } from '../state/session';
import { settings } from '../state/settings';
import { setActiveHandle, setGesture, setMagnifying, setZoom, ui } from '../state/ui';
import { covered } from './composables/layout';
import { outputPreview } from './composables/preview';

const canvas = shallowRef<CropCanvas | null>(null);

const reads: CanvasReads = {
  session: readonly(session),
  settings: readonly(settings),
  ui,
  step: () => currentStep.value,
  warp: () => warp.value,
  covered: () => covered.value,
};

const edits: CanvasEdits = { moveHandle, setActiveHandle, setGesture, setMagnifying, setZoom };

/** What the canvas shows in the current step. */
const background = computed<Background | null>(() => {
  const step = currentStep.value;
  const image = photo.value;
  if (step.canvas === 'none' || !image) return null;
  if (step.canvas === 'photo') return { image, layout: null };
  const preview = outputPreview.value;
  return preview && { image: preview.canvas, layout: preview.layout };
});

/** Create the canvas in its elements, and show whatever the step calls for from now on. */
export function mountCanvas(elements: CanvasElements) {
  const created = createCropCanvas(elements, reads, edits);
  canvas.value = created;
  // A new step or a new photo is fitted to the view; a redrawn preview keeps the view, unless its size changed.
  const stop = watch(background, (view, before) => {
    const sameSize = !!view && !!before && view.image.width === before.image.width && view.image.height === before.image.height;
    created.show(view, !(sameSize && view.layout && before.layout));
  }, { immediate: true });
  return () => {
    stop();
    created.destroy();
    canvas.value = null;
  };
}

export const fitView = () => canvas.value?.fit();
export const zoomBy = (factor: number) => canvas.value?.zoomBy(factor);

/** For the end-to-end tests: positions on the canvas in client pixels, and where the bend handles are. */
export const testHooks = {
  toClient: (world: XY) => canvas.value?.toClient(world) ?? null,
  bendHandle: (edge: EdgeKey, index: 0 | 1): XY | null => (cropShape.value ? bendPoints(cropShape.value, edge)[index] : null),
};
