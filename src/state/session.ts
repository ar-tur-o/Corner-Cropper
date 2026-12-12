// The photo being worked on, and its crop. Saved in the browser (see persistence.ts) so
// closing the tab loses nothing.
//
// The session is a reactive document. The sidebar's fields edit it with v-model; the canvas
// edits it only through the operations in crop.ts.

import { reactive } from 'vue';
import { isStepId, type StepId } from '../config/steps';
import { straightBends } from '../domain/curves';
import { CORNER_KEYS, EDGE_KEYS, type Bends, type Corners } from '../domain/types';

export interface PhotoInfo { dataUrl: string; width: number; height: number; name: string }

export interface Session {
  step: StepId;
  image: PhotoInfo | null;
  corners: Corners | null;
  /** The page's edges are curves through their bend points (a curled page), not straight lines. */
  curved: boolean;
  bends: Bends;
}

export function newSession(): Session {
  return { step: 'import', image: null, corners: null, curved: false, bends: straightBends() };
}

const isPoint = (value: unknown) => typeof value === 'object' && value !== null
  && Number.isFinite((value as { x: unknown }).x) && Number.isFinite((value as { y: unknown }).y);
const isEdgePoint = (value: unknown) => typeof value === 'object' && value !== null
  && Number.isFinite((value as { along: unknown }).along) && Number.isFinite((value as { across: unknown }).across);

const isPhoto = (value: unknown) => {
  const photo = value as Partial<PhotoInfo> | null;
  return typeof photo === 'object' && photo !== null && typeof photo.dataUrl === 'string' && photo.dataUrl.startsWith('data:image/')
    && Number.isFinite(photo.width) && Number.isFinite(photo.height) && typeof photo.name === 'string';
};

/** A session as saved by any version of the app, brought up to date. Unknown keys are dropped; parts that don't make sense are reset. */
export function migrateSession(saved: unknown): Session {
  const session = newSession();
  if (typeof saved !== 'object' || saved === null) return session;
  const old = saved as Record<keyof Session, unknown>;
  if (isStepId(old.step)) session.step = old.step;
  if (isPhoto(old.image)) session.image = old.image as PhotoInfo;
  const corners = old.corners as Partial<Corners> | null;
  if (session.image && corners && CORNER_KEYS.every((key) => isPoint(corners[key]))) session.corners = corners as Corners;
  if (typeof old.curved === 'boolean') session.curved = old.curved;
  const bends = old.bends as Partial<Bends> | null;
  if (bends && EDGE_KEYS.every((edge) => Array.isArray(bends[edge]) && bends[edge]!.length === 2 && bends[edge]!.every(isEdgePoint))) {
    session.bends = bends as Bends;
  }
  return session;
}

export const session: Session = reactive(newSession());

/** Replace the whole session (a new photo, or one loaded from storage). */
export function replaceSession(next: Session) {
  Object.assign(session, next);
}
