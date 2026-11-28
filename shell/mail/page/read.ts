import { MAIL_LIMITS, type MailReading } from '../../../core/src/mail/reading';

const MESSAGE = 'div.adn';
const SENDER = 'span[email].gD';
const SUBJECT = 'h2.hP';
const BODY = 'div.a3s';
const SENT = 'span.g3';

// Elements that start a new line. The body is gathered from text nodes, so
// "Hi Sam," and "Thank you" in two divs never run together.
const BLOCKS = new Set([
  'div',
  'p',
  'br',
  'li',
  'tr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'ul',
  'ol',
  'table',
]);
const SKIPPED = new Set(['script', 'style']);
// Stop gathering at whichever limit is hit first:
// - GATHER_LIMIT non-whitespace characters. Layout whitespace and block edges
//   do not count, so the collapsed text still reaches MAIL_LIMITS.text when the
//   body has that much real text.
// - RAW_CEILING characters of gathered (already collapsed) text, a backstop on
//   the string size. Whitespace is collapsed while gathering, so spacer cells
//   add nothing and the ceiling is rarely the limit that bites.
const GATHER_LIMIT = MAIL_LIMITS.text;
const RAW_CEILING = 8 * GATHER_LIMIT;

interface Gathered {
  text: string;
  /** Non-whitespace characters in `text`. */
  count: number;
}

/** Collapses whitespace: a run with a line break becomes "\n", any other run one space. */
function collapse(text: string): string {
  return text
    .replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? '\n' : ' '))
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

// The gathered text is kept collapsed as it grows (same result as collapse()):
// it never holds two whitespace characters in a row, and a line break wins over
// a space. Spacer cells such as &nbsp; therefore add nothing.

/** Adds a pending space unless the text is empty or already ends in whitespace. */
function addSpace(text: string): string {
  return text === '' || /\s$/.test(text) ? text : text + ' ';
}

/** Adds a line break, replacing a trailing space and never doubling one. */
function addBreak(text: string): string {
  if (text === '' || text.endsWith('\n')) return text;
  return (text.endsWith(' ') ? text.slice(0, -1) : text) + '\n';
}

/** Adds the text of one text node, whose whitespace runs are already single spaces. */
function addFlat(text: string, flat: string): string {
  const body = flat.trim();
  if (body === '') return addSpace(text);
  const lead = flat.startsWith(' ') ? addSpace(text) : text;
  const done = lead + body;
  return flat.endsWith(' ') ? done + ' ' : done;
}

function gather(node: Node, soFar: Gathered): Gathered {
  if (soFar.count > GATHER_LIMIT || soFar.text.length > RAW_CEILING) {
    return soFar;
  }
  if (node.nodeType === 3) {
    // Source whitespace is not a line break in HTML, so flatten it here.
    const flat = (node.textContent ?? '').replace(/\s+/g, ' ');
    return {
      text: addFlat(soFar.text, flat),
      count: soFar.count + flat.replace(/\s/g, '').length,
    };
  }
  if (node.nodeType !== 1) return soFar;
  const tag = (node as Element).tagName.toLowerCase();
  if (SKIPPED.has(tag)) return soFar;
  const isBlock = BLOCKS.has(tag);
  const inner = Array.from(node.childNodes).reduce(
    (acc: Gathered, child) => gather(child, acc),
    {
      text: isBlock ? addBreak(soFar.text) : soFar.text,
      count: soFar.count,
    },
  );
  return {
    text: isBlock ? addBreak(inner.text) : inner.text,
    count: inner.count,
  };
}

/** Collapse, cut to the limit, then drop whitespace left at the cut. */
function capped(raw: string): string {
  return collapse(raw).slice(0, MAIL_LIMITS.text).trimEnd();
}

function text(value: string | null | undefined, limit: number): string {
  return (value ?? '').trim().slice(0, limit);
}

/**
 * Reads the newest open Gmail message: sender, subject, sent date and body
 * (or the owner's selection). Only reads; nothing on the page is changed.
 */
export function readGmail(doc: Document, selection: string): MailReading {
  const messages = doc.querySelectorAll(MESSAGE);
  const message = messages.item(messages.length - 1) as Element | null;
  const sender = message?.querySelector(SENDER) ?? null;
  const sent = message?.querySelector(SENT) ?? null;
  const body = message?.querySelector(BODY) ?? null;

  const senderName = text(sender?.getAttribute('name'), MAIL_LIMITS.senderName);
  const senderAddress = text(
    sender?.getAttribute('email'),
    MAIL_LIMITS.senderAddress,
  );
  const picked = capped(selection);
  const subject = text(
    message || picked ? doc.querySelector(SUBJECT)?.textContent : '',
    MAIL_LIMITS.subject,
  );
  const sentText = text(
    sent?.getAttribute('title') || sent?.textContent,
    MAIL_LIMITS.sentText,
  );
  const read = body ? capped(gather(body, { text: '', count: 0 }).text) : '';
  const bodyText = picked || read;
  const source = picked ? 'selection' : read ? 'message' : 'none';

  return {
    client: 'gmail',
    source,
    ...(senderName ? { senderName } : {}),
    ...(senderAddress ? { senderAddress } : {}),
    ...(subject ? { subject } : {}),
    ...(sentText ? { sentText } : {}),
    ...(bodyText ? { text: bodyText } : {}),
  };
}
