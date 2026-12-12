// Downscaled copies of a picture (an "image pyramid", or mipmaps).
//
// Drawing a big photo small makes the browser shrink every pixel of it on every frame, and
// straightening a big photo into a small preview would skip most of its pixels (and
// shimmer). A pyramid keeps copies at half, a quarter, ... of the full size, made once
// when first needed, and hands out the smallest copy that still has enough pixels.

const SMALLEST_SIDE = 32;

type Source = HTMLImageElement | HTMLCanvasElement;

export class Pyramid {
  private readonly levels: Source[];
  /** The full-size width. */
  readonly width: number;

  /** `source` is a loaded <img> or a canvas. */
  constructor(source: Source) {
    this.levels = [source];
    this.width = (source as HTMLImageElement).naturalWidth || source.width;
  }

  /** Level 0 is full size; each further level is half the last. */
  private level(index: number): Source {
    while (this.levels.length <= index) {
      const above = this.levels[this.levels.length - 1];
      if (Math.max(above.width, above.height) / 2 < SMALLEST_SIDE) return above;
      this.levels.push(drawnAt(above, Math.max(1, Math.round(above.width / 2)), Math.max(1, Math.round(above.height / 2))));
    }
    return this.levels[index];
  }

  /** The copy to use when the picture covers `pixels` pixels across. */
  forWidth(pixels: number): Source {
    if (!(pixels > 0)) return this.levels[0];
    let index = 0;
    for (;;) {
      const next = this.level(index + 1);
      if (next === this.level(index) || next.width < pixels) return this.level(index);
      index += 1;
    }
  }
}

function drawnAt(source: Source, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}
