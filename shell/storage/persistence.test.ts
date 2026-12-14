import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPersistence } from './persistence';

function stubStorage(storage: object): void {
  vi.stubGlobal('navigator', { storage });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestPersistence', () => {
  it('returns unknown when navigator.storage is missing', async () => {
    vi.stubGlobal('navigator', {});

    await expect(requestPersistence()).resolves.toBe('unknown');
  });

  it('returns unknown and does not call persist when persisted is missing', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    stubStorage({ persist });

    await expect(requestPersistence()).resolves.toBe('unknown');
    expect(persist).not.toHaveBeenCalled();
  });

  it('skips persist when it is missing and still reports persisted', async () => {
    stubStorage({ persisted: () => Promise.resolve(true) });

    await expect(requestPersistence()).resolves.toBe('persistent');
  });

  it('calls persist once when it exists', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    stubStorage({ persist, persisted: () => Promise.resolve(true) });

    await requestPersistence();

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('returns persistent when persisted resolves true', async () => {
    stubStorage({
      persist: () => Promise.resolve(true),
      persisted: () => Promise.resolve(true),
    });

    await expect(requestPersistence()).resolves.toBe('persistent');
  });

  it('returns best-effort when persisted resolves false after persist was called', async () => {
    const persist = vi.fn(() => Promise.resolve(false));
    stubStorage({ persist, persisted: () => Promise.resolve(false) });

    await expect(requestPersistence()).resolves.toBe('best-effort');
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('returns unknown when persist rejects', async () => {
    stubStorage({
      persist: () => Promise.reject(new Error('denied')),
      persisted: () => Promise.resolve(true),
    });

    await expect(requestPersistence()).resolves.toBe('unknown');
  });

  it('returns unknown when persisted rejects', async () => {
    stubStorage({
      persist: () => Promise.resolve(true),
      persisted: () => Promise.reject(new Error('unavailable')),
    });

    await expect(requestPersistence()).resolves.toBe('unknown');
  });

  it('returns unknown when persisted throws synchronously', async () => {
    stubStorage({
      persisted: () => {
        throw new Error('unavailable');
      },
    });

    await expect(requestPersistence()).resolves.toBe('unknown');
  });
});
