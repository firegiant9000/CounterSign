import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../../core/src/types';
import { emptySnapshot } from '../../core/src/schema';
import { applicationLabel, displayName, pickerCandidates } from './FormLink';

describe('displayName', () => {
  it('joins company and title', () => {
    expect(displayName('Example Robotics', 'Staff Engineer')).toBe(
      'Example Robotics · Staff Engineer',
    );
  });

  it('falls back when company and title are undefined', () => {
    expect(displayName(undefined, undefined)).toBe(
      'Unknown company · Untitled',
    );
  });

  it('falls back when company and title are blank', () => {
    expect(displayName('', '   ')).toBe('Unknown company · Untitled');
  });

  it('falls back for each field independently', () => {
    expect(displayName('  ', 'Engineer')).toBe('Unknown company · Engineer');
    expect(displayName('Example Robotics', undefined)).toBe(
      'Example Robotics · Untitled',
    );
  });
});

const T1 = '2026-01-01T09:00:00.000Z';
const T2 = '2026-01-02T09:00:00.000Z';
const T3 = '2026-01-03T09:00:00.000Z';

const data: Snapshot = {
  ...emptySnapshot(),
  companies: [{ id: 'c1', createdAt: T1, name: 'Example Robotics' }],
  applications: [
    { id: 'old', createdAt: T1, companyId: 'c1', title: 'Engineer', notes: '' },
    { id: 'new', createdAt: T3, companyId: 'c1', title: 'Designer', notes: '' },
    { id: 'mid', createdAt: T2, title: 'Analyst', notes: '' },
    { id: 'gone', createdAt: T3, companyId: 'c1', title: 'Closed', notes: '' },
  ],
  statusEvents: [
    {
      id: 's1',
      createdAt: T3,
      applicationId: 'gone',
      status: 'rejected',
      occurredOn: '2026-01-04',
    },
  ],
};

describe('applicationLabel', () => {
  it('labels a known application', () => {
    expect(applicationLabel(data, 'old')).toBe('Example Robotics · Engineer');
  });

  it('uses the company fallback when the application has no company', () => {
    expect(applicationLabel(data, 'mid')).toBe('Unknown company · Analyst');
  });

  it('gives the fallback label for an unknown id', () => {
    expect(applicationLabel(data, 'missing')).toBe(
      'Unknown company · Untitled',
    );
  });
});

describe('pickerCandidates', () => {
  it('drops archived applications and orders newest created first', () => {
    expect(pickerCandidates(data)).toEqual(['new', 'mid', 'old']);
  });

  it('is empty for an empty snapshot', () => {
    expect(pickerCandidates(emptySnapshot())).toEqual([]);
  });
});
