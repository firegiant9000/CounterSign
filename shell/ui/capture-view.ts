import type { CaptureResult } from '../../core/src/jobposting';
import type { CaptureSource } from '../../core/src/types';

export function captureHeading(source: CaptureResult['source']): string {
  return source === 'greenhouse'
    ? 'Found on page · Greenhouse'
    : 'Found on page';
}

export function jobSourceOf(source: CaptureResult['source']): CaptureSource {
  if (source === 'jsonld' || source === 'greenhouse') return source;
  return 'selection';
}
