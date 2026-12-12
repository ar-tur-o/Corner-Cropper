// What every part of the scene draws with.

import type { DeepReadonly } from 'vue';
import type { Camera } from '../camera';
import type { Background, CanvasReads } from '../context';
import type { CanvasGesture } from '../input/gestures';

export interface SceneContext {
  read: CanvasReads;
  camera: Camera;
  /** The photo or output preview being shown (reactive). */
  background(): Background | null;
  /** The gesture in progress (reactive). */
  gesture(): DeepReadonly<CanvasGesture> | null;
}
