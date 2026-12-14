// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readGmail } from './page/read';

function parse(html: string): Document {
  const window = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  window.document.write(`<html><body>${html}</body></html>`);
  return window.document as unknown as Document;
}

function dispatchOwner(node: object): object {
  let proto: object | null = Object.getPrototypeOf(node) as object | null;
  while (proto && !Object.hasOwn(proto, 'dispatchEvent')) {
    proto = Object.getPrototypeOf(proto) as object | null;
  }
  if (!proto) throw new Error('no dispatchEvent in the fixture chain');
  return proto;
}

/**
 * Spies on each distinct prototype in the fixture window that owns
 * dispatchEvent for an element, the document and a text node.
 */
function spyOnDispatch(doc: Document) {
  const owners = new Set([
    dispatchOwner(doc.body),
    dispatchOwner(doc),
    dispatchOwner(doc.createTextNode('t')),
  ]);
  return [...owners].map((proto) =>
    vi.spyOn(proto as EventTarget, 'dispatchEvent'),
  );
}

interface Msg {
  name?: string;
  email?: string;
  date?: string | null;
  dateText?: string;
  body: string;
}

function message(m: Msg): string {
  const email = m.email ?? 'jobs@acme.example';
  const nameAttr = m.name === undefined ? '' : ` name="${m.name}"`;
  const g3 =
    m.date === null
      ? ''
      : `<span class="g3"${m.date === undefined ? '' : ` title="${m.date}"`}>${m.dateText ?? 'Nov 20'}</span>`;
  return `<div class="adn"><span class="gD" email="${email}"${nameAttr}>x</span>${g3}<div class="a3s">${m.body}</div></div>`;
}

