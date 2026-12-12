// Shared set-up for the end-to-end tests.
//
// Every test gets a fresh browser context (so empty storage), fails on any page error,
// and blocks every request that leaves the app's own origin: the app must work offline.
// `app` wraps the page with helpers that know the app's layout and its test hook,
// window.cornerCropper (see src/main.ts).

import { test as base, expect, type Page } from '@playwright/test';

export interface XY { x: number; y: number }
type Corner = 'tl' | 'tr' | 'br' | 'bl';
type Edge = 'top' | 'bottom' | 'left' | 'right';

/**
 * Where the sample's page really is, in photo pixels: its corners, and the points a third
 * and two thirds along each edge. From `python3 scripts/make-sample.py --landmarks`.
 */
export const SAMPLE = {
  corners: { tl: { x: 727.9, y: 220.6 }, tr: { x: 1447.8, y: 337.9 }, br: { x: 1406.1, y: 1386.1 }, bl: { x: 307.5, y: 1172.3 } } as Record<Corner, XY>,
  edges: {
    top: [{ x: 961.3, y: 191.4 }, { x: 1212.4, y: 249.3 }],
    bottom: [{ x: 645.3, y: 1186.9 }, { x: 1037.6, y: 1276.2 }],
    left: [{ x: 624.2, y: 455.2 }, { x: 489.6, y: 760.1 }],
    right: [{ x: 1437.6, y: 594.1 }, { x: 1424.3, y: 929.1 }],
  } as Record<Edge, [XY, XY]>,
  /** The page is A4. */
  ratio: 210.0 / 297.0,
};

export class App {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto('./');
    await this.page.waitForFunction(() => (window as any).cornerCropper?.ui.restored === true);
  }

  /** Read part of the app's state (a JSON copy). */
  state<T>(read: string): Promise<T> {
    return this.page.evaluate(`JSON.parse(JSON.stringify(window.cornerCropper.${read}))`) as Promise<T>;
  }

  /** Change the state directly, for set-up the UI would take many steps to reach. */
  async mutate(body: string) {
    await this.page.evaluate(`(() => { const { session, settings, ui } = window.cornerCropper; ${body} })()`);
    await this.page.waitForTimeout(50);
  }

  tab(label: string) {
    return this.page.locator('.steps .step', { hasText: label });
  }

  async goTo(label: string) {
    await this.tab(label).click();
    await expect(this.tab(label)).toHaveAttribute('aria-current', 'step');
  }

  async loadSample() {
    await this.page.getByRole('button', { name: 'Try it with a sample photo' }).click();
    await expect(this.tab('Crop')).toHaveAttribute('aria-current', 'step');
  }

  /** Canvas zoom: screen pixels per photo (or output) pixel. */
  zoom() {
    return this.state<number>('ui.zoom');
  }

  /** Photo (Crop) or output (Export) pixels -> client pixels. */
  toClient(point: XY): Promise<XY> {
    return this.page.evaluate((p) => (window as any).cornerCropper.toClient(p), point);
  }

  async drag(from: XY, to: XY, steps = 8) {
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down();
    await this.page.mouse.move(to.x, to.y, { steps });
    await this.page.mouse.up();
    await this.page.waitForTimeout(50);
  }

  /** Drag from one photo point to another. */
  async dragImage(from: XY, to: XY) {
    await this.drag(await this.toClient(from), await this.toClient(to));
  }

  /** Where a bend handle is now, in photo pixels. */
  bendHandle(edge: Edge, index: 0 | 1): Promise<XY> {
    return this.page.evaluate(([edge, index]) => (window as any).cornerCropper.bendHandle(edge, index), [edge, index] as const);
  }

  /** Drag the four corners onto the sample's page, then (if `curved`) the bend handles onto its edges. */
  async cropSample({ curved }: { curved: boolean }) {
    // The controls card covers the bottom left of the canvas, where a bend handle starts.
    await this.page.getByRole('button', { name: 'Hide the controls' }).click();
    const corners = await this.state<Record<Corner, XY>>('session.corners');
    for (const key of ['tl', 'tr', 'br', 'bl'] as Corner[]) await this.dragImage(corners[key], SAMPLE.corners[key]);
    if (!curved) return;
    await this.page.getByLabel('Curved edges').check();
    for (const edge of ['top', 'bottom', 'left', 'right'] as Edge[]) {
      for (const index of [0, 1] as const) await this.dragImage(await this.bendHandle(edge, index), SAMPLE.edges[edge][index]);
    }
  }
}

export const test = base.extend<{ app: App; pageErrors: string[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await use(errors);
    expect(errors, 'errors on the page').toEqual([]);
  },
  app: async ({ page, pageErrors, baseURL }, use) => {
    void pageErrors;
    const origin = new URL(baseURL!).origin;
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
      return route.abort('blockedbyclient'); // the app must not depend on anything off its own origin
    });
    const app = new App(page);
    await app.open();
    await use(app);
  },
});

export { expect };
