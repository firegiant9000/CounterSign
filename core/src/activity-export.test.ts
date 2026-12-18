import { describe, expect, it } from 'vitest';
import { activityCsv } from './activity-export';
import { emptySnapshot } from './schema';
import type { Snapshot } from './types';

const HEADER = 'date,type,kind,application_id';

// Built from local calendar parts, so the test holds in any time zone.
const local = (m: number, d: number, h: number, min: number): string =>
  new Date(2026, m - 1, d, h, min, 0).toISOString();

function lines(csv: string): string[] {
  return csv.split('\n').filter((l) => l !== '');
}

describe('activityCsv', () => {
  it('gives only the header for an empty snapshot', () => {
    expect(lines(activityCsv(emptySnapshot()))).toEqual([HEADER]);
  });

  it('dates events by the local day, either side of midnight', () => {
    const snap: Snapshot = {
      ...emptySnapshot(),
      statusEvents: [
        {
          id: 's2',
          createdAt: local(3, 11, 0, 1),
          applicationId: 'a1',
          status: 'applied',
        },
        {
          id: 's1',
          createdAt: local(3, 10, 23, 59),
          applicationId: 'a1',
          status: 'applied',
        },
      ],
    };
    expect(lines(activityCsv(snap))).toEqual([
      HEADER,
      '2026-03-10,status,applied,a1',
      '2026-03-11,status,applied,a1',
    ]);
  });

  it('uses occurredOn when present, covers all three kinds, sorted by date', () => {
    const snap: Snapshot = {
      ...emptySnapshot(),
      rounds: [
        {
          id: 'r1',
          createdAt: local(1, 1, 9, 0),
          date: '2026-02-03',
          kind: 'phone_screen',
        },
      ],
      contactEvents: [
        {
          id: 'c1',
          createdAt: local(1, 1, 9, 0),
          occurredOn: '2026-02-02',
          kind: 'replied',
          applicationId: 'a2',
        },
      ],
      statusEvents: [
        {
          id: 's1',
          createdAt: local(1, 1, 9, 0),
          occurredOn: '2026-02-01',
          status: 'applied',
          applicationId: 'a1',
        },
      ],
    };
    const out = lines(activityCsv(snap));
    expect(out).toHaveLength(4);
    expect(out[1]).toBe('2026-02-01,status,applied,a1');
    expect(out[2]).toBe('2026-02-02,contact,replied,a2');
    expect(out[3]).toMatch(/^2026-02-03,round,/);
  });

  it('writes an empty kind for anything that is not a known kind', () => {
    const snap = {
      ...emptySnapshot(),
      statusEvents: [
        {
          id: 's1',
          createdAt: local(3, 10, 9, 0),
          occurredOn: '2026-03-10',
          status: 'PLANTED-FREE-TEXT',
        },
      ],
      contactEvents: [
        {
          id: 'c1',
          createdAt: local(3, 10, 9, 0),
          occurredOn: '2026-03-10',
          kind: 'PLANTED-FREE-TEXT',
        },
      ],
      rounds: [
        {
          id: 'r1',
          createdAt: local(3, 10, 9, 0),
          date: '2026-03-10',
          kind: 'PLANTED-FREE-TEXT',
        },
      ],
    } as unknown as Snapshot;
    const csv = activityCsv(snap);
    expect(csv).not.toContain('PLANTED');
    expect(lines(csv)).toHaveLength(4);
  });

  it('skips a row whose date cannot be computed', () => {
    const snap: Snapshot = {
      ...emptySnapshot(),
      statusEvents: [{ id: 's1', createdAt: 'not a date', status: 'applied' }],
    };
    expect(lines(activityCsv(snap))).toEqual([HEADER]);
  });

  it('leaves voided events out', () => {
    const snap: Snapshot = {
      ...emptySnapshot(),
      statusEvents: [
        {
          id: 's1',
          createdAt: local(3, 10, 9, 0),
          status: 'applied',
          voidedAt: local(3, 10, 10, 0),
        },
      ],
      contactEvents: [
        {
          id: 'c1',
          createdAt: local(3, 10, 9, 0),
          kind: 'replied',
          voidedAt: local(3, 10, 10, 0),
        },
      ],
    };
    expect(lines(activityCsv(snap))).toEqual([HEADER]);
  });

  it('quotes commas, quotes and line breaks', () => {
    const snap: Snapshot = {
      ...emptySnapshot(),
      statusEvents: [
        {
          id: 's1',
          createdAt: local(3, 10, 9, 0),
          occurredOn: '2026-03-10',
          status: 'applied',
          applicationId: 'a,"b"\nc',
        },
      ],
    };
    expect(activityCsv(snap)).toContain(
      '2026-03-10,status,applied,"a,""b""\nc"',
    );
  });

  it.each(['=1+1', '+1', '-1', '@x', '\tx', '\rx'])(
    'makes a cell starting with %j spreadsheet-safe',
    (value) => {
      const snap: Snapshot = {
        ...emptySnapshot(),
        statusEvents: [
          {
            id: 's1',
            createdAt: local(3, 10, 9, 0),
            occurredOn: '2026-03-10',
            status: 'applied',
            applicationId: value,
          },
        ],
      };
      const csv = activityCsv(snap);
      const cell = csv.slice(csv.indexOf('applied,') + 'applied,'.length);
      expect(cell.replace(/^"/, '').startsWith("'")).toBe(true);
    },
  );

  it.each([[['a,b']], [42], [{ id: 'a1' }], [null]])(
    'writes an empty id instead of failing when an imported id is %j',
    (value) => {
      const snap = {
        ...emptySnapshot(),
        statusEvents: [
          {
            id: 's1',
            createdAt: local(3, 10, 9, 0),
            occurredOn: '2026-03-10',
            status: 'applied',
            applicationId: value,
          },
        ],
      } as unknown as Snapshot;
      expect(lines(activityCsv(snap))).toEqual([
        HEADER,
        '2026-03-10,status,applied,',
      ]);
    },
  );

  it('never outputs notes, answers or contact names', () => {
    const base = emptySnapshot();
    const snap: Snapshot = {
      ...base,
      applications: [
        { id: 'a1', createdAt: local(3, 1, 9, 0), notes: 'PLANTED-APP-NOTE' },
      ],
      statusEvents: [
        {
          id: 's1',
          createdAt: local(3, 10, 9, 0),
          applicationId: 'a1',
          status: 'applied',
          note: 'PLANTED-STATUS-NOTE',
        },
      ],
      contactEvents: [
        {
          id: 'c1',
          createdAt: local(3, 10, 9, 0),
          contactId: 'k1',
          applicationId: 'a1',
          kind: 'replied',
          note: 'PLANTED-CONTACT-NOTE',
        },
      ],
      contacts: [
        {
          id: 'k1',
          createdAt: local(3, 1, 9, 0),
          name: 'PLANTED-CONTACT-NAME',
          notes: 'PLANTED-CONTACT-NOTES',
        },
      ],
      rounds: [
        {
          id: 'r1',
          createdAt: local(3, 10, 9, 0),
          applicationId: 'a1',
          kind: 'phone_screen',
          date: '2026-03-10',
          notes: 'PLANTED-ROUND-NOTES',
          debriefAsked: 'PLANTED-DEBRIEF',
        },
      ],
      canonicalAnswers: [
        {
          id: 'n1',
          createdAt: local(3, 1, 9, 0),
          label: 'PLANTED-ANSWER-LABEL',
          value: { type: 'text', value: 'PLANTED-ANSWER' },
        },
      ],
      statements: [
        {
          id: 't1',
          createdAt: local(3, 1, 9, 0),
          value: { type: 'text', value: 'PLANTED-STATEMENT' },
        },
      ],
    };
    const csv = activityCsv(snap);
    expect(lines(csv)).toHaveLength(4);
    expect(csv).not.toContain('PLANTED');
    expect(csv).not.toContain('k1');
  });
});
