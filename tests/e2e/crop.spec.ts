import { test, expect, SAMPLE, type XY } from './fixtures';

test.describe('Import and Crop', () => {
  test('the sample loads and opens the Crop step, with the crop 10% in from each edge', async ({ app, page }) => {
    await expect(page.getByText('Drop a photo of a page here')).toBeVisible();
    await expect(app.tab('Crop')).toBeDisabled();
    await app.loadSample();
    await expect(page.getByRole('heading', { name: 'Crop', exact: true })).toBeVisible();
    const corners = await app.state<Record<string, XY>>('session.corners');
    expect(corners.tl).toEqual({ x: 200, y: 150 });
    expect(corners.br).toEqual({ x: 1800, y: 1350 });
    await expect(app.tab('Export')).toBeEnabled();
    await expect(page.getByTestId('crop-preview').locator('canvas')).toBeVisible();
  });

  test('a twisted crop is reported and blocks Export', async ({ app, page }) => {
    await app.loadSample();
    await app.mutate('const { tl, br } = session.corners; session.corners.tl = { ...br }; session.corners.br = { ...tl };');
    await expect(page.getByRole('alert')).toContainText('twisted');
    await expect(app.tab('Export')).toBeDisabled();
  });

  test('dragging a corner follows the pointer; Shift slows it to a quarter', async ({ app, page }) => {
    await app.loadSample();
    const zoom = await app.zoom();
    const before = await app.state<XY>('session.corners.tl');
    const handle = await app.toClient(before);

    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + 80, handle.y, { steps: 8 });
    const middle = await app.state<XY>('session.corners.tl');
    expect((middle.x - before.x) * zoom).toBeCloseTo(80, 0);
    // The magnifier shows while dragging, and the controls step aside for it.
    await expect(page.locator('.loupe')).toBeVisible();
    await expect(page.locator('.controls-dock')).toHaveCount(0);

    await page.keyboard.down('Shift');
    await page.mouse.move(handle.x + 160, handle.y, { steps: 8 });
    await page.keyboard.up('Shift');
    const slowed = await app.state<XY>('session.corners.tl');
    expect((slowed.x - middle.x) * zoom).toBeCloseTo(20, 0);
    await page.mouse.up();

    await expect(page.locator('.loupe')).toBeHidden();
    await expect(page.locator('.controls-dock')).toBeVisible();
    expect(await app.state('ui.activeHandle')).toEqual({ kind: 'corner', key: 'tl' });
  });

  test('arrow keys nudge the last handle pressed, and a run of nudges is one undo step', async ({ app, page }) => {
    await app.loadSample();
    const zoom = await app.zoom();
    const start = await app.state<XY>('session.corners.tr');
    const handle = await app.toClient(start);
    await page.mouse.click(handle.x, handle.y);

    await page.keyboard.press('ArrowRight');
    const one = await app.state<XY>('session.corners.tr');
    expect((one.x - start.x) * zoom).toBeCloseTo(4, 1);
    await page.keyboard.press('Shift+ArrowDown');
    const two = await app.state<XY>('session.corners.tr');
    expect((two.y - one.y) * zoom).toBeCloseTo(1, 1);

    await page.waitForTimeout(800); // the run settles
    await page.keyboard.press('Control+z');
    const undone = await app.state<XY>('session.corners.tr');
    expect(undone.x).toBeCloseTo(start.x, 5);
    expect(undone.y).toBeCloseTo(start.y, 5);
  });

  test('cropping the sample by its corners finds the page close to A4', async ({ app, page }) => {
    await app.loadSample();
    await app.cropSample({ curved: false });
    const text = await page.getByTestId('page-proportions').innerText();
    const long = Number(text.split(':')[1]);
    expect(text).toContain('Portrait');
    // Straight edges cut the bulge short, so this is only roughly right.
    expect(Math.abs(long - 1 / SAMPLE.ratio)).toBeLessThan(0.1);
  });

  test('curved edges: bend handles follow the page, and the page comes out at A4', async ({ app, page }) => {
    await app.loadSample();
    await app.cropSample({ curved: true });
    for (const edge of ['top', 'bottom', 'left', 'right'] as const) {
      for (const index of [0, 1] as const) {
        const at = await app.bendHandle(edge, index);
        const want = SAMPLE.edges[edge][index];
        expect(Math.hypot(at.x - want.x, at.y - want.y), `${edge} ${index}`).toBeLessThan(1);
      }
    }
    const long = Number((await page.getByTestId('page-proportions').innerText()).split(':')[1]);
    expect(Math.abs(long - 1 / SAMPLE.ratio)).toBeLessThan(0.02);

    // Turning curves off keeps the bends; Straighten all edges is one undo step.
    const bent = await app.state('session.bends');
    await page.getByLabel('Curved edges').uncheck();
    await page.getByLabel('Curved edges').check();
    expect(await app.state('session.bends')).toEqual(bent);
    await page.getByRole('button', { name: 'Straighten all edges' }).click();
    await expect(page.getByRole('button', { name: 'Straighten all edges' })).toBeDisabled();
    await page.keyboard.press('Control+z');
    expect(await app.state('session.bends')).toEqual(bent);
  });
});
