// Which steps can be opened, worked out from the session.

import { computed } from 'vue';
import { stepInfo, type Requirement, type StepId } from '../config/steps';
import { cropError } from './photo';
import { session } from './session';

const met = computed<Record<Requirement, boolean>>(() => {
  const image = !!session.image;
  return { nothing: true, image, crop: image && !!session.corners && !cropError.value };
});

/** Whether a step can be opened yet. */
export const canEnter = (step: StepId) => met.value[stepInfo(step).requires];

/** The current step's entry in the step table. */
export const currentStep = computed(() => stepInfo(session.step));
