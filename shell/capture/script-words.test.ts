import { resolve } from 'node:path';
import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';
import { FILL_TOKENS, MAIL_TOKENS, scanTextWithUsage } from '../../guard/scan';

// guard/build.test.ts checks fill.js and mail.js for submit, click and key
// words, but not capture.js. This applies both lists to the capture script,
// bundled in memory so it does not depend on an earlier `npm run build`.
const ROOT = resolve(import.meta.dirname, '..', '..');
const TOKENS = [...new Set([...FILL_TOKENS, ...MAIL_TOKENS])];

function bannedWordsIn(code: string): string[] {
  return scanTextWithUsage('capture', code, [], TOKENS).hits.map(
    (hit) => hit.token,
  );
}

async function bundleCaptureScript(): Promise<string> {
  const result = await build({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: {
        entry: resolve(ROOT, 'entrypoints', 'capture.ts'),
        formats: ['iife'],
        name: 'capture',
      },
    },
  });
  return [result]
    .flat()
    .flatMap((bundle) => ('output' in bundle ? bundle.output : []))
    .map((file) => (file.type === 'chunk' ? file.code : ''))
    .join('\n');
}

describe('capture script words', () => {
  let code = '';
  beforeAll(async () => {
    code = await bundleCaptureScript();
  }, 60_000);

  it('bundles the extractor and the Greenhouse reader', () => {
    expect(code).toContain('application/ld+json');
    expect(code).toContain('job-boards.greenhouse.io');
  });

  it('has no submit, click or key words', () => {
    expect(bannedWordsIn(code)).toEqual([]);
  });

  it.each(TOKENS)('would report %s if the script used it', (token) => {
    expect(bannedWordsIn(`${code}\ntarget.${token}();`)).toEqual([token]);
  });
});
