import { mailClientFor, type MailReading } from '../../core/src/mail/reading';
import {
  locateTab,
  readMailPage,
  type LocateOutcome,
  type ReadOutcome,
} from './inject';

export interface MailInjector {
  locate(): Promise<LocateOutcome>;
  read(tabId: number): Promise<ReadOutcome>;
}

export type MailState =
  | { status: 'locating' }
  | { status: 'not_mail' }
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'read'; reading: MailReading }
  | { status: 'unreadable' };

export interface MailController {
  state(): MailState;
  subscribe(listener: (state: MailState) => void): () => void;
  /** Locates the tab. Resolves true on a Gmail tab. Never reads. */
  start(): Promise<boolean>;
  /** The only caller of injector.read. */
  readMail(): Promise<void>;
}

export function createMailController(
  options: { injector?: MailInjector } = {},
): MailController {
  const injector: MailInjector = options.injector ?? {
    locate: () => locateTab(),
    read: (tabId) => readMailPage(tabId),
  };

  let state: MailState = { status: 'locating' };
  // Only a tab id that passed the Gmail gate is ever stored here.
  let gmailTabId: number | undefined;
  let starting: Promise<boolean> | undefined;
  const listeners = new Set<(state: MailState) => void>();

  function set(next: MailState): void {
    state = next;
    for (const listener of [...listeners]) {
      // A throwing listener must not stop the others or leave the state
      // stuck at reading.
      try {
        listener(state);
      } catch {
        // Ignored on purpose.
      }
    }
  }

  async function locate(): Promise<boolean> {
    let outcome: LocateOutcome;
    try {
      outcome = await injector.locate();
    } catch {
      set({ status: 'not_mail' });
      return false;
    }
    if (!outcome.ok || mailClientFor(outcome.url) !== 'gmail') {
      set({ status: 'not_mail' });
      return false;
    }
    gmailTabId = outcome.tabId;
    set({ status: 'idle' });
    return true;
  }

  function start(): Promise<boolean> {
    starting ??= locate();
    return starting;
  }

  async function readMail(): Promise<void> {
    if (
      gmailTabId === undefined ||
      (state.status !== 'idle' &&
        state.status !== 'read' &&
        state.status !== 'unreadable')
    ) {
      return;
    }
    const tabId = gmailTabId;
    // Set reading before the first await so a second click is refused.
    set({ status: 'reading' });

    let outcome: ReadOutcome;
    try {
      outcome = await injector.read(tabId);
    } catch {
      outcome = { ok: false };
    }
    if (!outcome.ok || outcome.reading.source === 'none') {
      set({ status: 'unreadable' });
      return;
    }
    set({ status: 'read', reading: outcome.reading });
  }

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    readMail,
  };
}
