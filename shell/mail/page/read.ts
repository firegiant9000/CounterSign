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
// Stop gathering once this much raw text is held, so a huge body stays cheap.
const GATHER_LIMIT = MAIL_LIMITS.text * 2;

/** Collapses whitespace: a run with a line break becomes "\n", any other run one space. */
function collapse(text: string): string {
  return text
    .replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? '\n' : ' '))
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

function gather(node: Node, soFar: string): string {
  if (soFar.length > GATHER_LIMIT) return soFar;
  if (node.nodeType === 3) {
    // Source whitespace is not a line break in HTML, so flatten it here.
    return soFar + (node.textContent ?? '').replace(/\s+/g, ' ');
  }
  if (node.nodeType !== 1) return soFar;
  const tag = (node as Element).tagName.toLowerCase();
  if (SKIPPED.has(tag)) return soFar;
  const edge = BLOCKS.has(tag) ? '\n' : '';
  return (
    Array.from(node.childNodes).reduce(
      (acc: string, child) => gather(child, acc),
      soFar + edge,
    ) + edge
  );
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
  const subject = text(
    message ? doc.querySelector(SUBJECT)?.textContent : '',
    MAIL_LIMITS.subject,
  );
  const sentText = text(
    sent?.getAttribute('title') || sent?.textContent,
    MAIL_LIMITS.sentText,
  );
  const picked = collapse(selection).slice(0, MAIL_LIMITS.text);
  const read = body
    ? collapse(gather(body, '')).slice(0, MAIL_LIMITS.text)
    : '';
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
