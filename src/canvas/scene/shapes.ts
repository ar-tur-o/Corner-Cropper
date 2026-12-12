// Small shapes the scene parts share: handles, sized in screen pixels.

import Konva from 'konva';
import type { HandleId } from '../../domain/types';
import { CROP_COLORS } from '../../render/colors';
import type { SceneContext } from './context';

/** A round handle with a crosshair inside, for exact placement. `size` is its radius in screen pixels. */
export function addHandle(group: Konva.Group, scene: SceneContext, x: number, y: number, active: boolean, handle: HandleId, color: string, size = 8) {
  const px = (n: number) => scene.camera.px(n);
  const stroke = active ? CROP_COLORS.active : color;
  group.add(new Konva.Circle({
    x, y, radius: px(size), stroke, strokeWidth: px(2),
    fill: 'rgba(255,255,255,0.35)', hitStrokeWidth: px(12),
    // Read back by the hit test (see gestures.ts).
    handle,
  }));
  const arm = size * 0.6;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    group.add(new Konva.Line({
      points: [x - dx * px(arm), y - dy * px(arm), x + dx * px(arm), y + dy * px(arm)],
      stroke, strokeWidth: px(1), listening: false,
    }));
  }
}
