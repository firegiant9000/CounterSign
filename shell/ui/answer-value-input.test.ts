import { describe, expect, it } from 'vitest';
import { choicesOf, kindOf } from './AnswerValueInput';

describe('kindOf', () => {
  it.each(['yes_no', 'choice', 'money_range', 'date', 'text'] as const)(
    'maps %s to itself',
    (type) => {
      expect(kindOf(type)).toBe(type);
    },
  );

  it.each([
    ['an unknown string', 'number'],
    ['an empty string', ''],
    ['a different case', 'YES_NO'],
    ['undefined', undefined],
    ['null', null],
    ['a number', 3],
    ['an object', { type: 'date' }],
    ['an array', ['date']],
  ])('falls back to text for %s', (_label, type) => {
    expect(kindOf(type)).toBe('text');
  });
});

describe('choicesOf', () => {
  it('keeps an all-string array as is', () => {
    expect(choicesOf(['a', 'b'])).toEqual(['a', 'b']);
  });

  it('drops non-string entries and keeps order', () => {
    expect(choicesOf(['a', 1, null, undefined, { x: 1 }, ['b'], 'c'])).toEqual([
      'a',
      'c',
    ]);
  });

  it('returns an empty array for an empty array', () => {
    expect(choicesOf([])).toEqual([]);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'a,b'],
    ['a number', 2],
    ['an object', { 0: 'a', length: 1 }],
  ])('returns an empty array for %s', (_label, choices) => {
    expect(choicesOf(choices)).toEqual([]);
  });
});
