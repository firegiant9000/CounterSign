import { describe, expect, it } from 'vitest';
import { fixedDeps } from '../../testing/fixed-deps';
import { voidStatusEventOps } from '../application-ops';
import type { WriteOp } from '../repository';
import { emptySnapshot } from '../schema';
import { currentStatus } from '../status';
import type { StatusKey } from '../status';
import type { Snapshot, StatusEvent } from '../types';
import {
  canMark,
  dateBeforeCurrent,
  markFromMailOps,
  mailSuggestion,
} from './suggest';

const APP = 'app-1';

function ev(
  id: string,
  status: unknown,
  on: string,
  extra: Record<string, unknown> = {},
): StatusEvent {
  return {
    id,
    createdAt: `${on}T09:00:00.000Z`,
    applicationId: APP,
    status,
    occurredOn: on,
    ...extra,
  } as unknown as StatusEvent;
}

function snap(events: StatusEvent[] = [], withApp = true): Snapshot {
  const s = emptySnapshot();
  if (withApp)
    s.applications.push({ id: APP, createdAt: '2026-11-01T09:00:00.000Z' });
  s.statusEvents.push(...events);
  return s;
}

function withCurrent(status: unknown): Snapshot {
  return snap(status === undefined ? [] : [ev('e1', status, '2026-11-10')]);
}

function applyOps(s: Snapshot, ops: WriteOp[]): void {
  for (const op of ops) {
    if (op.kind === 'put' && op.store === 'statusEvents') {
      const rec = op.record;
      const i = s.statusEvents.findIndex((e) => e.id === rec.id);
      if (i >= 0) s.statusEvents[i] = rec;
      else s.statusEvents.push(rec);
    }
  }
}

describe('mailSuggestion table', () => {
  type Row = [StatusKey | undefined, unknown, StatusKey | undefined, string];
  const rows: Row[] = [
    ['rejected', 'applied', 'rejected', 'suggested'],
    ['rejected', undefined, 'rejected', 'suggested'],
    ['rejected', 'no_response', 'rejected', 'suggested'],
    ['position_closed', 'interview', 'position_closed', 'suggested'],
    ['rejected', 'rejected', undefined, 'same'],
    ['rejected', 'withdrawn', undefined, 'closed'],
    ['rejected', 'accepted', undefined, 'closed'],
    ['rejected', 'position_closed', undefined, 'closed'],
    ['interview', 'applied', 'interview', 'suggested'],
    ['applied', undefined, 'applied', 'suggested'],
    ['applied', 'interested', 'applied', 'suggested'],
    ['interview', 'interview', undefined, 'same'],
    ['applied', 'interview', undefined, 'behind'],
    ['interview', 'rejected', undefined, 'closed'],
    ['offer', 'on_hold', 'offer', 'suggested'],
    ['offer', 7, 'offer', 'suggested'],
    [undefined, 'applied', undefined, 'no_verdict'],
  ];
  for (const [verdict, current, preset, reason] of rows) {
    it(`${verdict ?? 'none'} vs ${typeof current === 'string' || typeof current === 'number' ? String(current) : 'none'} -> ${reason}`, () => {
      const out = mailSuggestion(
        withCurrent(current),
        APP,
        verdict ? { status: verdict, phrase: 'x' } : undefined,
        undefined,
        '2026-11-27',
      );
      expect(out.missing).toBe(false);
      expect(out.preset).toBe(preset);
      expect(out.reason).toBe(reason);
      if (current !== undefined) {
        expect(out.current?.status).toBe(current);
      }
    });
  }

  it('uses the mail date when given, else today', () => {
    const v = { status: 'rejected' as const, phrase: 'x' };
    expect(
      mailSuggestion(snap(), APP, v, '2026-11-20', '2026-11-27').date,
    ).toBe('2026-11-20');
    expect(mailSuggestion(snap(), APP, v, undefined, '2026-11-27').date).toBe(
      '2026-11-27',
    );
  });

  it('reports a missing application', () => {
    const out = mailSuggestion(
      snap([], false),
      APP,
      { status: 'rejected', phrase: 'x' },
      '2026-11-20',
      '2026-11-27',
    );
    expect(out).toEqual({
      missing: true,
      reason: 'no_verdict',
      date: '2026-11-27',
    });
  });

  it('ignores a voided event', () => {
    const s = snap([
      ev('e1', 'applied', '2026-11-10'),
      ev('e2', 'rejected', '2026-11-12', {
        voidedAt: '2026-11-13T00:00:00.000Z',
      }),
    ]);
    const out = mailSuggestion(
      s,
      APP,
      { status: 'rejected', phrase: 'x' },
      undefined,
      '2026-11-27',
    );
    expect(out.current?.id).toBe('e1');
    expect(out.reason).toBe('suggested');
  });

  it('survives malformed restored events', () => {
    const s = snap([
      ev('e1', 'applied', '2026-11-10'),
      {
        id: 'bad1',
        createdAt: '2026-11-20T00:00:00.000Z',
        status: 'offer',
      },
      ev('bad2', 'offer', '2026-11-21', { source: 7 }),
      {
        id: 'bad3',
        applicationId: APP,
        createdAt: 5,
        status: 'offer',
      } as unknown as StatusEvent,
      {
        applicationId: APP,
        createdAt: '2026-11-22T00:00:00.000Z',
      } as unknown as StatusEvent,
    ]);
    const run = () =>
      mailSuggestion(
        s,
        APP,
        { status: 'rejected', phrase: 'x' },
        undefined,
        '2026-11-27',
      );
    expect(run).not.toThrow();
    const out = run();
    expect(out.current?.id).toBe('bad2');
    expect(out.reason).toBe('suggested');
    expect(out.preset).toBe('rejected');
  });
});

