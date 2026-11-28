import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import allowlist from './allowlist.json';
import {
  assetExists,
  cssProblems,
  FILL_TOKENS,
  fontFamiliesIn,
  MAIL_TOKENS,
  parseCsp,
  scanDirectory,
  scanDirectoryWithUsage,
  scanTextWithUsage,
  type AllowEntry,
} from './scan';

const OUT = resolve(import.meta.dirname, '..', '.output', 'firefox-mv3');
const MANIFEST = join(OUT, 'manifest.json');
const FILL = join(OUT, 'fill.js');
const MAIL = join(OUT, 'mail.js');

if (!existsSync(MANIFEST)) {
  throw new Error(
    `Built manifest not found at ${MANIFEST}. Run "npm run build" before the build tests.`,
  );
}

interface BuiltManifest {
  manifest_version?: number;
  permissions?: string[];
  host_permissions?: string[];
  optional_host_permissions?: string[];
  optional_permissions?: string[];
  action?: { default_popup?: string };
  commands?: {
    _execute_action?: { suggested_key?: { default?: string } };
  };
  content_scripts?: unknown[];
  web_accessible_resources?: unknown[];
  content_security_policy?: { extension_pages?: string };
  background?: {
    scripts?: string[];
    service_worker?: string;
    persistent?: boolean;
  };
  browser_specific_settings?: {
    gecko?: {
      id?: string;
      strict_min_version?: string;
      data_collection_permissions?: unknown;
    };
  };
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as BuiltManifest;

const ALLOWED = [
  'activeTab',
  'alarms',
  'downloads',
  'scripting',
  'storage',
  'unlimitedStorage',
];

function filesEnding(dir: string, ext: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesEnding(path, ext);
    return entry.name.endsWith(ext) ? [path] : [];
  });
}

function htmlFiles(dir: string): string[] {
  return filesEnding(dir, '.html');
}

describe('built extension', () => {
  it('is Manifest V3', () => expect(manifest.manifest_version).toBe(3));
  it('asks only for allowed permissions', () => {
    for (const p of manifest.permissions ?? []) expect(ALLOWED).toContain(p);
  });
  it('asks for exactly the six permissions', () => {
    expect([...(manifest.permissions ?? [])].sort()).toEqual(
      [...ALLOWED].sort(),
    );
  });
  it('has no host access', () => {
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.optional_host_permissions).toBeUndefined();
  });
  it('has exactly one optional permission, notifications', () => {
    expect(manifest.optional_permissions).toEqual(['notifications']);
  });
  it('declares no content scripts or web-accessible resources', () => {
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
  it('opens a popup from the toolbar', () => {
    expect(typeof manifest.action?.default_popup).toBe('string');
    expect(manifest.action?.default_popup).toMatch(/popup\.html$/);
  });
  it('binds Alt+Shift+S to the toolbar action', () => {
    expect(manifest.commands?._execute_action?.suggested_key?.default).toBe(
      'Alt+Shift+S',
    );
  });
  it('ships the capture script only as a file', () => {
    expect(existsSync(join(OUT, 'capture.js'))).toBe(true);
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
  it('blocks every connection on extension pages', () => {
    const csp = manifest.content_security_policy?.extension_pages ?? '';
    expect(parseCsp(csp)).toEqual({
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'connect-src': ["'none'"],
      'object-src': ["'none'"],
      'form-action': ["'none'"],
      'base-uri': ["'none'"],
      'frame-ancestors': ["'none'"],
    });
  });
  it('uses an event page, not a service worker', () => {
    expect(Array.isArray(manifest.background?.scripts)).toBe(true);
    expect(manifest.background?.service_worker).toBeUndefined();
    expect(manifest.background?.persistent).not.toBe(true);
  });
  it('declares its identity and no data collection', () => {
    const gecko = manifest.browser_specific_settings?.gecko;
    expect(gecko?.id).toBe('countersign@firegiant9000');
    expect(gecko?.strict_min_version).toBe('140.0');
    expect(gecko?.data_collection_permissions).toEqual({ required: ['none'] });
  });
  it('ships no network calls', () => {
    expect(scanDirectory(OUT, allowlist as AllowEntry[])).toEqual([]);
  });
  it('ships the fill script only as a file', () => {
    expect(existsSync(FILL)).toBe(true);
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
  it('the fill script has no submit, click or key words', () => {
    const entries = allowlist as AllowEntry[];
    const { hits } = scanTextWithUsage(
      FILL,
      readFileSync(FILL, 'utf8'),
      entries,
      FILL_TOKENS,
    );
    expect(hits).toEqual([]);
  });
  it('ships the mail script only as a file', () => {
    expect(existsSync(MAIL)).toBe(true);
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
  it('the mail script has no send, click or key words', () => {
    const entries = allowlist as AllowEntry[];
    const { hits } = scanTextWithUsage(
      MAIL,
      readFileSync(MAIL, 'utf8'),
      entries,
      MAIL_TOKENS,
    );
    expect(hits).toEqual([]);
  });
  it('has no stale allowlist entries', () => {
    const entries = allowlist as AllowEntry[];
    const network = scanDirectoryWithUsage(OUT, entries);
    const fill = scanTextWithUsage(
      FILL,
      readFileSync(FILL, 'utf8'),
      entries,
      FILL_TOKENS,
    );
    const mail = scanTextWithUsage(
      MAIL,
      readFileSync(MAIL, 'utf8'),
      entries,
      MAIL_TOKENS,
    );
    entries.forEach((entry, i) => {
      expect(
        network.usedEntries.has(i) ||
          fill.usedEntries.has(i) ||
          mail.usedEntries.has(i),
        `unused allowlist entry: ${entry.near}`,
      ).toBe(true);
    });
  });
  it('ships only local CSS assets', () => {
    const files = filesEnding(OUT, '.css');
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const css = readFileSync(file, 'utf8');
      expect(
        cssProblems(file, css, (path) => assetExists(OUT, file, path)),
      ).toEqual([]);
    }
  });
  it('bundles the three font families', () => {
    const families = new Set<string>();
    for (const file of filesEnding(OUT, '.css')) {
      for (const f of fontFamiliesIn(readFileSync(file, 'utf8'))) {
        families.add(f);
      }
    }
    for (const f of ['Fraunces', 'EB Garamond', 'Courier Prime']) {
      expect(families.has(f), `missing font family: ${f}`).toBe(true);
    }
  });
  it('loads nothing remote from its pages', () => {
    const files = htmlFiles(OUT);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const html = readFileSync(file, 'utf8');
      for (const match of html.matchAll(
        /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      )) {
        const value = (match[1] ?? match[2] ?? match[3] ?? '').trim();
        expect(value, `${file}: ${value}`).not.toMatch(
          /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i,
        );
      }
    }
  });
});
