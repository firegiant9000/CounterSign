import { browser } from 'wxt/browser';
import { toMailReading, type MailReading } from '../../core/src/mail/reading';

export const MAIL_TIMEOUT_MS = 5_000;

export interface MailApi {
  activeTab(): Promise<{ id?: number; url?: string } | undefined>;
  read(tabId: number): Promise<unknown>;
}

export const browserMailApi: MailApi = {
  async activeTab() {
    const tabs = await browser.tabs.query({
      active: true,
      currentWindow: true,
    });
    return tabs[0];
  },
  async read(tabId) {
    const results = await browser.scripting.executeScript({
      target: { tabId },
      files: ['/mail.js'],
    });
    return results[0]?.result;
  },
};

export type LocateOutcome =
  { ok: true; tabId: number; url: string } | { ok: false };

export type ReadOutcome = { ok: true; reading: MailReading } | { ok: false };

const TIMED_OUT = Symbol('timed out');

/** Resolves with the call's value, or undefined on rejection or timeout. */
async function raced(call: () => Promise<unknown>): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => {
        resolve(TIMED_OUT);
      }, MAIL_TIMEOUT_MS);
    });
    const result = await Promise.race([call(), timeout]);
    return result === TIMED_OUT ? undefined : result;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export async function locateTab(
  api: MailApi = browserMailApi,
): Promise<LocateOutcome> {
  let tab: { id?: number; url?: string } | undefined;
  try {
    tab = await api.activeTab();
  } catch {
    return { ok: false };
  }
  if (typeof tab?.id !== 'number' || typeof tab.url !== 'string') {
    return { ok: false };
  }
  return { ok: true, tabId: tab.id, url: tab.url.trim() };
}

export async function readMailPage(
  tabId: number,
  api: MailApi = browserMailApi,
): Promise<ReadOutcome> {
  const reading = toMailReading(await raced(() => api.read(tabId)));
  return reading ? { ok: true, reading } : { ok: false };
}
