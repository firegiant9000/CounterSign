import { addStatusEventOps } from '../application-ops';
import { compareLocalDate, isLocalDate } from '../dates';
import type { WriteOp } from '../repository';
import {
  CLOSED_STATUSES,
  STATUS_KEYS,
  currentStatus,
  effectiveDate,
} from '../status';
import type { StatusKey } from '../status';
import type { Deps, Id, LocalDate, Snapshot, StatusEvent } from '../types';
import type { MailVerdict } from './classify';

export type SuggestionReason =
  'suggested' | 'same' | 'behind' | 'closed' | 'no_verdict';

export interface MailSuggestion {
  missing: boolean;
  current?: StatusEvent;
  preset?: StatusKey;
  reason: SuggestionReason;
  date: LocalDate;
}

/** Open statuses, earliest first. Closed statuses are not in the order. */
const OPEN_ORDER: readonly string[] = STATUS_KEYS.filter(
  (k) => !CLOSED_STATUSES.has(k),
);

/** Restored data can be malformed; keep only events `currentStatus` can sort safely. */
function safeEvents(events: readonly StatusEvent[]): StatusEvent[] {
  return events.filter(
    (e) =>
      typeof e === 'object' &&
      e !== null &&
      typeof e.id === 'string' &&
      typeof e.createdAt === 'string' &&
      typeof e.applicationId === 'string' &&
      (e.occurredOn === undefined || typeof e.occurredOn === 'string'),
  );
}

/** Restored arrays can hold null or non-object entries; skip them. */
function hasApplication(data: Snapshot, applicationId: Id): boolean {
  return data.applications.some(
    (a) => typeof a === 'object' && a !== null && a.id === applicationId,
  );
}

function currentOf(data: Snapshot, applicationId: Id): StatusEvent | undefined {
  return currentStatus(safeEvents(data.statusEvents), applicationId);
}

export function mailSuggestion(
  data: Snapshot,
  applicationId: Id,
  verdict: MailVerdict | undefined,
  mailDate: LocalDate | undefined,
  today: LocalDate,
): MailSuggestion {
  if (!hasApplication(data, applicationId)) {
    return { missing: true, reason: 'no_verdict', date: today };
  }
  const date = mailDate !== undefined && mailDate !== '' ? mailDate : today;
  const current = currentOf(data, applicationId);
  const base: MailSuggestion = { missing: false, reason: 'no_verdict', date };
  if (current) base.current = current;
  if (!verdict) return base;

  const want: string = verdict.status;
  const have: unknown = current?.status;
  const haveKey = typeof have === 'string' ? have : undefined;
  const known = haveKey !== undefined && STATUS_KEYS.some((k) => k === haveKey);
  const cur = known ? haveKey : undefined;

  if (cur === want) return { ...base, reason: 'same' };
  if (cur !== undefined && CLOSED_STATUSES.has(cur)) {
    // no_response is open enough to be replaced by a rejection or closure.
    const replaceable =
      cur === 'no_response' && CLOSED_STATUSES.has(want) && want !== cur;
    const rejection = want === 'rejected' || want === 'position_closed';
    if (!(replaceable && rejection)) return { ...base, reason: 'closed' };
  } else if (cur !== undefined && !CLOSED_STATUSES.has(want)) {
    if (OPEN_ORDER.indexOf(want) < OPEN_ORDER.indexOf(cur)) {
      return { ...base, reason: 'behind' };
    }
  }
  return { ...base, preset: verdict.status, reason: 'suggested' };
}

/** True when the date is a valid day earlier than the current status's date. */
export function dateBeforeCurrent(
  current: StatusEvent | undefined,
  date: string,
): boolean {
  if (!current || !isLocalDate(date)) return false;
  return compareLocalDate(date, effectiveDate(current)) < 0;
}

export function canMark(
  current: StatusEvent | undefined,
  status: StatusKey | undefined,
  date: string,
): boolean {
  if (status === undefined) return false;
  if (current?.status === status) return false;
  return isLocalDate(date);
}

/** Built against fresh data inside `apply`: no ops if the application is gone or nothing changes. */
export function markFromMailOps(
  data: Snapshot,
  applicationId: Id,
  input: { status: StatusKey; occurredOn: LocalDate; note?: string },
  deps: Deps,
): { ops: WriteOp[]; eventId?: Id; missing: boolean } {
  if (!hasApplication(data, applicationId)) {
    return { ops: [], missing: true };
  }
  if (!isLocalDate(input.occurredOn)) return { ops: [], missing: false };
  const current = currentOf(data, applicationId);
  if (current?.status === input.status) return { ops: [], missing: false };
  const ops = addStatusEventOps(
    applicationId,
    {
      status: input.status,
      occurredOn: input.occurredOn,
      ...(input.note !== undefined ? { note: input.note } : {}),
      source: 'email',
    },
    deps,
  );
  const put = ops[0];
  const eventId =
    put && put.kind === 'put' ? (put.record as StatusEvent).id : undefined;
  return eventId === undefined
    ? { ops, missing: false }
    : { ops, eventId, missing: false };
}