describe('dateBeforeCurrent', () => {
  const cur = ev('e1', 'applied', '2026-11-25');
  it('is true for an earlier date', () => {
    expect(dateBeforeCurrent(cur, '2026-11-20')).toBe(true);
  });
  it('is false for the same date, no current, or blank', () => {
    expect(dateBeforeCurrent(cur, '2026-11-25')).toBe(false);
    expect(dateBeforeCurrent(undefined, '2026-11-20')).toBe(false);
    expect(dateBeforeCurrent(cur, '')).toBe(false);
  });
});

describe('canMark', () => {
  const cur = ev('e1', 'applied', '2026-11-25');
  it('is false for no status, the same status, or a bad date', () => {
    expect(canMark(cur, undefined, '2026-11-27')).toBe(false);
    expect(canMark(cur, 'applied', '2026-11-27')).toBe(false);
    expect(canMark(cur, 'rejected', '')).toBe(false);
    expect(canMark(cur, 'rejected', '2026-13-40')).toBe(false);
  });
  it('is true for a new status with a valid date, or with no current', () => {
    expect(canMark(cur, 'rejected', '2026-11-27')).toBe(true);
    expect(canMark(undefined, 'applied', '2026-11-27')).toBe(true);
  });
});

describe('markFromMailOps', () => {
  it('writes one email status event and returns its id', () => {
    const s = snap([ev('e1', 'applied', '2026-11-10')]);
    const out = markFromMailOps(
      s,
      APP,
      { status: 'rejected', occurredOn: '2026-11-27' },
      fixedDeps(),
    );
    expect(out.missing).toBe(false);
    expect(out.ops).toHaveLength(1);
    const op = out.ops[0];
    expect(op?.kind).toBe('put');
    const rec = (op as { record: StatusEvent }).record;
    expect(rec).toMatchObject({
      applicationId: APP,
      status: 'rejected',
      occurredOn: '2026-11-27',
      source: 'email',
    });
    expect(rec).not.toHaveProperty('note');
    expect(out.eventId).toBe(rec.id);
  });

  it('writes a typed note but not a blank one', () => {
    const s = snap();
    const blank = markFromMailOps(
      s,
      APP,
      { status: 'rejected', occurredOn: '2026-11-27', note: '   ' },
      fixedDeps(),
    );
    expect((blank.ops[0] as { record: StatusEvent }).record).not.toHaveProperty(
      'note',
    );
    const typed = markFromMailOps(
      s,
      APP,
      { status: 'rejected', occurredOn: '2026-11-27', note: 'Said no' },
      fixedDeps(),
    );
    expect((typed.ops[0] as { record: StatusEvent }).record.note).toBe(
      'Said no',
    );
  });

  it('writes nothing when the application is gone', () => {
    const out = markFromMailOps(
      snap([], false),
      APP,
      { status: 'rejected', occurredOn: '2026-11-27' },
      fixedDeps(),
    );
    expect(out).toEqual({ ops: [], missing: true });
  });

  it('writes nothing when the status equals the current one', () => {
    const out = markFromMailOps(
      snap([ev('e1', 'rejected', '2026-11-10')]),
      APP,
      { status: 'rejected', occurredOn: '2026-11-27' },
      fixedDeps(),
    );
    expect(out).toEqual({ ops: [], missing: false });
  });

  it('writes nothing for an invalid date', () => {
    const s = snap([ev('e1', 'applied', '2026-11-10')]);
    for (const occurredOn of ['2026-13-40', '']) {
      expect(
        markFromMailOps(
          s,
          APP,
          { status: 'rejected', occurredOn },
          fixedDeps(),
        ),
      ).toEqual({ ops: [], missing: false });
    }
  });

  it('survives null and non-object entries in applications', () => {
    const s = snap([ev('e1', 'applied', '2026-11-10')]);
    s.applications.unshift(null as never, 7 as never);
    const sug = mailSuggestion(
      s,
      APP,
      { status: 'rejected', phrase: 'x' },
      undefined,
      '2026-11-27',
    );
    expect(sug.missing).toBe(false);
    expect(sug.preset).toBe('rejected');
    const out = markFromMailOps(
      s,
      APP,
      { status: 'rejected', occurredOn: '2026-11-27' },
      fixedDeps(),
    );
    expect(out.missing).toBe(false);
    expect(out.ops).toHaveLength(1);
  });

  it('is undone by voiding the event', () => {
    const s = snap([ev('e1', 'applied', '2026-11-10')]);
    const deps = fixedDeps();
    const out = markFromMailOps(
      s,
      APP,
      { status: 'rejected', occurredOn: '2026-11-27' },
      deps,
    );
    applyOps(s, out.ops);
    expect(currentStatus(s.statusEvents, APP)?.status).toBe('rejected');
    const written = s.statusEvents.find((e) => e.id === out.eventId);
    expect(written).toBeDefined();
    applyOps(s, voidStatusEventOps(written as StatusEvent, deps));
    expect(currentStatus(s.statusEvents, APP)?.status).toBe('applied');
  });
});