const SUBJECT = '<h2 class="hP">Your application to Acme</h2>';
const FIRST: Msg = {
  name: 'Acme Recruiting',
  date: 'Nov 20, 2026, 10:14 AM',
  body: 'Thanks for applying',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('readGmail', () => {
  it('reads one message', () => {
    const doc = parse(SUBJECT + message(FIRST));
    expect(readGmail(doc, '')).toEqual({
      client: 'gmail',
      source: 'message',
      senderName: 'Acme Recruiting',
      senderAddress: 'jobs@acme.example',
      subject: 'Your application to Acme',
      sentText: 'Nov 20, 2026, 10:14 AM',
      text: 'Thanks for applying',
    });
  });

  it('reads only the last of three messages', () => {
    const doc = parse(
      SUBJECT +
        message({ ...FIRST, name: 'One', body: 'alpha marker' }) +
        message({ ...FIRST, name: 'Two', body: 'beta marker' }) +
        message({
          name: 'Three',
          email: 'three@acme.example',
          date: 'Nov 22',
          body: 'gamma',
        }),
    );
    const r = readGmail(doc, '');
    expect(r.senderName).toBe('Three');
    expect(r.senderAddress).toBe('three@acme.example');
    expect(r.sentText).toBe('Nov 22');
    expect(r.text).toBe('gamma');
    expect(r.text).not.toMatch(/marker/);
  });

  it('keeps block lines apart', () => {
    const doc = parse(
      SUBJECT +
        message({
          ...FIRST,
          body: '<div>Hi Sam,</div><div>Thank you for applying</div><div>Regards</div>',
        }),
    );
    const text = readGmail(doc, '').text ?? '';
    expect(text).toMatch(/Sam,\s+Thank you for applying\s+Regards/);
    expect(text).toContain('\n');
    expect(text).not.toContain('Sam,Thank');
  });

  it('turns br and paragraphs into line breaks and other runs into one space', () => {
    const doc = parse(message({ ...FIRST, body: 'a   b<br>c<p>d</p>e \t f' }));
    expect(readGmail(doc, '').text).toBe('a b\nc\nd\ne f');
  });

  it('cuts a 50,000 character body to the limit', () => {
    const doc = parse(message({ ...FIRST, body: 'word '.repeat(10_000) }));
    const text = readGmail(doc, '').text ?? '';
    expect(text.length).toBeLessThanOrEqual(4000);
    expect(text.length).toBeGreaterThan(3000);
  });

  it('uses a selection as the text and still reads the rest', () => {
    const doc = parse(SUBJECT + message(FIRST));
    const r = readGmail(doc, 'We have decided not to proceed.');
    expect(r.source).toBe('selection');
    expect(r.text).toBe('We have decided not to proceed.');
    expect(r.senderAddress).toBe('jobs@acme.example');
    expect(r.subject).toBe('Your application to Acme');
  });

  it('cuts a 9,000 character selection to 4,000', () => {
    const doc = parse(SUBJECT + message(FIRST));
    expect((readGmail(doc, 'x'.repeat(9000)).text ?? '').length).toBe(4000);
  });

  it('falls back to the date text when span.g3 has no title', () => {
    const doc = parse(
      message({ ...FIRST, date: undefined, dateText: 'Nov 21' }),
    );
    expect(readGmail(doc, '').sentText).toBe('Nov 21');
  });

  it('has no sentText key without span.g3', () => {
    const doc = parse(message({ ...FIRST, date: null }));
    expect('sentText' in readGmail(doc, '')).toBe(false);
  });

  it('has no senderName key without a name attribute', () => {
    const doc = parse(message({ ...FIRST, name: undefined }));
    const r = readGmail(doc, '');
    expect('senderName' in r).toBe(false);
    expect(r.senderAddress).toBe('jobs@acme.example');
  });

  it('returns only client and source on an inbox list', () => {
    const doc = parse(SUBJECT + '<table><tr><td>Inbox row</td></tr></table>');
    expect(readGmail(doc, '')).toEqual({ client: 'gmail', source: 'none' });
  });

  it('uses a selection even with no open message', () => {
    const doc = parse('<table><tr><td>Inbox row</td></tr></table>');
    expect(readGmail(doc, 'picked text')).toEqual({
      client: 'gmail',
      source: 'selection',
      text: 'picked text',
    });
  });

  it('reaches a marker past the first 8,000 raw characters of table markup', () => {
    const cell =
      '<table>\n  <tr>\n    <td>\n      w\n    </td>\n  </tr>\n</table>\n';
    const body =
      cell.repeat(1900) + '<table><tr><td>MARKERWORD</td></tr></table>';
    const doc = parse(message({ ...FIRST, body }));
    const text = readGmail(doc, '').text ?? '';
    expect(body.indexOf('MARKERWORD')).toBeGreaterThan(8000);
    expect(text).toContain('MARKERWORD');
  });

  it('reads the subject for a selection with no open message', () => {
    const doc = parse(SUBJECT + '<table><tr><td>Inbox row</td></tr></table>');
    const r = readGmail(doc, 'picked text');
    expect(r.subject).toBe('Your application to Acme');
    expect(r.source).toBe('selection');
  });

  it('leaves no whitespace at the cut', () => {
    const long = 'x'.repeat(3999) + ' yyyy';
    const doc = parse(message({ ...FIRST, body: long }));
    expect(readGmail(doc, '').text).toBe('x'.repeat(3999));
    expect(readGmail(doc, long).text).toBe('x'.repeat(3999));
  });

  it('spy on the fixture window sees a real dispatch (control)', () => {
    const doc = parse(SUBJECT);
    const win = doc.defaultView as unknown as {
      Event: new (type: string) => Event;
    };
    const spies = spyOnDispatch(doc);
    doc.body.dispatchEvent(new win.Event('x'));
    // happy-dom re-enters dispatchEvent up the parent chain, so more than one call.
    expect(spies.some((s) => s.mock.calls.length > 0)).toBe(true);
  });

  it('keeps real text after 50,000 whitespace-only elements, and stays bounded', () => {
    // Whitespace is collapsed while gathering, so these add nothing and the
    // marker now fits. The bound is proved by the second half: 50,000 real
    // elements are cut at the 4,000 character cap.
    const body = '<div> </div>'.repeat(50_000) + '<div>MARKERWORD</div>';
    const doc = parse(message({ ...FIRST, body }));
    expect(readGmail(doc, '').text).toBe('MARKERWORD');
    const many = parse(
      message({ ...FIRST, body: '<div>word</div>'.repeat(50_000) }),
    );
    const text = readGmail(many, '').text ?? '';
    expect(text.length).toBeLessThanOrEqual(4000);
    expect(text.length).toBeGreaterThan(3000);
  });

  it('reads past 40,000 &nbsp; spacer cells', () => {
    const body =
      'First sentence here.' +
      '<table><tr><td>&nbsp;</td></tr></table>'.repeat(40_000) +
      'Second sentence MARKERWORD.';
    const doc = parse(message({ ...FIRST, body }));
    const text = readGmail(doc, '').text ?? '';
    expect(text).toBe('First sentence here.\nSecond sentence MARKERWORD.');
  }, 20_000);

  it('changes nothing and dispatches nothing', () => {
    const doc = parse(SUBJECT + message(FIRST) + message(FIRST));
    const spies = spyOnDispatch(doc);
    const before = doc.documentElement.outerHTML;
    readGmail(doc, '');
    readGmail(doc, 'picked');
    expect(doc.documentElement.outerHTML).toBe(before);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('mail page sources', () => {
  const read = (rel: string): string =>
    readFileSync(join(import.meta.dirname, '..', '..', rel), 'utf8');

  it('read.ts never touches the selection, the page title or the console', () => {
    const src = read('shell/mail/page/read.ts');
    expect(src).not.toContain('getSelection');
    expect(src).not.toMatch(/\b(doc|document)\.title\b/);
    expect(src).not.toContain('console');
  });

  it('the entrypoint calls getSelection exactly once', () => {
    const src = read('entrypoints/mail.ts');
    expect(src.match(/getSelection/g)).toHaveLength(1);
  });
});
