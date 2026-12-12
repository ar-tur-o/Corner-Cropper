// Bringing a photo in: a chosen or dropped file, a pasted picture, or the sample.

import { isImageFile, readAsDataUrl } from '../../media/files';
import { openImage } from '../../state/photo';
import { setBusy, toast } from '../../state/ui';

export async function openFile(file: File | null | undefined) {
  if (!file) return;
  if (!isImageFile(file)) return toast("That isn't an image. Choose a PNG, JPEG or WebP file.");
  await openImage({ dataUrl: await readAsDataUrl(file), name: file.name.replace(/\.[^.]+$/, '') });
}

/** The sample: a photo of a curled page, shipped beside the app. */
export async function openSample() {
  setBusy('Loading sample…');
  try {
    const response = await fetch('./sample.jpg');
    if (!response.ok) throw new Error(String(response.status));
    await openImage({ dataUrl: await readAsDataUrl(await response.blob()), name: 'sample' });
  } catch {
    toast("The sample couldn't be loaded.");
  } finally {
    setBusy('');
  }
}

/** A pasted picture replaces the photo. */
export function listenForPaste() {
  const onPaste = (event: ClipboardEvent) => {
    const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) void openFile(file);
  };
  window.addEventListener('paste', onPaste);
  return () => window.removeEventListener('paste', onPaste);
}
