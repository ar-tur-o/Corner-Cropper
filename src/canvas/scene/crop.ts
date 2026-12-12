// The crop on the photo: its edges (straight, or curves through their bend points), a grid
// across the page showing how it will be straightened, and the handles.

import Konva from 'konva';
import type { DeepReadonly } from 'vue';
import { bendPoints, edgeBezier } from '../../domain/curves';
import { CORNER_KEYS, EDGE_KEYS, type CropShape, type HandleId } from '../../domain/types';
import { CROP_COLORS } from '../../render/colors';
import type { SceneContext } from './context';
import { addHandle } from './shapes';

/** Grid lines across the page in each direction, and points along each. */
const GRID_LINES = 7;
const GRID_SAMPLES = 48;

const isActive = (active: DeepReadonly<HandleId> | null, handle: HandleId) => !!active && active.kind === handle.kind
  && (active.kind === 'corner' ? active.key === (handle as typeof active).key
    : active.edge === (handle as typeof active).edge && active.index === (handle as typeof active).index);

export function drawCrop(group: Konva.Group, scene: SceneContext) {
  const { session, settings, ui } = scene.read;
  if (!session.corners) return;
  const shape = { corners: session.corners, curved: session.curved, bends: session.bends } as CropShape;
  const px = (n: number) => scene.camera.px(n);

  const warp = scene.read.warp();
  if (settings.showGrid && warp) {
    for (let i = 1; i < GRID_LINES; i++) {
      const k = i / GRID_LINES;
      for (const across of [true, false]) {
        const points: number[] = [];
        for (let j = 0; j <= GRID_SAMPLES; j++) {
          const f = j / GRID_SAMPLES;
          const p = across ? warp.toImage(k, f) : warp.toImage(f, k);
          points.push(p.x, p.y);
        }
        group.add(new Konva.Line({ points, stroke: CROP_COLORS.grid, strokeWidth: px(1), listening: false }));
      }
    }
  }

  for (const edge of EDGE_KEYS) {
    const [p0, c1, c2, p3] = edgeBezier(shape, edge);
    group.add(new Konva.Line({
      points: [p0.x, p0.y, c1.x, c1.y, c2.x, c2.y, p3.x, p3.y], bezier: true,
      stroke: CROP_COLORS.edge, strokeWidth: px(1.5), listening: false,
    }));
  }

  if (session.curved) {
    for (const edge of EDGE_KEYS) {
      bendPoints(shape, edge).forEach((point, index) => {
        const handle: HandleId = { kind: 'bend', edge, index: index as 0 | 1 };
        addHandle(group, scene, point.x, point.y, isActive(ui.activeHandle, handle), handle, CROP_COLORS.bend, 6);
      });
    }
  }
  for (const key of CORNER_KEYS) {
    const handle: HandleId = { kind: 'corner', key };
    addHandle(group, scene, session.corners[key].x, session.corners[key].y, isActive(ui.activeHandle, handle), handle, CROP_COLORS.edge);
  }
}

/** On the output preview: where the page ends and the margins begin. */
export function drawPageOutline(group: Konva.Group, scene: SceneContext) {
  const layout = scene.background()?.layout;
  if (!layout) return;
  const { x, y, w, h } = layout.page;
  if (x <= 0.5 && y <= 0.5 && Math.abs(w - layout.width) < 1 && Math.abs(h - layout.height) < 1) return;
  const px = (n: number) => scene.camera.px(n);
  group.add(new Konva.Rect({
    x, y, width: w, height: h, stroke: CROP_COLORS.pageOutline, strokeWidth: px(1), dash: [px(6), px(4)], listening: false,
  }));
}
