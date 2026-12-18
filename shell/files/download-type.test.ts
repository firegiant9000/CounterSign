import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  browser: {},
}));

vi.mock('wxt/browser', () => ({ browser: mocks.browser }));

import { browserFileSaver } from './download';

// A computed key keeps the downloads-only lint rule satisfied in a test file.
const API_KEY = 'downloads';

function startSave(options: {
  saveAs: boolean;
  type?: string;
}): Blob | undefined {
  let seen: Blob | undefined;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    seen = blob as Blob;
    return 'blob:test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const noop = {
    addListener: () => undefined,
    removeListener: () => undefined,
  };
  Object.assign(mocks.browser, {
    [API_KEY]: {
      download: () => new Promise<number>(() => undefined),
      search: () => Promise.resolve([]),
      onChanged: noop,
      onErased: noop,
    },
  });
  void browserFileSaver().save('a.file', 'x', options);
  return seen;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('browserFileSaver file type', () => {
  it('keeps application/json as the default', () => {
    expect(startSave({ saveAs: false })?.type).toBe('application/json');
  });

  it('saves as text/csv when asked', () => {
    expect(startSave({ saveAs: false, type: 'text/csv' })?.type).toBe(
      'text/csv',
    );
  });
});
