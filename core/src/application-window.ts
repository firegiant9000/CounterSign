import { compareLocalDate, isLocalDate } from './dates';
import type { WriteOp } from './repository';
import type { Company, LocalDate } from './types';

export type ApplicationWindow =
  | { state: 'unknown' }
  | { state: 'closes'; on: LocalDate }
  | { state: 'reopens'; on: LocalDate };

export type KnownWindowState = 'closes' | 'reopens';

/** Reads the stored window defensively; anything malformed or missing is unknown. */
export function readApplicationWindow(company: Company): ApplicationWindow {
  const raw = (company as { applicationWindow?: unknown }).applicationWindow;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { state: 'unknown' };
  }
  const { state, on } = raw as { state?: unknown; on?: unknown };
  if (
    (state === 'closes' || state === 'reopens') &&
    typeof on === 'string' &&
    isLocalDate(on)
  ) {
    return { state, on };
  }
  return { state: 'unknown' };
}

/** Display text. `today` is the local calendar day (YYYY-MM-DD). */
export function applicationWindowText(
  window: ApplicationWindow,
  today: LocalDate,
): string {
  if (window.state === 'unknown') return 'Application window unknown';
  const passed = compareLocalDate(window.on, today) < 0;
  if (window.state === 'closes') {
    return `${passed ? 'Closed' : 'Closes'} on ${window.on}`;
  }
  return `${passed ? 'Reopened' : 'Reopens'} on ${window.on}`;
}

export function setApplicationWindowOps(
  company: Company,
  state: KnownWindowState,
  on: string,
): WriteOp[] {
  if (state !== 'closes' && state !== 'reopens') {
    throw new Error('Choose closes or reopens.');
  }
  if (typeof on !== 'string' || !isLocalDate(on)) {
    throw new Error('Enter a real date as YYYY-MM-DD.');
  }
  return [
    {
      kind: 'put',
      store: 'companies',
      record: { ...company, applicationWindow: { state, on } },
    },
  ];
}

export function clearApplicationWindowOps(company: Company): WriteOp[] {
  if (!('applicationWindow' in company)) return [];
  const record: Company = { ...company };
  delete record.applicationWindow;
  return [{ kind: 'put', store: 'companies', record }];
}
