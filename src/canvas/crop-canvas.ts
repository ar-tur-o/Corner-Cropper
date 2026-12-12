// The drawing surface, built on Konva.
//
// The canvas owns no data: it draws the state it is given (see context.ts) and turns
// pointer and keyboard input into the edits it is allowed to make. What it draws is split
// into parts that each redraw on their own (scene/index.ts).
//
// Controls (laid out for trackpads as much as mice)
//   Drag a handle            move a corner or bend point
//   Shift (while dragging)   a quarter of the speed, for precise placement
//   Arrow keys               nudge the handle last pressed; Shift for a quarter of the step
//   Scroll / two fingers     pan (Shift+scroll pans sideways); a drag on empty space pans too
//   Pinch / Ctrl+scroll      zoom around the pointer; also + and -, and 0 to fit
//   Space+drag, middle drag  pan
//
// Layers, bottom to top:
//   imageLayer   the photo or the output preview   (zooms and pans)
//   overlay      the crop's edges, grid and handles (zooms and pans)

import Konva from 'konva';
import { reactive, shallowRef, watchEffect, effectScope, type DeepReadonly } from 'vue';
import { LAYOUT } from '../config/layout';
import { bendPoints } from '../domain/curves';
import { clamp } from '../domain/geometry';
import type { CropShape, HandleId, XY } from '../domain/types';
import { Pyramid } from '../media/pyramid';
import { Camera } from './camera';
import type { Background, CanvasEdits, CanvasReads } from './context';
import { editsSession, type CanvasGesture } from './input/gestures';
import { isArrow, Nudger } from './input/nudge';
import { PrecisionPointer } from './input/precision';
import { Loupe } from './loupe';
import type { SceneContext } from './scene/context';
import { drawScene } from './scene/index';

/** What the rest of the app can do with the canvas. */
export interface CropCanvas {
  /** Show the photo (Crop) or the output preview (Export), or nothing. `refit`: fit it to the view. */
  show(background: Background | null, refit: boolean): void;
  /** Zoom so the whole image fits, clear of the toolbar and the sidebar. */
  fit(): void;
  zoomBy(factor: number): void;
  /** World pixels (the photo's or the output's) to client pixels. */
  toClient(world: XY): XY;
  destroy(): void;
}

export interface CanvasElements {
  host: HTMLElement;
  /** The magnifier's canvas. */
  loupe: HTMLCanvasElement;
}

export function createCropCanvas(elements: CanvasElements, read: CanvasReads, edits: CanvasEdits): CropCanvas {
  const canvas = new KonvaCropCanvas(elements, read, edits);
  return {
    show: (background, refit) => canvas.show(background, refit),
    fit: () => canvas.fit(),
    zoomBy: (factor) => canvas.zoomBy(factor),
    toClient: (world) => canvas.toClient(world),
    destroy: () => canvas.destroy(),
  };
}

type ShownBackground = Background & { pyramid: Pyramid };

class KonvaCropCanvas {
  private readonly stage: Konva.Stage;
  private readonly imageLayer = new Konva.Layer({ listening: false });
  // Not listening: Konva would otherwise hit-test the pointer on every move by reading back
  // pixels of the hit canvas, which is slow. shapeAt() turns hit-testing on when it is needed.
  private readonly overlay = new Konva.Layer({ listening: false });
  private readonly camera: Camera;
  private readonly loupe: Loupe;
  private readonly pointer: PrecisionPointer;
  private readonly nudger: Nudger;

  private readonly size = reactive({ width: 0, height: 0 });
  private readonly background = shallowRef<ShownBackground | null>(null);
  private readonly gesture = shallowRef<CanvasGesture | null>(null);
  /** The pointer over the canvas, in screen pixels (null when it is elsewhere). */
  private readonly hover = shallowRef<XY | null>(null);

  private spaceHeld = false;
  private fitted = false;
  private readonly cleanup: (() => void)[] = [];

