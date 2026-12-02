import { compareLocalDate, isLocalDate } from '../dates';
import type { LocalDate } from '../types';

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

// First three letters of an English month name, then any letters and an optional dot.
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
const MONTH_FIRST = new RegExp(
  `\\b${MONTH}\\s+(\\d{1,2})\\b,?\\s+(\\d{4})\\b`,
  'i',
);
const DAY_FIRST = new RegExp(`\\b(\\d{1,2})\\s+${MONTH},?\\s+(\\d{4})\\b`, 'i');

/** Accepts the candidate only if it is a real day that is not after `today`. */
function finish(candidate: string, today: LocalDate): LocalDate | undefined {
  if (!isLocalDate(candidate)) return undefined;
  return compareLocalDate(candidate, today) > 0 ? undefined : candidate;
}

function fromParts(
  month: string,
  day: string,
  year: string,
  today: LocalDate,
): LocalDate | undefined {
  const index = MONTHS.indexOf(month.slice(0, 3).toLowerCase());
  if (index < 0) return undefined;
  const mm = String(index + 1).padStart(2, '0');
  return finish(`${year}-${mm}-${day.padStart(2, '0')}`, today);
}

/**
 * The calendar day Gmail shows on a message, as `YYYY-MM-DD`.
 * Returns undefined when the text holds no real day, or a day after `today`.
 * Never parses through `Date`, so no time-zone shift can move the day.
 */
export function parseMailDate(
  text: string | undefined,
  today: LocalDate,
): LocalDate | undefined {
  if (typeof text !== 'string') return undefined;
  const trimmed = text.trim();

  const iso = ISO.exec(trimmed);
  if (iso) return finish(`${iso[1]}-${iso[2]}-${iso[3]}`, today);

  const monthFirst = MONTH_FIRST.exec(trimmed);
  if (monthFirst) {
    return fromParts(monthFirst[1]!, monthFirst[2]!, monthFirst[3]!, today);
  }

  const dayFirst = DAY_FIRST.exec(trimmed);
  if (dayFirst) {
    return fromParts(dayFirst[2]!, dayFirst[1]!, dayFirst[3]!, today);
  }

  return undefined;
}
