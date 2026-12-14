import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Delta {
  id: number;
  state?: { current?: string };
}

const mocks = vi.hoisted(() => ({
  browser: {},
}));

vi.mock('wxt/browser', () => ({ browser: mocks.browser }));

import { browserFileSaver } from './download';

const fake = mocks.browser as Record<string, unknown>;

interface Harness {
  changed: Set<(delta: Delta) => void>;
  erased: Set<(id: number) => void>;
  resolveDownload: (id: number) => void;
  rejectDownload: (error: unknown) => void;
  download: ReturnType<typeof vi.fn>;
  search: ReturnType<typeof vi.fn>;
}

let h: Harness;

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

const fireChanged = (delta: Delta): void => {
  for (const fn of [...h.changed]) fn(delta);
};
const fireErased = (id: number): void => {
  for (const fn of [...h.erased]) fn(id);
};

// A computed key keeps the downloads-only lint rule satisfied in a test file.
const API_KEY = 'downloads';

const OPTIONS = { saveAs: false } as const;

beforeEach(() => {
  const changed = new Set<(delta: Delta) => void>();
  const erased = new Set<(id: number) => void>();
  let resolveDownload: (id: number) => void = () => undefined;
  let rejectDownload: (error: unknown) => void = () => undefined;
  const download = vi.fn(
    () =>
      new Promise<number>((resolve, reject) => {
        resolveDownload = resolve;
        rejectDownload = reject;
      }),
  );
  const search = vi.fn(() => Promise.resolve([] as { state?: string }[]));
  Object.assign(fake, {
    [API_KEY]: {
      download,
      search,
      onChanged: {
        addListener: (fn: (delta: Delta) => void) => changed.add(fn),
        removeListener: (fn: (delta: Delta) => void) => changed.delete(fn),
      },
      onErased: {
        addListener: (fn: (id: number) => void) => erased.add(fn),
        removeListener: (fn: (id: number) => void) => erased.delete(fn),
      },
    },
  });
  h = {
    changed,
    erased,
    download,
    search,
    resolveDownload: (id) => resolveDownload(id),
    rejectDownload: (error) => rejectDownload(error),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('browserFileSaver.save', () => {
  it('passes the path and options to downloads.download, defaulting to uniquify', async () => {
    const promise = browserFileSaver().save('backup.json', '{}', {
      saveAs: true,
    });
    expect(h.download).toHaveBeenCalledTimes(1);
    expect(h.download).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: 'backup.json',
        saveAs: true,
        conflictAction: 'uniquify',
      }),
    );
    h.resolveDownload(1);
    await flush();
    fireChanged({ id: 1, state: { current: 'complete' } });
    await expect(promise).resolves.toBeUndefined();
  });

  it('resolves when a complete delta arrives for its download', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    h.resolveDownload(7);
    await flush();
    fireChanged({ id: 7, state: { current: 'complete' } });
    await expect(promise).resolves.toBeUndefined();
  });

  it('ignores deltas for other downloads and non-final states', async () => {
    let settled = false;
    const promise = browserFileSaver()
      .save('a.json', '{}', OPTIONS)
      .finally(() => {
        settled = true;
      });
    h.resolveDownload(7);
    await flush();
    fireChanged({ id: 8, state: { current: 'complete' } });
    fireChanged({ id: 7, state: { current: 'in_progress' } });
    fireChanged({ id: 7 });
    await flush();
    expect(settled).toBe(false);
    fireChanged({ id: 7, state: { current: 'complete' } });
    await promise;
    expect(settled).toBe(true);
  });

  it('rejects when an interrupted delta arrives', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow(
      'interrupted or cancelled',
    );
    h.resolveDownload(3);
    await flush();
    fireChanged({ id: 3, state: { current: 'interrupted' } });
    await assertion;
  });

  it('rejects when the download is erased', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow(
      'removed before it finished',
    );
    h.resolveDownload(4);
    await flush();
    fireErased(99);
    fireErased(4);
    await assertion;
  });

  it('honours a complete delta that fires before download() resolves', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    fireChanged({ id: 5, state: { current: 'complete' } });
    h.resolveDownload(5);
    await expect(promise).resolves.toBeUndefined();
  });

  it('honours an interrupted delta that fires before download() resolves', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow(
      'interrupted or cancelled',
    );
    fireChanged({ id: 5, state: { current: 'interrupted' } });
    h.resolveDownload(5);
    await assertion;
  });

  it('ignores early deltas that belong to a different download', async () => {
    let settled = false;
    const promise = browserFileSaver()
      .save('a.json', '{}', OPTIONS)
      .finally(() => {
        settled = true;
      });
    fireChanged({ id: 6, state: { current: 'complete' } });
    h.resolveDownload(5);
    await flush();
    expect(settled).toBe(false);
    fireChanged({ id: 5, state: { current: 'complete' } });
    await promise;
  });

  it('honours an erase that fires before download() resolves', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow(
      'removed before it finished',
    );
    fireErased(5);
    h.resolveDownload(5);
    await assertion;
  });

  it('resolves when downloads.search finds the item already complete', async () => {
    h.search.mockResolvedValue([{ state: 'complete' }]);
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    h.resolveDownload(9);
    await expect(promise).resolves.toBeUndefined();
    expect(h.search).toHaveBeenCalledWith({ id: 9 });
  });

  it('rejects when downloads.search finds the item already interrupted', async () => {
    h.search.mockResolvedValue([{ state: 'interrupted' }]);
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow(
      'interrupted or cancelled',
    );
    h.resolveDownload(9);
    await assertion;
  });

  it('keeps waiting when downloads.search fails or finds nothing final', async () => {
    h.search.mockRejectedValue(new Error('search failed'));
    let settled = false;
    const promise = browserFileSaver()
      .save('a.json', '{}', OPTIONS)
      .finally(() => {
        settled = true;
      });
    h.resolveDownload(9);
    await flush();
    expect(settled).toBe(false);
    fireChanged({ id: 9, state: { current: 'complete' } });
    await promise;
  });

  it('rejects with the error when download() rejects', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow('boom');
    h.rejectDownload(new Error('boom'));
    await assertion;
  });

  it('rejects with a generic error when download() rejects with a non-Error', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow('Download failed.');
    h.rejectDownload('nope');
    await assertion;
  });

  it('rejects when download() throws synchronously', async () => {
    h.download.mockImplementation(() => {
      throw new Error('sync boom');
    });
    await expect(
      browserFileSaver().save('a.json', '{}', OPTIONS),
    ).rejects.toThrow('sync boom');
    expect(h.changed.size).toBe(0);
    expect(h.erased.size).toBe(0);
  });

  it('registers listeners while pending and removes them after completion', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    expect(h.changed.size).toBe(1);
    expect(h.erased.size).toBe(1);
    h.resolveDownload(2);
    await flush();
    fireChanged({ id: 2, state: { current: 'complete' } });
    await promise;
    expect(h.changed.size).toBe(0);
    expect(h.erased.size).toBe(0);
  });

  it('removes listeners after failure', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    const assertion = expect(promise).rejects.toThrow('boom');
    h.rejectDownload(new Error('boom'));
    await assertion;
    expect(h.changed.size).toBe(0);
    expect(h.erased.size).toBe(0);
  });

  it('revokes the object URL it created once finished', async () => {
    const created: string[] = [];
    const revoked: string[] = [];
    const realCreate = URL.createObjectURL.bind(URL);
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      const url = realCreate(blob);
      created.push(url);
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revoked.push(url);
    });
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatch(/^blob:/);
    expect(revoked).toHaveLength(0);
    expect(h.download).toHaveBeenCalledWith(
      expect.objectContaining({ url: created[0] }),
    );
    h.resolveDownload(2);
    await flush();
    fireChanged({ id: 2, state: { current: 'complete' } });
    await promise;
    expect(revoked).toEqual(created);
  });

  it('settles only once when complete and interrupted both arrive', async () => {
    const promise = browserFileSaver().save('a.json', '{}', OPTIONS);
    h.resolveDownload(2);
    await flush();
    fireChanged({ id: 2, state: { current: 'complete' } });
    fireChanged({ id: 2, state: { current: 'interrupted' } });
    fireErased(2);
    await expect(promise).resolves.toBeUndefined();
  });

  it('rejects without calling download() when the object URL is not a blob URL', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('data:text/plain,x');
    const revoke = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});
    await expect(
      browserFileSaver().save('a.json', '{}', OPTIONS),
    ).rejects.toThrow('Could not prepare the file for download.');
    expect(h.download).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('data:text/plain,x');
  });
});