  constructor(private readonly elements: CanvasElements, private readonly read: CanvasReads, private readonly edits: CanvasEdits) {
    const { host } = elements;
    this.stage = new Konva.Stage({ container: host as HTMLDivElement, width: host.clientWidth, height: host.clientHeight });
    this.stage.add(this.imageLayer, this.overlay);
    this.size.width = host.clientWidth;
    this.size.height = host.clientHeight;
    this.camera = new Camera([this.imageLayer, this.overlay], (scale) => edits.setZoom(scale));
    this.loupe = new Loupe(elements.loupe, (showing) => edits.setMagnifying(showing));
    this.pointer = new PrecisionPointer();
    this.nudger = new Nudger(() => {
      this.loupe.hide();
      if (this.read.ui.gesture === 'nudge') edits.setGesture('idle');
    });

    this.startDrawing();
    this.listen();
  }

  // ---------------------------------------------------------------------------
  // What to show, and the camera

  show(background: Background | null, refit: boolean) {
    const previous = this.background.value;
    this.background.value = background && {
      ...background,
      // The same picture keeps its pyramid; a new one (another preview) gets its own.
      pyramid: previous?.image === background.image ? previous.pyramid : new Pyramid(background.image),
    };
    this.imageLayer.destroyChildren();
    if (background) {
      const { width, height } = this.imageSize();
      this.imageLayer.add(new Konva.Image({ image: background.image, width, height }));
    }
    this.imageLayer.batchDraw();
    this.updateCursor();
    if (refit || !this.fitted) this.fit();
  }

  fit() {
    if (!this.background.value) return;
    const { width, height } = this.imageSize();
    const pad = LAYOUT.fitPadding;
    const top = pad + LAYOUT.toolbarRoom;
    const room = { width: this.viewWidth() - 2 * pad, height: this.viewHeight() - top - pad };
    if (room.width <= 0 || room.height <= 0) return; // not laid out yet: the next resize fits it
    this.fitted = true;
    const scale = Math.min(room.width / width, room.height / height);
    this.camera.set(scale, pad + (room.width - width * scale) / 2, top + (room.height - height * scale) / 2);
  }

  zoomBy(factor: number, around: XY = this.hover.value ?? this.viewCentre()) {
    if (!this.background.value) return;
    this.camera.zoomAround(factor, around);
  }

  toClient(world: XY): XY {
    const screen = this.camera.toScreen(world);
    const bounds = this.elements.host.getBoundingClientRect();
    return { x: bounds.left + screen.x, y: bounds.top + screen.y };
  }

  destroy() {
    for (const stop of this.cleanup) stop();
    this.loupe.hide();
    this.stage.destroy();
  }

  /** The view only fits itself the first time it has a size: after that the camera stays where the user left it. */
  private resize() {
    const { host } = this.elements;
    this.stage.size({ width: host.clientWidth, height: host.clientHeight });
    this.size.width = host.clientWidth;
    this.size.height = host.clientHeight;
    if (!this.fitted) this.fit();
  }

  /** Width of the canvas the sidebar doesn't cover (a card over the right edge, wide windows). */
  private viewWidth() {
    return Math.max(0, this.size.width - this.read.covered().right);
  }

  /** Height of the canvas the sidebar doesn't cover (a sheet over the bottom, narrow windows). */
  private viewHeight() {
    return Math.max(0, this.size.height - this.read.covered().bottom);
  }

  private viewCentre(): XY {
    return { x: this.viewWidth() / 2, y: this.viewHeight() / 2 };
  }

  private imageSize() {
    const image = this.background.value!.image;
    return { width: (image as HTMLImageElement).naturalWidth || image.width, height: (image as HTMLImageElement).naturalHeight || image.height };
  }

  // ---------------------------------------------------------------------------
  // Drawing: reactive effects that redraw what changed

  private startDrawing() {
    const scene: SceneContext = {
      read: this.read,
      camera: this.camera,
      background: () => this.background.value,
      gesture: () => this.gesture.value as DeepReadonly<CanvasGesture> | null,
    };
    this.cleanup.push(drawScene(this.overlay, scene));

    const scope = effectScope();
    scope.run(() => {
      // The picture is drawn from the downscaled copy that suits the zoom.
      watchEffect(() => {
        const background = this.background.value;
        const node = this.imageLayer.findOne<Konva.Image>('Image');
        if (!background || !node) return;
        const source = background.pyramid.forWidth(this.imageSize().width * this.camera.view.scale * this.overlay.getCanvas().getPixelRatio());
        if (node.image() !== source) node.image(source);
        this.imageLayer.batchDraw();
      });
    });
    this.cleanup.push(() => scope.stop());
  }

