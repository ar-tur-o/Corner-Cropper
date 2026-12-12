import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test, expect, SAMPLE } from './fixtures';

/** Download the output, and read its size and a few pixels back in the browser. */
async function download(page: Page, label: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: label }).click()]);
  const bytes = await readFile((await file.path())!);
  const mime = file.suggestedFilename().endsWith('.png') ? 'image/png' : 'image/jpeg';
  const picture = await page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const at = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
    return { width: image.naturalWidth, height: image.naturalHeight, corner: at(1, 1), paper: at(Math.round(image.naturalWidth * 0.06), image.naturalHeight >> 1) };
  }, `data:${mime};base64,${bytes.toString('base64')}`);
  return { name: file.suggestedFilename(), bytes, ...picture };
}

test.describe('Export', () => {
  test.beforeEach(async ({ app }) => {
    await app.loadSample();
    await app.cropSample({ curved: true });
    await app.goTo('Export');
  });

  test('the canvas shows the output, and it follows the margin as it changes', async ({ app, page }) => {
    const size = () => app.page.evaluate(() => {
      const stage = (window as any).Konva.stages[0];
      const image = stage.findOne('Image').image();
      return { width: image.width, height: image.height };
    });
    const before = await size();
    expect(before.height / before.width).toBeCloseTo(1 / SAMPLE.ratio, 1);
    await page.getByTestId('margin-x').fill('10');
    await expect.poll(async () => (await size()).width).toBeGreaterThan(before.width);
    const after = await size();
    // Linked: 10% of the shorter side on every side, so both grow by the same number of pixels.
    expect(after.width - before.width).toBeCloseTo(after.height - before.height, -1);
  });

  test('a PNG downloads at the photo\'s resolution, in the page\'s proportions', async ({ page }) => {
    const png = await download(page, 'Download PNG');
    expect(png.name).toBe('sample-cropped.png');
    expect([...png.bytes.subarray(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
    expect(png.height / png.width).toBeCloseTo(1 / SAMPLE.ratio, 1);
    expect(Math.max(png.width, png.height)).toBeGreaterThan(1000);
    expect(png.paper[0]).toBeGreaterThan(200); // the page's blank left margin, halfway down
  });

  test('unlinked margins, a fill colour, a preset and JPEG', async ({ page }) => {
    await page.getByTestId('link-margins').click();
    await page.getByTestId('margin-x').fill('0');
    await page.getByTestId('margin-y').fill('20');
    await page.getByRole('button', { name: 'Fill colour' }).click();
    await page.locator('#out-fill').fill('#ff0000');
    await page.getByLabel('Width : height').selectOption('square');
    await page.getByRole('button', { name: 'JPEG' }).click();
    const jpeg = await download(page, 'Download JPEG');
    expect(jpeg.name).toBe('sample-cropped.jpg');
    expect(jpeg.bytes[0]).toBe(0xff);
    expect(jpeg.bytes[1]).toBe(0xd8);
    // A square page with 20% above and below: 1 wide, 1.4 tall.
    expect(jpeg.height / jpeg.width).toBeCloseTo(1.4, 2);
    // The top margin is the fill colour.
    expect(jpeg.corner[0]).toBeGreaterThan(220);
    expect(jpeg.corner[1]).toBeLessThan(40);
  });

  test('transparent margins are only offered for PNG, and are transparent', async ({ page }) => {
    await page.getByTestId('margin-x').fill('10');
    await page.getByRole('button', { name: 'Fill colour' }).click();
    await page.getByLabel('Transparent').check();
    const png = await download(page, 'Download PNG');
    expect(png.corner[3]).toBe(0);
    await page.getByRole('button', { name: 'JPEG' }).click();
    await expect(page.getByLabel('Transparent')).toHaveCount(0);
  });

  test('export options are remembered', async ({ app, page }) => {
    await page.getByTestId('margin-x').fill('5');
    await page.getByRole('button', { name: 'JPEG' }).click();
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => (window as any).cornerCropper?.ui.restored === true);
    expect(await app.state('settings.output.marginX')).toBe(5);
    expect(await app.state('settings.output.format')).toBe('jpeg');
  });
});
