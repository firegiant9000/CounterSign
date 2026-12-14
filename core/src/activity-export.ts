import { isLocalDate, toLocalDate } from './dates';
import type { LocalDate, Snapshot } from './types';

const HEADER = ['date', 'type', 'kind', 'application_id'];
const TYPE_ORDER = { status: 0, contact: 1, round: 2 } as const;

interface Row {
  date: LocalDate;
  type: keyof typeof TYPE_ORDER;
  kind: string;
  applicationId: string;
  id: string;
}

/** The given day when valid, else the local calendar day the record was created. */
function dayOf(given: string | undefined, createdAt: string): LocalDate {
  if (typeof given === 'string' && isLocalDate(given)) return given;
  const made = new Date(createdAt);
  return Number.isNaN(made.getTime()) ? '' : toLocalDate(made);
}

/** Quote when needed, and defuse cells a spreadsheet would run as a formula. */
function cell(value: string): string {
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function compare(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * One row per live status event, live contact event and round, dated by the
 * local calendar day and sorted by date. Only the date, the type, the kind and
 * the application id are written; notes, answers and contact names never are.
 */
export function activityCsv(snapshot: Snapshot): string {
  const rows: Row[] = [];
  for (const e of snapshot.statusEvents) {
    if (e.voidedAt) continue;
    rows.push({
      date: dayOf(e.occurredOn, e.createdAt),
      type: 'status',
      kind: e.status ?? '',
      applicationId: e.applicationId ?? '',
      id: e.id,
    });
  }
  for (const e of snapshot.contactEvents) {
    if (e.voidedAt) continue;
    rows.push({
      date: dayOf(e.occurredOn, e.createdAt),
      type: 'contact',
      kind: e.kind ?? '',
      applicationId: e.applicationId ?? '',
      id: e.id,
    });
  }
  for (const r of snapshot.rounds) {
    rows.push({
      date: dayOf(r.date, r.createdAt),
      type: 'round',
      kind: r.kind ?? '',
      applicationId: r.applicationId ?? '',
      id: r.id,
    });
  }
  rows.sort(
    (a, b) =>
      compare(a.date, b.date) ||
      TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
      compare(a.id, b.id),
  );
  const out = [HEADER.join(',')];
  for (const r of rows) {
    out.push([r.date, r.type, r.kind, r.applicationId].map(cell).join(','));
  }
  return `${out.join('\n')}\n`;
}
