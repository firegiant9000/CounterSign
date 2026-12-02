import { describe, expect, it, vi } from 'vitest';
import type { MailReading } from '../../core/src/mail/reading';
import {
  createMailController,
  type MailInjector,
  type MailState,
} from './controller';
import type { LocateOutcome, ReadOutcome } from './inject';

const GMAIL = 'https://mail.google.com/mail/u/0/';
const READING: MailReading = {
  client: 'gmail',
  source: 'message',
  subject: 'Engineer role',
};

function fake(
  locate: () => Promise<LocateOutcome> = () =>
    Promise.resolve({ ok: true, tabId: 7, url: GMAIL }),
  read: (tabId: number) => Promise<ReadOutcome> = () =>
    Promise.resolve({ ok: true, reading: READING }),
) {
  const locateFn = vi.fn(locate);
  const readFn = vi.fn(read);
  const injector: MailInjector = { locate: locateFn, read: readFn };
  return { injector, locateFn, readFn };
}

function located(url: string) {
  return fake(() => Promise.resolve({ ok: true, tabId: 7, url }));
}

describe('start', () => {
  it('begins in locating', () => {
    const { injector } = fake();
    expect(createMailController({ injector }).state()).toEqual({
      status: 'locating',
    });
  });

  it('goes idle on a Gmail tab without reading', async () => {
    const { injector, readFn } = fake();
    const c = createMailController({ injector });
    expect(await c.start()).toBe(true);
    expect(c.state()).toEqual({ status: 'idle' });
    expect(readFn).toHaveBeenCalledTimes(0);
  });

  it('is not_mail on another host and never reads', async () => {
    const { injector, readFn } = located('https://jobs.example.com/');
    const c = createMailController({ injector });
    expect(await c.start()).toBe(false);
    expect(c.state()).toEqual({ status: 'not_mail' });
    await c.readMail();
    expect(readFn).toHaveBeenCalledTimes(0);
  });

  it('is not_mail on an empty url and never reads', async () => {
    const { injector, readFn } = located('');
    const c = createMailController({ injector });
    expect(await c.start()).toBe(false);
    expect(c.state()).toEqual({ status: 'not_mail' });
    await c.readMail();
    expect(readFn).toHaveBeenCalledTimes(0);
  });

  it('is not_mail when locate fails', async () => {
    const { injector } = fake(() => Promise.resolve({ ok: false }));
    const c = createMailController({ injector });
    expect(await c.start()).toBe(false);
    expect(c.state()).toEqual({ status: 'not_mail' });
  });

  it('is not_mail when locate rejects', async () => {
    const { injector } = fake(() => Promise.reject(new Error('no')));
    const c = createMailController({ injector });
    expect(await c.start()).toBe(false);
    expect(c.state()).toEqual({ status: 'not_mail' });
  });

  it('answers a second start without locating again', async () => {
    const { injector, locateFn } = fake();
    const c = createMailController({ injector });
    const [a, b] = await Promise.all([c.start(), c.start()]);
    expect(a).toBe(true);
    expect(b).toBe(true);
    expect(await c.start()).toBe(true);
    expect(locateFn).toHaveBeenCalledTimes(1);
  });
});

describe('readMail', () => {
  it('reads with the located tab id and shows reading meanwhile', async () => {
    let resolve!: (o: ReadOutcome) => void;
    const { injector, readFn } = fake(undefined, () => {
      return new Promise<ReadOutcome>((r) => {
        resolve = r;
      });
    });
    const c = createMailController({ injector });
    await c.start();
    const pending = c.readMail();
    expect(c.state()).toEqual({ status: 'reading' });
    resolve({ ok: true, reading: READING });
    await pending;
    expect(c.state()).toEqual({ status: 'read', reading: READING });
    expect(readFn).toHaveBeenCalledTimes(1);
    expect(readFn).toHaveBeenCalledWith(7);
  });

  it('reads once when called twice without awaiting', async () => {
    const { injector, readFn } = fake();
    const c = createMailController({ injector });
    await c.start();
    await Promise.all([c.readMail(), c.readMail()]);
    expect(readFn).toHaveBeenCalledTimes(1);
  });

  it('is unreadable when the source is none', async () => {
    const { injector } = fake(undefined, () =>
      Promise.resolve({
        ok: true,
        reading: { client: 'gmail', source: 'none' },
      }),
    );
    const c = createMailController({ injector });
    await c.start();
    await c.readMail();
    expect(c.state()).toEqual({ status: 'unreadable' });
  });

  it('is unreadable when read fails', async () => {
    const { injector } = fake(undefined, () => Promise.resolve({ ok: false }));
    const c = createMailController({ injector });
    await c.start();
    await c.readMail();
    expect(c.state()).toEqual({ status: 'unreadable' });
  });

  it('is unreadable when read rejects', async () => {
    const { injector } = fake(undefined, () => Promise.reject(new Error('x')));
    const c = createMailController({ injector });
    await c.start();
    await c.readMail();
    expect(c.state()).toEqual({ status: 'unreadable' });
  });

  it('reads again from read and from unreadable', async () => {
    const outcomes: ReadOutcome[] = [
      { ok: true, reading: READING },
      { ok: false },
      { ok: true, reading: READING },
    ];
    const { injector, readFn } = fake(undefined, () =>
      Promise.resolve(outcomes.shift() ?? { ok: false }),
    );
    const c = createMailController({ injector });
    await c.start();
    await c.readMail();
    expect(c.state().status).toBe('read');
    await c.readMail();
    expect(c.state().status).toBe('unreadable');
    await c.readMail();
    expect(c.state().status).toBe('read');
    expect(readFn).toHaveBeenCalledTimes(3);
  });

  it('does nothing while locating', async () => {
    const { injector, readFn } = fake(
      () => new Promise<LocateOutcome>(() => {}),
    );
    const c = createMailController({ injector });
    void c.start();
    await c.readMail();
    expect(c.state()).toEqual({ status: 'locating' });
    expect(readFn).toHaveBeenCalledTimes(0);
  });

  it('does nothing in not_mail', async () => {
    const { injector, readFn } = located('https://jobs.example.com/');
    const c = createMailController({ injector });
    await c.start();
    await c.readMail();
    expect(c.state()).toEqual({ status: 'not_mail' });
    expect(readFn).toHaveBeenCalledTimes(0);
  });
});

describe('listeners', () => {
  it('a throwing listener does not stop others or stick on reading', async () => {
    const { injector } = fake();
    const c = createMailController({ injector });
    const seen: MailState[] = [];
    c.subscribe(() => {
      throw new Error('boom');
    });
    c.subscribe((s) => seen.push(s));
    await c.start();
    await c.readMail();
    expect(c.state().status).toBe('read');
    expect(seen.map((s) => s.status)).toEqual(['idle', 'reading', 'read']);
  });

  it('unsubscribe stops notifications', async () => {
    const { injector } = fake();
    const c = createMailController({ injector });
    const listener = vi.fn();
    const off = c.subscribe(listener);
    off();
    await c.start();
    expect(listener).not.toHaveBeenCalled();
  });
});