  // ---------------------------------------------------------------------------
  // Input

  private listen() {
    const { host } = this.elements;
    const abort = new AbortController();
    const signal = abort.signal;
    this.cleanup.push(() => abort.abort());

    this.stage.on('pointerdown', (event) => this.onPointerDown(event.evt as PointerEvent));
    this.stage.on('wheel', (event) => this.onWheel(event.evt));
    this.stage.on('pointermove', () => {
      this.hover.value = this.stage.getPointerPosition();
      if (!this.gesture.value) this.updateCursor();
    });
    this.stage.on('pointerleave', () => { this.hover.value = null; });
    host.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    window.addEventListener('pointermove', (event) => this.onPointerMove(event), { signal });
    window.addEventListener('pointerup', () => this.onPointerUp(), { signal });
    window.addEventListener('keydown', (event) => this.onKeyDown(event), { signal });
    window.addEventListener('keyup', (event) => {
      if (event.code === 'Space') this.setSpace(false);
    }, { signal });

    // Safari reports trackpad pinches as gesture events rather than Ctrl+wheel.
    let gestureScale = 1;
    type SafariGesture = UIEvent & { scale: number; clientX: number; clientY: number };
    host.addEventListener('gesturestart', (event) => { event.preventDefault(); gestureScale = 1; }, { signal });
    host.addEventListener('gesturechange', (event) => {
      const gesture = event as SafariGesture;
      event.preventDefault();
      const bounds = host.getBoundingClientRect();
      this.zoomBy(gesture.scale / gestureScale, { x: gesture.clientX - bounds.left, y: gesture.clientY - bounds.top });
      gestureScale = gesture.scale;
    }, { signal });

    const resizeObserver = new ResizeObserver(() => this.resize());
    resizeObserver.observe(host);
    this.cleanup.push(() => resizeObserver.disconnect());
  }

  /**
   * The handle under the pointer, or null. Shapes are redrawn whenever anything changes, and
   * a redraw reaches the hit map only on the next frame, so the hit map is brought up to date first.
   */
  private handleAt(event: MouseEvent): HandleId | null {
    this.stage.setPointersPositions(event);
    this.overlay.listening(true);
    this.overlay.drawHit();
    const shape = this.overlay.getIntersection(this.stage.getPointerPosition()!);
    this.overlay.listening(false);
    return (shape?.getAttr('handle') as HandleId | undefined) ?? null;
  }

  private onPointerDown(event: PointerEvent) {
    if (!this.background.value) return;
    // A press on the canvas leaves any field or button, so the arrows act on the canvas.
    const focused = document.activeElement as HTMLElement | null;
    if (focused && focused !== document.body) focused.blur();

    const client = { x: event.clientX, y: event.clientY };
    const handle = event.button === 0 && !this.spaceHeld && this.read.step().canvas === 'photo' ? this.handleAt(event) : null;
    if (this.read.step().canvas === 'photo') this.edits.setActiveHandle(handle);
    if (handle) {
      this.begin({ type: 'handle', handle }, event);
    } else if (event.button === 0 || event.button === 1) {
      event.preventDefault();
      this.begin({ type: 'pan', startClient: client, startCamera: this.camera.position }, event);
    }
    this.updateCursor();
  }

  private begin(gesture: CanvasGesture, event: PointerEvent) {
    this.nudger.settle();
    this.gesture.value = gesture;
    if (editsSession(gesture)) {
      this.edits.setGesture('drag');
      this.pointer.start({ x: event.clientX, y: event.clientY });
    }
  }

