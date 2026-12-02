// core/ declares no URL global (lib ES2023, types []), so declare the subset used here.
interface UrlLike {
  protocol: string;
  hostname: string;
}
declare const URL: { new (url: string): UrlLike };

/** The mail client a reading came from. Only Gmail for now. */
export type MailClient = 'gmail';

/** Where the reading's text came from on the page. */
export type MailSource = 'message' | 'selection' | 'none';

/** What the Gmail page script returns about the open message. */
export interface MailReading {
  client: MailClient;
  source: MailSource;
  senderName?: string;
  senderAddress?: string;
  subject?: string;
  sentText?: string;
  text?: string;
}

export const MAIL_LIMITS = {
  senderName: 200,
  senderAddress: 320,
  subject: 500,
  sentText: 100,
  text: 4_000,
} as const;

const SOURCES: readonly MailSource[] = ['message', 'selection', 'none'];
const TEXT_FIELDS = [
  'senderName',
  'senderAddress',
  'subject',
  'sentText',
  'text',
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A trimmed string, or undefined for anything else. */
function trimmed(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined;
}

/**
 * Validates the object the Gmail page script returns. Unknown sources become
 * 'none', blank or non-string fields are dropped, and each field is capped at
 * its MAIL_LIMITS length. Anything that is not a Gmail reading yields undefined.
 */
export function toMailReading(raw: unknown): MailReading | undefined {
  if (!isPlainObject(raw) || raw['client'] !== 'gmail') return undefined;
  const source = SOURCES.find((s) => s === raw['source']) ?? 'none';
  const reading: MailReading = { client: 'gmail', source };
  for (const key of TEXT_FIELDS) {
    const value = trimmed(raw[key]);
    if (value === undefined || value === '') continue;
    reading[key] = value.slice(0, MAIL_LIMITS[key]);
  }
  return reading;
}

/** 'gmail' when the URL is https on mail.google.com, otherwise undefined. Never throws. */
export function mailClientFor(url: string | undefined): MailClient | undefined {
  if (url === undefined) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'mail.google.com'
      ? 'gmail'
      : undefined;
  } catch {
    return undefined;
  }
}
