import { describe, expect, it } from 'vitest';
import { parseMailDate } from './date';

const TODAY = '2026-11-27';

describe('parseMailDate', () => {
  it.each([
    ['2026-11-20', '2026-11-20'],
    ['2026-11-20T09:14:00Z', '2026-11-20'],
    ['Nov 20, 2026, 10:14 AM', '2026-11-20'],
    ['Fri, Nov 20, 2026, 10:14 AM', '2026-11-20'],
    ['November 3, 2026', '2026-11-03'],
    ['20 Nov 2026', '2026-11-20'],
    ['20 November 2026 at 10:14', '2026-11-20'],
    ['Sept. 3, 2026', '2026-09-03'],
    ['Nov 27, 2026', '2026-11-27'],
    ['Nov 28, 2026', undefined],
    ['Feb 30, 2026', undefined],
    ['10:14 AM', undefined],
    ['yesterday', undefined],
    ['', undefined],
    [undefined, undefined],
  ])('parses %j to %j', (input, expected) => {
    expect(parseMailDate(input, TODAY)).toBe(expected);
  });

  it('never throws on odd input', () => {
    expect(() => parseMailDate('2026-13-45', TODAY)).not.toThrow();
    expect(parseMailDate('2026-13-45', TODAY)).toBeUndefined();
    expect(parseMailDate('   ', TODAY)).toBeUndefined();
  });
});
