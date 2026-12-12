import { describe, expect, it } from 'vitest';
import { straightBends } from '../../src/domain/curves';
import { migrateSession, newSession } from '../../src/state/session';
import { DEFAULT_SETTINGS, migrateSettings } from '../../src/state/settings';

describe('migrateSettings', () => {
  it('gives the defaults for nothing saved, or something that is not settings', () => {
    expect(migrateSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings('dark')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps values of the right kind and drops the rest', () => {
    const settings = migrateSettings({
      theme: 'dark', showGrid: false, xUnit: 'cm-1', sidebarWidth: 'wide',
      output: { marginX: 12, marginY: 500, aspect: 'iso', format: 'gif', marginContent: 'fill', fill: 'red', quality: 0.8 },
    });
    expect(settings.theme).toBe('dark');
    expect(settings.showGrid).toBe(false);
    expect(settings).not.toHaveProperty('xUnit');
    expect(settings.sidebarWidth).toBe(DEFAULT_SETTINGS.sidebarWidth);
    expect(settings.output).toMatchObject({ marginX: 12, marginY: 0, aspect: 'iso', format: 'png', marginContent: 'fill', fill: '#ffffff', quality: 0.8 });
  });

  it('never shares objects with the defaults', () => {
    migrateSettings({}).output.marginX = 50;
    expect(DEFAULT_SETTINGS.output.marginX).toBe(0);
  });
});

describe('migrateSession', () => {
  const image = { dataUrl: 'data:image/png;base64,AAAA', width: 100, height: 80, name: 'page' };
  const corners = { tl: { x: 1, y: 1 }, tr: { x: 90, y: 2 }, br: { x: 91, y: 70 }, bl: { x: 2, y: 71 } };

  it('keeps a whole saved session', () => {
    const bends = straightBends();
    bends.top[0].across = 0.05;
    const saved = { step: 'export', image, corners, curved: true, bends };
    expect(migrateSession(saved)).toEqual(saved);
  });

  it('resets what does not make sense, and drops unknown keys', () => {
    const session = migrateSession({
      step: 'peaks', image, corners: { ...corners, br: { x: 'a', y: 1 } }, curved: 'yes',
      bends: { top: [{ along: 0.3, across: 0 }] }, points: [],
    });
    expect(session).toEqual({ ...newSession(), image });
  });

  it('drops corners without a photo, and a photo that is not an image', () => {
    expect(migrateSession({ corners }).corners).toBeNull();
    expect(migrateSession({ image: { ...image, dataUrl: 'javascript:alert(1)' }, corners })).toEqual(newSession());
    expect(migrateSession(null)).toEqual(newSession());
  });
});
