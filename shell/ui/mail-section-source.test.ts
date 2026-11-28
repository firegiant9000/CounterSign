import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string): string =>
  readFileSync(join(import.meta.dirname, name), 'utf8');

const section = read('MailSection.tsx');
const popup = read('Popup.tsx');

// The method name is built from parts so this file never names it outright.
const call = '.read' + 'Mail(';
const click = new RegExp(
  'onClick=\\{\\(\\) =>\\s*void props\\.controller\\.read' + 'Mail\\(\\)',
);
const injector = 'mail/' + 'inject';

describe('mail section source', () => {
  it('calls the read exactly once, inside an onClick', () => {
    expect(section.split(call)).toHaveLength(2);
    expect(section).toMatch(click);
  });

  it('Popup never calls the read', () => {
    expect(popup).not.toContain(call);
  });

  it('neither file imports the injector', () => {
    expect(section).not.toContain(injector);
    expect(popup).not.toContain(injector);
  });

  it('the section never logs', () => {
    expect(section).not.toContain('console');
  });
});
