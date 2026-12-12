// Straightened pictures of the page: the live previews (a thumbnail while cropping, and the
// output on the canvas in Export) and the exported file.
//
// The previews are computed: they redraw whenever the crop or the export options change,
// and only while something shows them.

import { computed } from 'vue';
import { LAYOUT } from '../../config/layout';
import { outputLayout } from '../../domain/output';
import type { OutputLayout } from '../../domain/types';
import { fillColour, renderPage } from '../../media/render';
import { exportLayout, pagePixels, pageRatio, photoPyramid, previewLayout, warp } from '../../state/photo';
import { session } from '../../state/session';
import { FORMATS, settings } from '../../state/settings';
import { setBusy, toast } from '../../state/ui';
import { saveFile } from './saving';

export interface Rendered { canvas: HTMLCanvasElement; layout: OutputLayout }

/** What fills the margins past the photo's edge: transparent only where the format allows it. */
const fill = computed(() => fillColour(settings.output.fill, settings.output.transparent && settings.output.format === 'png'));

function render(layout: OutputLayout | null): Rendered | null {
  if (!layout || !warp.value || !photoPyramid.value) return null;
  const marginsShowPhoto = settings.output.marginContent === 'photo';
  return { canvas: renderPage(photoPyramid.value, warp.value, layout, pagePixels.value, { fill: fill.value, marginsShowPhoto }), layout };
}

/** The output as it will be exported, small enough to redraw on every change. */
export const outputPreview = computed(() => render(previewLayout.value));

/** The page alone, in its own proportions, for the thumbnail beside the crop. */
export const cropPreview = computed(() => {
  if (pageRatio.value === null) return null;
  return render(outputLayout({ ratio: pageRatio.value, longSide: LAYOUT.preview.size * devicePixelRatio, marginX: 0, marginY: 0 }));
});

/** Straighten the page at full size and download it. */
export async function downloadOutput() {
  const layout = exportLayout.value;
  if (!layout) return;
  const format = FORMATS.find((each) => each.id === settings.output.format)!;
  setBusy('Straightening…');
  // Let the busy message show before the work blocks the page.
  await new Promise((resolve) => setTimeout(resolve, 30));
  try {
    const rendered = render(layout);
    if (!rendered) return;
    const blob = await new Promise<Blob | null>((resolve) => rendered.canvas.toBlob(resolve, format.mime, settings.output.quality));
    if (!blob) throw new Error('The browser could not encode the image.');
    if (!(await saveFile(`${session.image?.name || 'page'}-cropped.${format.extension}`, blob))) toast("The download didn't go through. Try again.");
  } catch {
    toast("The image couldn't be made. Try a smaller size.");
  } finally {
    setBusy('');
  }
}
