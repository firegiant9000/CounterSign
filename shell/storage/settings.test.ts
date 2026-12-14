import { describe, expect, it } from 'vitest';
import {
  loadSettings,
  saveSettings,
  SETTINGS_KEY,
  type KeyValueArea,
} from './settings';

function fakeArea(initial?: unknown): KeyValueArea & {
  map: Map<string, unknown>;
  sets: Array<[string, unknown]>;
} {
  const map = new Map<string, unknown>();
  if (initial !== undefined) map.set(SETTINGS_KEY, initial);
  const sets: Array<[string, unknown]> = [];
  return {
    map,
    sets,
    get: (key) => Promise.resolve(map.get(key)),
    set: (key, value) => {
      sets.push([key, value]);
      map.set(key, value);
      return Promise.resolve();
    },
  };
}

describe('loadSettings', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an array', [1, 2]],
    ['a string', 'text'],
    ['a number', 42],
  ])('returns {} when the stored value is %s', async (_name, stored) => {
    const area = fakeArea();
    area.map.set(SETTINGS_KEY, stored);
    expect(await loadSettings(area)).toEqual({});
  });

  it('returns the stored object as-is', async () => {
    const stored = { statusLabels: { applied: 'Sent' } };
    expect(await loadSettings(fakeArea(stored))).toBe(stored);
  });
});

describe('saveSettings', () => {
  it('writes once under the settings key and loadSettings reads it back', async () => {
    const area = fakeArea();
    const settings = { statusLabels: { applied: 'Sent' } };
    await saveSettings(area, settings);
    expect(area.sets).toEqual([[SETTINGS_KEY, settings]]);
    expect(SETTINGS_KEY).toBe('settings');
    expect(await loadSettings(area)).toEqual(settings);
  });
});
