import { normalizeName } from '../application-ops';
import { currentStatus, isArchived } from '../status';
import type { Id, Snapshot, StatusEvent } from '../types';
import type { MailReading } from './reading';

// core/ declares no URL global (lib ES2023, types []), so declare the subset used here.
interface UrlLike {
  hostname: string;
}
declare const URL: { new (url: string): UrlLike };

export interface MailMatch {
  linked?: Id;
  candidates: Id[];
}

/** Sender domains shared by many companies: ATS vendors, job boards and free mail. */
export const SHARED_MAIL_HOSTS: readonly string[] = [
  'greenhouse.io',
  'greenhouse-mail.io',
  'lever.co',
  'hire.lever.co',
  'ashbyhq.com',
  'myworkday.com',
  'workday.com',
  'smartrecruiters.com',
  'icims.com',
  'jobvite.com',
  'workable.com',
  'bamboohr.com',
  'linkedin.com',
  'indeed.com',
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'yahoo.com',
];

const LEGAL_SUFFIXES = new Set(['inc', 'llc', 'ltd', 'corp', 'co', 'gmbh']);
const MIN_COMPANY_CHARS = 3;
const MIN_TITLE_CHARS = 5;

const W_COMPANY_SENDER = 3;
const W_COMPANY_SUBJECT = 3;
const W_COMPANY_TEXT = 2;
const W_DOMAIN = 4;
const W_TITLE = 2;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** normalizeName, then every run of non letters/digits becomes a single word break. */
function words(text: string | undefined): string[] {
  if (text === undefined) return [];
  return normalizeName(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '');
}

/** True when `needle` appears as a run of whole words inside `hay`. */
function hasWords(hay: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0 || needle.length > hay.length) return false;
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((w, j) => hay[i + j] === w)) return true;
  }
  return false;
}

/** Company name as words, a trailing legal suffix removed, or [] when too short. */
function companyWords(name: string | undefined): string[] {
  const parts = words(name);
  const last = parts[parts.length - 1];
  if (parts.length > 1 && last !== undefined && LEGAL_SUFFIXES.has(last)) {
    parts.pop();
  }
  return parts.join(' ').length >= MIN_COMPANY_CHARS ? parts : [];
}

function hostOf(url: unknown): string | undefined {
  if (typeof url !== 'string' || url.trim() === '') return undefined;
  try {
    return cleanHost(new URL(url.trim()).hostname);
  } catch {
    return undefined;
  }
}

function cleanHost(host: string): string | undefined {
  const h = host.trim().toLowerCase().replace(/\.+$/, '');
  return h.includes('.') ? h : undefined;
}

function senderHost(address: string | undefined): string | undefined {
  if (address === undefined) return undefined;
  const at = address.lastIndexOf('@');
  if (at < 0) return undefined;
  return cleanHost(address.slice(at + 1).replace(/[>\s]+$/, ''));
}

function isSharedHost(host: string): boolean {
  return SHARED_MAIL_HOSTS.some((s) => host === s || host.endsWith(`.${s}`));
}

function related(a: string, b: string): boolean {
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

interface Candidate {
  id: Id;
  score: number;
  strong: boolean;
  closed: boolean;
  createdAt: string;
}

function closedIds(data: Snapshot, appIds: readonly Id[]): Set<Id> {
  const events = records(data.statusEvents).filter(
    (e) => typeof e['applicationId'] === 'string',
  ) as unknown as StatusEvent[];
  const closed = new Set<Id>();
  for (const id of appIds) {
    try {
      if (isArchived(currentStatus(events, id))) closed.add(id);
    } catch {
      // a malformed event: treat the application as open
    }
  }
  return closed;
}

interface AppRow {
  id: Id;
  createdAt: string;
  rec: Record<string, unknown>;
}

function appRows(data: Snapshot): AppRow[] {
  const rows: AppRow[] = [];
  for (const rec of records(data.applications)) {
    const id = str(rec['id']);
    if (id === undefined) continue;
    rows.push({ id, createdAt: str(rec['createdAt']) ?? '', rec });
  }
  return rows;
}

function byId(list: unknown): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  for (const r of records(list)) {
    const id = str(r['id']);
    if (id !== undefined) map.set(id, r);
  }
  return map;
}

function newestFirst(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}

/**
 * Scores every application against the reading. Candidates are those above
 * zero; one is linked only when it has a company or domain signal and is
 * clearly ahead. Never throws on malformed records.
 */
export function matchMail(data: Snapshot, reading: MailReading): MailMatch {
  const sender = words(reading.senderName);
  const subject = words(reading.subject);
  const text = words(reading.text);
  const domain = senderHost(reading.senderAddress);
  const domainUsable = domain !== undefined && !isSharedHost(domain);

  const rows = appRows(data);
  const companies = byId(data.companies);
  const jobs = byId(data.jobs);
  const closed = closedIds(
    data,
    rows.map((r) => r.id),
  );

  const found: Candidate[] = [];
  for (const { id, createdAt, rec } of rows) {
    const companyId = str(rec['companyId']);
    const jobId = str(rec['jobId']);
    const co = companyId === undefined ? undefined : companies.get(companyId);
    const jb = jobId === undefined ? undefined : jobs.get(jobId);

    let strong = false;
    let score = 0;

    const nameWords = companyWords(str(co?.['name']));
    const name =
      nameWords.length > 0 ? nameWords : companyWords(str(jb?.['companyName']));
    if (name.length > 0) {
      if (hasWords(sender, name)) score += W_COMPANY_SENDER;
      if (hasWords(subject, name)) score += W_COMPANY_SUBJECT;
      if (hasWords(text, name)) score += W_COMPANY_TEXT;
      if (score > 0) strong = true;
    }

    if (domainUsable) {
      const hosts = [hostOf(jb?.['canonicalUrl']), hostOf(rec['url'])];
      if (hosts.some((h) => h !== undefined && related(domain, h))) {
        score += W_DOMAIN;
        strong = true;
      }
    }

    const title = words(str(rec['title']) ?? str(jb?.['title']));
    if (
      title.join(' ').length >= MIN_TITLE_CHARS &&
      (hasWords(subject, title) || hasWords(text, title))
    ) {
      score += W_TITLE;
    }

    if (score > 0) {
      found.push({ id, score, strong, closed: closed.has(id), createdAt });
    }
  }

  found.sort(
    (a, b) =>
      b.score - a.score ||
      Number(a.closed) - Number(b.closed) ||
      newestFirst(a.createdAt, b.createdAt),
  );

  const candidates = found.map((c) => c.id);
  const first = found[0];
  const second = found[1];
  if (
    first !== undefined &&
    first.strong &&
    (second === undefined ||
      second.score < first.score ||
      (second.closed && !first.closed))
  ) {
    return { linked: first.id, candidates };
  }
  return { candidates };
}

/** Candidates first, then every other application, newest created first. */
export function mailPickerOrder(data: Snapshot, match: MailMatch): Id[] {
  const rows = appRows(data);
  const known = new Set(rows.map((r) => r.id));
  const seen = new Set<Id>();
  const out: Id[] = [];
  for (const id of match.candidates) {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  const rest = rows
    .filter((r) => !seen.has(r.id))
    .sort((a, b) => newestFirst(a.createdAt, b.createdAt));
  for (const r of rest) {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      out.push(r.id);
    }
  }
  return out;
}
