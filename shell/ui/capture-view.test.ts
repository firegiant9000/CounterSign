import { describe, expect, it } from 'vitest';
import { captureHeading, jobSourceOf } from './capture-view';

describe('capture view', () => {
  it('names Greenhouse in the heading', () => {
    expect(captureHeading('greenhouse')).toBe('Found on page · Greenhouse');
  });
  it('keeps the plain heading otherwise', () => {
    expect(captureHeading('jsonld')).toBe('Found on page');
    expect(captureHeading('selection')).toBe('Found on page');
  });
  it('passes the source through to the job', () => {
    expect(jobSourceOf('jsonld')).toBe('jsonld');
    expect(jobSourceOf('greenhouse')).toBe('greenhouse');
    expect(jobSourceOf('selection')).toBe('selection');
    expect(jobSourceOf('none')).toBe('selection');
  });
});
