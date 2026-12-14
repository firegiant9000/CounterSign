import { describe, expect, it } from 'vitest';
import { fixedDeps } from '../testing/fixed-deps';
import {
  applicationWindowText,
  clearApplicationWindowOps,
  readApplicationWindow,
  setApplicationWindowOps,
} from './application-window';
import { buildExport, parseExport } from './export';
import type { WriteOp } from './repository';
import { emptySnapshot } from './schema';
import type { Company } from './types';

const T = '2026-01-01T00:00:00.000Z';
const base: Company = {
  id: 'c1',
  createdAt: T,
  name: 'Example Robotics',
  isTarget: true,
  anyoneHere: 'checked_nobody',
};

function put(ops: WriteOp[]): Company {
  const op = ops[0];
  if (ops.length !== 1 || !op || op.kind !== 'put') {
    throw new Error('expected exactly one put');
  }
  return op.record;
}

function withStored(value: unknown): Company {
  return { ...base, applicationWindow: value } as unknown as Company;
}

describe('readApplicationWindow', () => {
  it('reads exactly three states', () => {
    expect(readApplicationWindow(base)).toEqual({ state: 'unknown' });
    expect(
      readApplicationWindow(withStored({ state: 'closes', on: '2026-03-01' })),
    ).toEqual({ state: 'closes', on: '2026-03-01' });
    expect(
      readApplicationWindow(withStored({ state: 'reopens', on: '2026-04-01' })),
    ).toEqual({ state: 'reopens', on: '2026-04-01' });
  });

  it('reads malformed stored values as unknown', () => {
    const bad: unknown[] = [
      null,
      'closes',
      42,
      [],
      {},
      { state: 'open', on: '2026-03-01' },
      { state: 'closes' },
      { state: 'closes', on: '2026-02-30' },
      { state: 'closes', on: '03/01/2026' },
      { state: 'reopens', on: 20260301 },
    ];
    for (const value of bad) {
      expect(readApplicationWindow(withStored(value))).toEqual({
        state: 'unknown',
      });
    }
  });
});

describe('applicationWindowText', () => {
  it('shows no date and invents none when unknown', () => {
    const text = applicationWindowText({ state: 'unknown' }, '2026-06-01');
    expect(text).toBe('Application window unknown');
    expect(text).not.toMatch(/\d/);
  });

  it('reads a future or same-day close as Closes on', () => {
    expect(
      applicationWindowText(
        { state: 'closes', on: '2026-06-02' },
        '2026-06-01',
      ),
    ).toBe('Closes on 2026-06-02');
    expect(
      applicationWindowText(
        { state: 'closes', on: '2026-06-01' },
        '2026-06-01',
      ),
    ).toBe('Closes on 2026-06-01');
  });

  it('reads a passed close as Closed on', () => {
    expect(
      applicationWindowText(
        { state: 'closes', on: '2026-05-31' },
        '2026-06-01',
      ),
    ).toBe('Closed on 2026-05-31');
  });

  it('reads reopen dates before and after they pass', () => {
    expect(
      applicationWindowText(
        { state: 'reopens', on: '2026-06-02' },
        '2026-06-01',
      ),
    ).toBe('Reopens on 2026-06-02');
    expect(
      applicationWindowText(
        { state: 'reopens', on: '2026-05-31' },
        '2026-06-01',
      ),
    ).toBe('Reopened on 2026-05-31');
  });
});

describe('set and clear', () => {
  it('sets a window and keeps every other field', () => {
    const record = put(setApplicationWindowOps(base, 'closes', '2026-03-01'));
    expect(record).toEqual({
      ...base,
      applicationWindow: { state: 'closes', on: '2026-03-01' },
    });
    expect(base).not.toHaveProperty('applicationWindow');
  });

  it('replaces an existing window', () => {
    const first = put(setApplicationWindowOps(base, 'closes', '2026-03-01'));
    const second = put(setApplicationWindowOps(first, 'reopens', '2026-09-01'));
    expect(readApplicationWindow(second)).toEqual({
      state: 'reopens',
      on: '2026-09-01',
    });
    expect(second.name).toBe('Example Robotics');
  });

  it('rejects an invalid date', () => {
    expect(() => setApplicationWindowOps(base, 'closes', '2026-02-30')).toThrow(
      /date/i,
    );
    expect(() => setApplicationWindowOps(base, 'closes', '')).toThrow(/date/i);
  });

  it('clears by removing the field and keeps the rest', () => {
    const set = put(setApplicationWindowOps(base, 'reopens', '2026-09-01'));
    const cleared = put(clearApplicationWindowOps(set));
    expect(cleared).toEqual(base);
    expect('applicationWindow' in cleared).toBe(false);
  });

  it('clearing an unset window writes nothing', () => {
    expect(clearApplicationWindowOps(base)).toEqual([]);
  });
});

describe('backup round trip', () => {
  it('keeps the field through export and parse', () => {
    const company = put(setApplicationWindowOps(base, 'closes', '2026-03-01'));
    const data = { ...emptySnapshot(), companies: [company] };
    const file = buildExport(data, {}, fixedDeps());
    const result = parseExport(JSON.stringify(file));
    if (!result.ok) throw new Error(result.errors.join('; '));
    const back = result.file.data.companies[0] as Company;
    expect(back).toEqual(company);
    expect(readApplicationWindow(back)).toEqual({
      state: 'closes',
      on: '2026-03-01',
    });
  });

  it('still loads a backup without the field', () => {
    const data = { ...emptySnapshot(), companies: [base] };
    const file = buildExport(data, {}, fixedDeps());
    const result = parseExport(JSON.stringify(file));
    if (!result.ok) throw new Error(result.errors.join('; '));
    const back = result.file.data.companies[0] as Company;
    expect(readApplicationWindow(back)).toEqual({ state: 'unknown' });
  });
});
