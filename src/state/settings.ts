// The user's preferences, saved in the browser between visits: the look of the app, and
// the export options (several pages of a book usually want the same ones).
//
// `settings` is a plain reactive object: the Settings dialog and the export options edit
// it directly with v-model, which is what it is for. Loading saved settings goes through
// migrateSettings(), which only lets through values of the right kind.

import { reactive } from 'vue';
import { LAYOUT } from '../config/layout';
import { isAspectChoice, MAX_MARGIN, MIN_MARGIN, type AspectChoice } from '../domain/output';

export type ThemeSetting = 'device' | 'light' | 'dark';
export const THEMES: readonly { id: ThemeSetting; label: string }[] = [
  { id: 'device', label: 'Device' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' },
];

/** What the margins show: the photo around the page, or the fill colour. */
export type MarginContent = 'photo' | 'fill';
export const MARGIN_CONTENTS: readonly { id: MarginContent; label: string }[] = [
  { id: 'photo', label: 'Photo' }, { id: 'fill', label: 'Fill colour' },
];

export type ImageFormat = 'png' | 'jpeg';
export const FORMATS: readonly { id: ImageFormat; label: string; mime: string; extension: string }[] = [
  { id: 'png', label: 'PNG', mime: 'image/png', extension: 'png' },
  { id: 'jpeg', label: 'JPEG', mime: 'image/jpeg', extension: 'jpg' },
];

/** Output size as a multiple of the photo's own resolution. */
export const SCALES: readonly number[] = [0.5, 1, 1.5, 2];

export interface OutputOptions {
  aspect: AspectChoice;
  /** The proportions for 'custom', width : height. */
  customWidth: number;
  customHeight: number;
  /** Margins as a % of the page's shorter side; negative trims the page. */
  marginX: number;
  marginY: number;
  /** One margin for both directions. */
  marginsLinked: boolean;
  marginContent: MarginContent;
  scale: number;
  format: ImageFormat;
  /** JPEG quality, 0.5 to 1. */
  quality: number;
  /** The margins' colour when filled, and wherever the output runs past the edge of the photo. */
  fill: string;
  /** PNG only: leave that part transparent instead. */
  transparent: boolean;
}

export interface Settings {
  theme: ThemeSetting;
  sidebarWidth: number;
  sidebarOpen: boolean;
  /** The controls card on the canvas; null: shown unless the window is narrow. */
  showControls: boolean | null;
  /** The grid across the page while cropping, showing how it will be straightened. */
  showGrid: boolean;
  output: OutputOptions;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  theme: 'device',
  sidebarWidth: LAYOUT.sidebar.defaultWidth,
  sidebarOpen: true,
  showControls: null,
  showGrid: true,
  output: {
    aspect: 'auto', customWidth: 3, customHeight: 4,
    marginX: 0, marginY: 0, marginsLinked: true, marginContent: 'photo',
    scale: 1, format: 'png', quality: 0.92, fill: '#ffffff', transparent: false,
  },
} satisfies Settings);

export const defaultSettings = (): Settings => structuredClone(DEFAULT_SETTINGS) as Settings;

export const settings: Settings = reactive(defaultSettings());

type Saved = Record<string, unknown>;
const isRecord = (value: unknown): value is Saved => typeof value === 'object' && value !== null && !Array.isArray(value);
const isBoolean = (value: unknown) => typeof value === 'boolean';
const inRange = (min: number, max: number) => (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** Which saved values each setting accepts. */
const VALID: { [K in keyof Omit<Settings, 'output'>]: (value: unknown) => boolean } = {
  theme: (value) => THEMES.some((theme) => theme.id === value),
  sidebarWidth: Number.isFinite,
  sidebarOpen: isBoolean,
  showControls: (value) => value === null || isBoolean(value),
  showGrid: isBoolean,
};

const VALID_OUTPUT: { [K in keyof OutputOptions]: (value: unknown) => boolean } = {
  aspect: isAspectChoice,
  customWidth: inRange(0.01, 1000),
  customHeight: inRange(0.01, 1000),
  marginX: inRange(MIN_MARGIN, MAX_MARGIN),
  marginY: inRange(MIN_MARGIN, MAX_MARGIN),
  marginsLinked: isBoolean,
  marginContent: (value) => MARGIN_CONTENTS.some((content) => content.id === value),
  scale: (value) => SCALES.includes(value as number),
  format: (value) => FORMATS.some((format) => format.id === value),
  quality: inRange(0.5, 1),
  fill: (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value),
  transparent: isBoolean,
};

/** Take the values of the right kind from `saved` into `result`. */
function pick<T extends object>(result: T, saved: unknown, valid: { [K in keyof T]?: (value: unknown) => boolean }) {
  if (!isRecord(saved)) return;
  for (const key of Object.keys(valid) as (keyof T)[]) {
    if ((key as string) in saved && valid[key]!(saved[key as string])) (result as Saved)[key as string] = saved[key as string];
  }
}

/**
 * Settings as saved by any version of the app, brought up to date. Unknown keys are dropped,
 * and values of the wrong kind fall back to their defaults.
 */
export function migrateSettings(saved: unknown): Settings {
  const result = defaultSettings();
  pick(result, saved, VALID);
  if (isRecord(saved)) pick(result.output, saved.output, VALID_OUTPUT);
  return result;
}

/** Put loaded settings in place. */
export function applySettings(next: Settings) {
  Object.assign(settings, next);
}

export function resetSidebarWidth() {
  settings.sidebarWidth = DEFAULT_SETTINGS.sidebarWidth;
}
