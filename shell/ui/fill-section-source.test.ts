import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string): string =>
  readFileSync(join(import.meta.dirname, name), 'utf8');

const section = read('FillSection.tsx');
const popup = read('Popup.tsx');

describe('fill section source', () => {
  it('FillSection calls fill() exactly once, inside an onClick', () => {
    expect(section.match(/\.fill\(/g)).toHaveLength(1);
    expect(section).toMatch(
      /onClick=\{\(\) =>\s*void props\.controller\.fill\(\)/,
    );
  });

  it('Popup never calls fill()', () => {
    expect(popup).not.toMatch(/\.fill\(/);
  });

  it('neither file imports the injector', () => {
    expect(section).not.toMatch(/fill\/inject/);
    expect(popup).not.toMatch(/fill\/inject/);
  });

  it('shows what will be filled before the click', () => {
    expect(section).toMatch(/group\('Will fill', view\.willFill, true\)/);
  });

  it('startPage starts the scan beside capture', () => {
    const fn = /const startPage = \(\): void => \{[\s\S]*?\n {2}\};/.exec(
      popup,
    );
    expect(fn).not.toBeNull();
    expect(fn?.[0]).toContain('.start()');
    expect(fn?.[0]).toContain('capturePage()');
  });

  it('the mount effect asks startPopup and does not capture itself', () => {
    // The one useEffect with an empty dependency list; no other useEffect
    // may start inside the match.
    const effect =
      /useEffect\(\(\) => \{(?:(?!useEffect)[\s\S])*?\}, \[\]\)/.exec(popup);
    expect(effect).not.toBeNull();
    expect(effect?.[0]).toContain('startPopup(');
    expect(effect?.[0]).not.toContain('capturePage()');
    expect(effect?.[0]).not.toContain('controller.start()');
  });

  it('capturePage() appears exactly once in the popup', () => {
    expect(popup.match(/capturePage\(\)/g)).toHaveLength(1);
  });
});
