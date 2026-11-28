import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import {
  MAIL_TIMEOUT_MS,
  locateTab,
  readMailPage,
  type MailApi,
} from './inject';

const RAW = {
  client: 'gmail',
  source: 'message',
  senderName: '  Ada Recruiter ',
  senderAddress: 'ada@example.com',
  subject: 'Engineer role',
  sentText: 'Thanks',
  text: 'Hello Ada',
};
const READING = {
  client: 'gmail',
  source: 'message',
  senderName: 'Ada Recruiter',
  senderAddress: 'ada@example.com',
  subject: 'Engineer role',
  sentText: 'Thanks',
  text: 'Hello Ada',
};

function fakeApi(
  tab: { id?: number; url?: string } | undefined,
  read: (tabId: number) => Promise<unknown> = () => Promise.resolve(RAW),
): Pick<MailApi, 'activeTab'> & {
  read: Mock<(tabId: number) => Promise<unknown>>;
} {
  return {
    activeTab: () => Promise.resolve(tab),
    read: vi.fn<(tabId: number) => Promise<unknown>>(read),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('locateTab', () => {
  it('returns the active tab id and its trimmed url', async () => {
    expect(
      await locateTab(
        fakeApi({ id: 4, url: '  https://mail.google.com/mail/  ' }),
      ),
    ).toEqual({ ok: true, tabId: 4, url: 'https://mail.google.com/mail/' });
  });

  it('reports no tab when there is none to use', async () => {
    expect(await locateTab(fakeApi(undefined))).toEqual({ ok: false });
    expect(
      await locateTab(fakeApi({ url: 'https://mail.google.com/' })),
    ).toEqual({ ok: false });
    expect(await locateTab(fakeApi({ id: 4 }))).toEqual({ ok: false });
    const api: MailApi = {
      activeTab: () => Promise.reject(new Error('no window')),
      read: vi.fn(),
    };
    expect(await locateTab(api)).toEqual({ ok: false });
  });
});

describe('readMailPage', () => {
  it('returns the validated reading and reads the given tab', async () => {
    const api = fakeApi({ id: 4 });
    expect(await readMailPage(4, api)).toEqual({
      ok: true,
      reading: READING,
    });
    expect(api.read).toHaveBeenCalledWith(4);
  });

  it('accepts a reading with source none', async () => {
    const api = fakeApi({ id: 4 }, () =>
      Promise.resolve({ client: 'gmail', source: 'none' }),
    );
    expect(await readMailPage(4, api)).toEqual({
      ok: true,
      reading: { client: 'gmail', source: 'none' },
    });
  });

  it('refuses when read rejects', async () => {
    const api = fakeApi({ id: 4 }, () => Promise.reject(new Error('blocked')));
    expect(await readMailPage(4, api)).toEqual({ ok: false });
  });

  it('refuses when read throws synchronously', async () => {
    const api = fakeApi({ id: 4 }, () => {
      throw new Error('sync');
    });
    expect(await readMailPage(4, api)).toEqual({ ok: false });
  });

  it.each([undefined, 'x', { client: 'other', source: 'message' }])(
    'refuses a result that is not a mail reading (%j)',
    async (raw) => {
      const api = fakeApi({ id: 4 }, () => Promise.resolve(raw));
      expect(await readMailPage(4, api)).toEqual({ ok: false });
    },
  );

  it('times out after 5 s and clears the timer', async () => {
    vi.useFakeTimers();
    const api = fakeApi({ id: 4 }, () => new Promise(() => undefined));
    const pending = readMailPage(4, api);
    await vi.advanceTimersByTimeAsync(MAIL_TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the timer when read settles', async () => {
    vi.useFakeTimers();
    await readMailPage(4, fakeApi({ id: 4 }));
    expect(vi.getTimerCount()).toBe(0);
  });
});
