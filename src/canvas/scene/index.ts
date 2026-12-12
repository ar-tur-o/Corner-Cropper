// The scene: which parts are drawn in which step, each in its own group.
//
// Each part redraws on its own, only when something it reads changes: a part's draw runs
// inside a reactive effect, so the state it touches while drawing is exactly what it is
// watching.

import Konva from 'konva';
import { effectScope, watchEffect } from 'vue';
import type { Step } from '../../config/steps';
import type { Background } from '../context';
import type { SceneContext } from './context';
import { drawCrop, drawPageOutline } from './crop';

interface Part {
  /** Whether the part is drawn in this step. */
  when(step: Step): boolean;
  draw(group: Konva.Group, scene: SceneContext): void;
}

/** Bottom to top. */
const PARTS: readonly Part[] = [
  { when: (step) => step.canvas === 'photo', draw: drawCrop },
  { when: (step) => step.canvas === 'output', draw: drawPageOutline },
];

/** Whether the canvas shows what `step` draws on yet: the step changes a moment before the background follows. */
function showing(step: Step, background: Background | null) {
  if (!background) return false;
  return step.canvas === 'output' ? !!background.layout : step.canvas === 'photo' && !background.layout;
}

/** Draw the scene onto `layer` from now on. Returns a function that stops drawing. */
export function drawScene(layer: Konva.Layer, scene: SceneContext): () => void {
  const scope = effectScope();
  scope.run(() => {
    for (const part of PARTS) {
      const group = new Konva.Group();
      layer.add(group);
      watchEffect(() => {
        group.destroyChildren();
        const step = scene.read.step();
        if (showing(step, scene.background()) && part.when(step)) part.draw(group, scene);
        layer.batchDraw();
      });
    }
  });
  return () => scope.stop();
}
