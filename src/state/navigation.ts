// Moving between steps.

import type { StepId } from '../config/steps';
import { stepInfo } from '../config/steps';
import { canEnter } from './derived';
import { session } from './session';
import { settings } from './settings';

/** Open a step, if it can be opened yet. */
export function goTo(step: StepId) {
  if (!canEnter(step)) return;
  if (stepInfo(step).needsSidebar) settings.sidebarOpen = true;
  session.step = step;
}

/** After loading saved work: a step whose requirements are no longer met falls back to one that can be used. */
export function settleStep() {
  if (!canEnter(session.step)) session.step = session.image ? 'crop' : 'import';
}
