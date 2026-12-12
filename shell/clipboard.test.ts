import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from './clipboard';

const COPY_FAILED = 'Could not copy.';

// Resolves to the rejection reason. Fails the test if the promise resolves.
async function rejectionOf(promise: Promise<void>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected copyText to reject');
}

function expectCopyFailed(error: unknown) {
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toBe(COPY_FAILED);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('copyText', () => {
  it('calls writeText once with the exact text, synchronously', () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    void copyText('line one\nline two');

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('line one\nline two');
  });

  it('resolves when the write succeeds', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await expect(copyText('hello')).resolves.toBeUndefined();
  });

  it('rejects with Could not copy. when navigator.clipboard is missing', async () => {
    vi.stubGlobal('navigator', {});

    const error = await rejectionOf(copyText('hello'));

    expectCopyFailed(error);
  });

  it('rejects with Could not copy. when navigator is undefined', async () => {
    vi.stubGlobal('navigator', undefined);

    const error = await rejectionOf(copyText('hello'));

    expectCopyFailed(error);
  });

  it('rejects with Could not copy. and not the raw error when writeText rejects', async () => {
    const raw = new Error('NotAllowedError: denied');
    const writeText = vi.fn(() => Promise.reject(raw));
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const error = await rejectionOf(copyText('hello'));

    expectCopyFailed(error);
    expect(error).not.toBe(raw);
  });

  it('rejects with Could not copy. when writeText throws synchronously', async () => {
    const writeText = vi.fn(() => {
      throw new Error('boom');
    });
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const error = await rejectionOf(copyText('hello'));

    expectCopyFailed(error);
  });
});