  private onPointerMove(event: PointerEvent) {
    const gesture = this.gesture.value;
    if (!gesture) return;
    if (gesture.type === 'pan') {
      const { startCamera, startClient } = gesture;
      this.camera.set(this.camera.scale, startCamera.x + event.clientX - startClient.x, startCamera.y + event.clientY - startClient.y);
      return;
    }
    // A handle follows the precision pointer (slowed by Shift).
    const client = this.pointer.follow(event);
    const bounds = this.elements.host.getBoundingClientRect();
    const at = this.camera.toWorld({ x: client.x - bounds.left, y: client.y - bounds.top });
    this.moveHandle(gesture.handle, at);
  }

  private onPointerUp() {
    const gesture = this.gesture.value;
    if (!gesture) return;
    this.gesture.value = null;
    this.pointer.stop();
    this.loupe.hide();
    if (editsSession(gesture)) this.edits.setGesture('idle');
    this.updateCursor();
  }

  /** Move a handle, within the photo, and magnify around it. */
  private moveHandle(handle: HandleId, at: XY) {
    const { width, height } = this.imageSize();
    const point = { x: clamp(at.x, 0, width), y: clamp(at.y, 0, height) };
    this.edits.moveHandle(handle, point);
    this.magnify(point);
  }

  /** Where a handle is now, in image pixels. */
  private handlePosition(handle: DeepReadonly<HandleId>): XY | null {
    const { corners, curved, bends } = this.read.session;
    if (!corners) return null;
    if (handle.kind === 'corner') return corners[handle.key];
    return bendPoints({ corners, curved, bends } as CropShape, handle.edge)[handle.index];
  }

  /**
   * Scrolling pans and pinching zooms, as in most canvas software. A trackpad pinch arrives
   * as a wheel event with ctrlKey set, the same as Ctrl+wheel on a mouse.
   */
  private onWheel(event: WheelEvent) {
    event.preventDefault();
    if (!this.background.value) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.size.height : 1; // lines or pages -> pixels
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    if (event.ctrlKey || event.metaKey) {
      this.zoomBy(Math.exp(-clamp(dy, -50, 50) * 0.01), this.stage.getPointerPosition() ?? undefined);
      return;
    }
    const [panX, panY] = event.shiftKey && !dx ? [dy, 0] : [dx, dy];
    this.camera.set(this.camera.scale, this.camera.view.x - panX, this.camera.view.y - panY);
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || document.querySelector('dialog[open]')) return;

    if (event.code === 'Space') {
      // Only take Space while the pointer is over the canvas, so it still presses buttons elsewhere.
      if (this.hover.value && this.background.value) {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        this.setSpace(true);
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === '+' || key === '=') this.zoomBy(1.25);
    if (key === '-' || key === '_') this.zoomBy(0.8);
    if (key === '0') this.fit();
    // Arrows belong to whatever has focus (a button, a list): only nudge when nothing does.
    if (isArrow(event.key) && (target === document.body || this.elements.host.contains(target))) this.nudge(event);
  }

  private nudge(event: KeyboardEvent) {
    const handle = this.read.ui.activeHandle;
    if (!this.background.value || this.gesture.value || !handle || this.read.step().canvas !== 'photo') return;
    const from = this.handlePosition(handle);
    if (!from) return;
    const [screenX, screenY] = this.nudger.step(event);
    this.moveHandle(handle as HandleId, { x: from.x + this.camera.px(screenX), y: from.y + this.camera.px(screenY) });
    event.preventDefault();
    if (this.read.ui.gesture !== 'nudge') this.edits.setGesture('nudge');
    this.nudger.moved();
  }

  private setSpace(held: boolean) {
    if (this.spaceHeld === held) return;
    this.spaceHeld = held;
    this.updateCursor();
  }

  private magnify(at: XY) {
    const background = this.background.value;
    if (!background) return;
    const onRight = this.camera.toScreen(at).x > this.viewWidth() / 2;
    this.loupe.show(background.image, at, onRight, this.read.covered());
  }

  private updateCursor() {
    const gesture = this.gesture.value;
    let cursor = '';
    if (gesture?.type === 'pan') cursor = 'grabbing';
    else if (this.spaceHeld) cursor = 'grab';
    this.elements.host.style.cursor = cursor;
  }
}
