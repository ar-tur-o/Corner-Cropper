// The steps of the workflow, and everything that differs between them, in one table.
//
// Components and the canvas look a step up here instead of testing step ids, so adding
// or changing a step means changing this table, not hunting for `step === 'crop'`.

export type StepId = 'import' | 'crop' | 'export';
/** Each undo history covers one part of the session. */
export type HistoryKey = 'crop';
/** What a step needs before it can be opened. Each requirement includes the ones before it. */
export type Requirement = 'nothing' | 'image' | 'crop';

export interface Step {
  id: StepId;
  label: string;
  /** What the canvas shows: nothing, the photo with the crop on it, or the output. */
  canvas: 'none' | 'photo' | 'output';
  /** The undo history that Ctrl+Z works on. */
  history?: HistoryKey;
  /** The step can't be used without the sidebar, so entering it opens the sidebar. */
  needsSidebar: boolean;
  requires: Requirement;
  /** The controls card: what the canvas responds to. In `how`, [Key] is a key cap and · separates alternatives. */
  controls: readonly Control[];
}

export interface Control { action: string; how: string }

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

const control = (action: string, how: string): Control => ({ action, how });

/** Shown after each step's own controls, on every step with a canvas. */
export const COMMON_CONTROLS: readonly Control[] = [
  control('Zoom', `[${MOD}]+scroll · pinch · [+] [−]`),
  control('Pan', 'Drag empty space · scroll · [Space]+drag'),
  control('Fit to view', '[0]'),
];

export const STEPS: readonly Step[] = [
  { id: 'import', label: 'Import', canvas: 'none', needsSidebar: false, requires: 'nothing', controls: [] },
  {
    id: 'crop', label: 'Crop', canvas: 'photo', history: 'crop', needsSidebar: false, requires: 'image',
    controls: [
      control('Move a handle', 'Drag it'),
      control('Nudge it', '[←] [↑] [→] [↓]'),
      control('Fine control', 'Hold [Shift]'),
      control('Undo / redo', `[${MOD}+Z] · [${MOD}+Shift+Z]`),
    ],
  },
  { id: 'export', label: 'Export', canvas: 'output', needsSidebar: true, requires: 'crop', controls: [] },
];

const byId = new Map(STEPS.map((step) => [step.id, step]));

export function stepInfo(id: StepId): Step {
  const step = byId.get(id);
  if (!step) throw new Error(`Unknown step: ${id}`);
  return step;
}

export const isStepId = (id: unknown): id is StepId => byId.has(id as StepId);

/** The next step in the workflow, or null after the last. */
export function nextStep(id: StepId): Step | null {
  return STEPS[STEPS.findIndex((step) => step.id === id) + 1] ?? null;
}
