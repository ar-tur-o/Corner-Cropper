// The photo being worked on, and everything worked out from it and its crop: the map from
// the page to the photo, the page's estimated proportions, and the output's layout.

import { computed, shallowRef } from 'vue';
import { LAYOUT } from '../config/layout';
import { curlStretch, estimateAspect } from '../domain/aspect';
import { straightBends } from '../domain/curves';
import { cornersProblem } from '../domain/geometry';
import { chosenRatio, nativeLongSide, outputLayout } from '../domain/output';
import type { CropShape, OutputLayout } from '../domain/types';
import { createWarp } from '../domain/warp';
import { loadImage } from '../media/files';
import { Pyramid } from '../media/pyramid';
import { resetHistories } from './history';
import { goTo } from './navigation';
import { newSession, replaceSession, session } from './session';
import { settings } from './settings';
import { forgetImage, setBusy, toast } from './ui';

const source = shallowRef<HTMLImageElement | null>(null);

/** The photo as loaded, or null. */
export const photo = computed(() => source.value);
/** Downscaled copies of the photo, for drawing and straightening it smaller. */
export const photoPyramid = computed(() => (source.value ? new Pyramid(source.value) : null));

/** The crop as it stands. */
export const cropShape = computed<CropShape | null>(() => (session.corners
  ? { corners: session.corners, curved: session.curved, bends: session.bends } : null));

/** Why the crop can't be used yet, or null. */
export const cropError = computed(() => (session.corners ? cornersProblem(session.corners) : null));

/** The proportions of the rectangle between the corners, from the perspective. */
export const estimate = computed(() => (session.image && session.corners && !cropError.value
  ? estimateAspect(session.corners, session.image) : null));

/** The map from the page to the photo. */
export const warp = computed(() => (cropShape.value && estimate.value ? createWarp(cropShape.value, estimate.value.ratio) : null));

/** The page's own width / height: the rectangle's, stretched by curved edges. */
export const pageRatio = computed(() => {
  if (!warp.value || !estimate.value) return null;
  const stretch = curlStretch(warp.value, estimate.value.ratio);
  return (estimate.value.ratio * stretch.width) / stretch.height;
});

/** The output's width / height for the page, as chosen in the export options. */
export const outputRatio = computed(() => (pageRatio.value === null ? null : chosenRatio(settings.output, pageRatio.value)));

/** The page's longer side in the photo, in photo pixels: the output's size at 100%. */
export const pagePixels = computed(() => (cropShape.value ? nativeLongSide(cropShape.value) : 0));

/** The margins in effect: when linked, the vertical one is the horizontal one. */
export const margins = computed(() => ({
  x: settings.output.marginX,
  y: settings.output.marginsLinked ? settings.output.marginX : settings.output.marginY,
}));

function layoutWithLongSide(longSide: number): OutputLayout | null {
  if (outputRatio.value === null) return null;
  return outputLayout({ ratio: outputRatio.value, longSide, marginX: margins.value.x, marginY: margins.value.y });
}

/** The exported image's layout at a size (a multiple of the photo's own resolution). */
export function layoutAtScale(scale: number): OutputLayout | null {
  return layoutWithLongSide(pagePixels.value * scale);
}

/** The exported image's layout. */
export const exportLayout = computed(() => layoutAtScale(settings.output.scale));

/** The preview's layout: the export's proportions, small enough to redraw on every change. */
export const previewLayout = computed(() => {
  const full = exportLayout.value;
  if (!full) return null;
  const shrink = Math.min(1, LAYOUT.outputPreview.maxSide / Math.max(full.width, full.height));
  return layoutWithLongSide(Math.max(full.page.w, full.page.h) * shrink);
});

/** Start again with a new photo: the crop starts 10% in from each edge, with straight edges. */
export async function openImage({ dataUrl, name }: { dataUrl: string; name: string }) {
  setBusy('Loading image…');
  try {
    const image = await loadImage(dataUrl);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    replaceSession({
      ...newSession(),
      image: { dataUrl, width, height, name },
      corners: {
        tl: { x: width * 0.1, y: height * 0.1 },
        tr: { x: width * 0.9, y: height * 0.1 },
        br: { x: width * 0.9, y: height * 0.9 },
        bl: { x: width * 0.1, y: height * 0.9 },
      },
      bends: straightBends(),
    });
    forgetImage();
    source.value = image;
    resetHistories();
    goTo('crop');
  } catch {
    toast("That file couldn't be read as an image. Try a PNG, JPEG or WebP.");
  } finally {
    setBusy('');
  }
}

/** After saved work is loaded: load its photo. Work whose photo can't be read is dropped. */
export async function reopenSavedImage() {
  if (!session.image) return;
  try {
    source.value = await loadImage(session.image.dataUrl);
  } catch {
    replaceSession(newSession());
    forgetImage();
  }
}
