import { describe, expect, it, vi } from 'vitest';
import { startPopup } from './popup-start';

describe('startPopup', () => {
  it('resolves mail when isMail is true and skips the page start', async () => {
    const startPage = vi.fn();
    const mode = await startPopup({
      isMail: () => Promise.resolve(true),
      startPage,
    });
    expect(mode).toBe('mail');
    expect(startPage).toHaveBeenCalledTimes(0);
  });

  it('resolves page and starts the page once when isMail is false', async () => {
    const startPage = vi.fn();
    const mode = await startPopup({
      isMail: () => Promise.resolve(false),
      startPage,
    });
    expect(mode).toBe('page');
    expect(startPage).toHaveBeenCalledTimes(1);
  });

  it('resolves page and starts the page once when isMail rejects', async () => {
    const startPage = vi.fn();
    const mode = await startPopup({
      isMail: () => Promise.reject(new Error('boom')),
      startPage,
    });
    expect(mode).toBe('page');
    expect(startPage).toHaveBeenCalledTimes(1);
  });

  it('does not start the page before isMail settles', async () => {
    const startPage = vi.fn();
    let settle!: (value: boolean) => void;
    const pending = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    const done = startPopup({ isMail: () => pending, startPage });
    await Promise.resolve();
    expect(startPage).toHaveBeenCalledTimes(0);
    settle(false);
    await done;
    expect(startPage).toHaveBeenCalledTimes(1);
  });
});
