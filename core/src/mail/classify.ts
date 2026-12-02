import type { StatusKey } from '../status';
import type { MailReading } from './reading';

export interface MailVerdict {
  status: StatusKey;
  phrase: string;
}

export const MAX_PHRASE = 120;

export interface PhraseGroup {
  status: StatusKey;
  /** Lower-case plain strings, matched with `includes`. */
  phrases: readonly string[];
  /** Skip a hit whose sentence is conditional ("if ", "should you", ...). */
  skipConditional: boolean;
}

/** Order matters: the first group with a hit wins. */
export const PHRASE_GROUPS: readonly PhraseGroup[] = [
  {
    status: 'rejected',
    skipConditional: false,
    phrases: [
      'not moving forward',
      'not to move forward',
      'decided not to proceed',
      'pursue other candidates',
      'move forward with other candidates',
      'will not be moving',
      'regret to inform',
      'not been selected',
      'unable to offer you',
    ],
  },
  {
    status: 'position_closed',
    skipConditional: false,
    phrases: [
      'position has been filled',
      'role has been filled',
      'position has been closed',
      'no longer hiring for',
      'no longer available',
      'has been cancelled',
      'put on hold',
      'hiring freeze',
    ],
  },
  {
    status: 'offer',
    skipConditional: true,
    phrases: [
      'pleased to offer you',
      'offer of employment',
      'offer letter',
      'extend an offer',
      'extend you an offer',
    ],
  },
  {
    status: 'phone_screen',
    skipConditional: true,
    phrases: [
      'phone screen',
      'phone interview',
      'introductory call',
      'intro call',
      'recruiter screen',
      'schedule a call',
      'quick call',
    ],
  },
  {
    status: 'interview',
    skipConditional: true,
    phrases: [
      'invite you to interview',
      'schedule an interview',
      'schedule your interview',
      'interview with',
      'next round',
      'technical interview',
      'onsite',
      'take-home',
      'coding challenge',
      'online assessment',
      'technical assessment',
      'hackerrank',
      'codesignal',
    ],
  },
  {
    status: 'applied',
    skipConditional: false,
    phrases: [
      'thank you for applying',
      'thanks for applying',
      'received your application',
      'application has been received',
      'application was received',
    ],
  },
];

const CONDITIONAL_MARKERS = [
  'if ',
  'should you',
  'should your',
  'in the event',
];

interface Sentence {
  /** Original sentence, trimmed. */
  original: string;
  /** Lower-cased, apostrophes straightened, whitespace collapsed. */
  norm: string;
  /** For each index in `norm`, the index in `original` it came from. */
  map: number[];
}

function isSpace(ch: string): boolean {
  return ch.trim() === '';
}

function toSentence(raw: string): Sentence | undefined {
  const original = raw.trim();
  if (original === '') return undefined;
  let norm = '';
  const map: number[] = [];
  let lastSpace = false;
  for (let i = 0; i < original.length; i++) {
    const ch = original.charAt(i);
    if (isSpace(ch)) {
      if (lastSpace) continue;
      lastSpace = true;
      norm += ' ';
      map.push(i);
      continue;
    }
    lastSpace = false;
    const low = (ch === '’' || ch === '‘' ? "'" : ch).toLowerCase();
    for (let k = 0; k < low.length; k++) {
      norm += low[k];
      map.push(i);
    }
  }
  return { original, norm, map };
}

function windowAround(s: Sentence, hit: number): string {
  if (s.original.length <= MAX_PHRASE) return s.original;
  const centre = s.map[hit] ?? 0;
  let start = Math.max(0, centre - Math.floor(MAX_PHRASE / 2));
  start = Math.min(start, s.original.length - MAX_PHRASE);
  return s.original.slice(start, start + MAX_PHRASE).trim();
}

function isConditional(norm: string): boolean {
  return CONDITIONAL_MARKERS.some((m) => norm.includes(m));
}

/**
 * Local phrase rules. Within a group the subject is checked before the text;
 * the first group with a hit wins.
 */
export function classifyMail(
  reading: Pick<MailReading, 'subject' | 'text'>,
): MailVerdict | undefined {
  const sentences: Sentence[] = [];
  const subject =
    typeof reading?.subject === 'string'
      ? toSentence(reading.subject)
      : undefined;
  if (subject) sentences.push(subject);
  if (typeof reading?.text === 'string') {
    for (const part of reading.text.split(/[.!?\n]/)) {
      const s = toSentence(part);
      if (s) sentences.push(s);
    }
  }
  if (sentences.length === 0) return undefined;

  for (const group of PHRASE_GROUPS) {
    for (const s of sentences) {
      for (const phrase of group.phrases) {
        const hit = s.norm.indexOf(phrase);
        if (hit < 0) continue;
        if (group.skipConditional && isConditional(s.norm)) continue;
        return { status: group.status, phrase: windowAround(s, hit) };
      }
    }
  }
  return undefined;
}
