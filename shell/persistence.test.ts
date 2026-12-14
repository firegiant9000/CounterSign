// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { BACKUP_EVERY_WRITES, BACKUP_PATH } from '../core/src/backup';
import { buildExport, parseExport } from '../core/src/export';
import type { ExportFile } from '../core/src/export';
import type { Repository } from '../core/src/repository';
import { emptySnapshot } from '../core/src/schema';
import type { Settings, Snapshot } from '../core/src/types';
import {
  dataset,
  describeMigrationProperties,
  forSeeds,
  STORE_NAMES,
} from '../core/testing/persistence-properties';
import { runBackupCheck } from './backup';
import { createDataService } from './data-service';
import type { FileSaver } from './files/download';
import { saveBackupState } from './storage/backup-state';
import { openIdbRepository } from './storage/idb-repository';
import { loadSettings, saveSettings } from './storage/settings';
import type { KeyValueArea } from './storage/settings';
import { useAppData } from './ui/app-data';
import { DataPage } from './ui/DataPage';

vi.mock('./ui/app-data', () => ({ useAppData: vi.fn() }));
vi.mock('./storage/persistence', () => ({
  requestPersistence: () => Promise.resolve('unknown'),
}));

const NOW = '2026-12-11T00:00:00.000Z';
const prior: Snapshot = {
  ...emptySnapshot(),
  companies: [
    { id: 'previous-company', createdAt: NOW, name: 'Previous Example' },
  ],
  stories: [{ id: 'previous-story', createdAt: NOW, title: 'Previous story' }],
};
const priorSettings: Settings = { statusLabels: { applied: 'Previous label' } };

function storage() {
  const values = new Map<string, unknown>();
  const area: KeyValueArea = {
    get: (key) => Promise.resolve(values.get(key)),
    set: (key, value) => {
      values.set(key, structuredClone(value));
      return Promise.resolve();
    },
  };
  const saves = new Map<string, string>();
  const saver: FileSaver = {
    save: (path, text) => {
      saves.set(path, text);
      return Promise.resolve();
    },
  };
  return { area, saver, saves };
}

function byId(data: Snapshot): Record<string, unknown[]> {
  // IndexedDB returns store rows by key. Only arrays inside records have a
  // meaningful order for this comparison.
  return Object.fromEntries(
    STORE_NAMES.map((store) => [
      store,
      [...data[store]].sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id))),
    ]),
  );
}

function imported(text: string | undefined): ExportFile {
  expect(text).toBeTypeOf('string');
  const result = parseExport(text!);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.file;
}

async function setData(
  repo: Repository,
  area: KeyValueArea,
  data: Snapshot,
  settings: Settings,
): Promise<void> {
  await repo.replaceAll(data);
  await saveSettings(area, settings);
}

describe('export and restore properties', () => {
  it.each(['manual export', 'automatic backup'] as const)(
    'round-trips every field through %s',
    async (kind) => {
      const source = await openIdbRepository({ dbName: `${kind}-source` });
      const target = await openIdbRepository({ dbName: `${kind}-target` });
      const reading = storage();
      const restoring = storage();
      let restored = 0;

      await forSeeds(async (seed) => {
        const { data, settings, exportedAt } = dataset(seed);
        await setData(source, reading.area, data, settings);
        reading.saves.clear();
        const clock = { now: () => exportedAt };

        if (kind === 'manual export') {
          await createDataService({
            repo: source,
            ...reading,
            clock,
          }).exportNow();
        } else {
          await saveBackupState(reading.area, {
            writesSince: BACKUP_EVERY_WRITES,
          });
          const outcome = await runBackupCheck({
            repo: source,
            ...reading,
            clock,
            withWriteLock: (run) => run(),
            tryBackupLock: async (run) => {
              await run();
              return true;
            },
          });
          // Existing backup tests enforce this exclusion, even when answers or
          // settings still exist. Manual export covers those datasets.
          const hasRecords = STORE_NAMES.some(
            (store) => store !== 'canonicalAnswers' && data[store].length > 0,
          );
          expect(outcome).toBe(hasRecords ? 'saved' : 'empty');
          if (!hasRecords) {
            expect(reading.saves.size).toBe(0);
            return;
          }
          expect(reading.saves.has(BACKUP_PATH)).toBe(true);
        }

        expect(reading.saves.size).toBe(1);
        const file = imported(reading.saves.values().next().value);
        expect(file.schemaVersion).toBe(3);
        expect(file.exportedAt).toBe(exportedAt);
        expect(byId(file.data)).toStrictEqual(byId(data));
        expect(file.settings).toStrictEqual(settings);

        await setData(target, restoring.area, prior, priorSettings);
        restoring.saves.clear();
        await createDataService({ repo: target, ...restoring, clock }).restore(
          file,
        );
        expect(byId(await target.snapshot())).toStrictEqual(byId(data));
        expect(await loadSettings(restoring.area)).toStrictEqual(settings);
        expect(restoring.saves.size).toBe(1);
        const safetyCopy = imported(restoring.saves.values().next().value);
        expect(safetyCopy.data).toStrictEqual(prior);
        expect(safetyCopy.settings).toStrictEqual(priorSettings);
        restored += 1;
      });
      expect(restored).toBeGreaterThanOrEqual(1_000);
    },
    45_000,
  );

  describeMigrationProperties();
});

function malformed(
  file: ExportFile,
  seed: number,
): { text: string; error: string }[] {
  const text = JSON.stringify(file);
  const store = STORE_NAMES[seed % STORE_NAMES.length]!;
  const invalidVersion = [0, -1, 4, 1.5, '3', null, undefined][seed % 7];
  const goodRow = { id: 'valid-before-invalid', createdAt: NOW };
  const storeFaults = [
    { rows: [goodRow, { id: 2, createdAt: NOW }], error: 'has no id' },
    {
      rows: [goodRow, { id: 'wrong-creation-type', createdAt: {} }],
      error: 'has no createdAt',
    },
    { rows: [goodRow, null], error: 'is not a record' },
    { rows: [goodRow, { id: '', createdAt: NOW }], error: 'has no id' },
    { rows: [goodRow, { id: 'missing-timestamp' }], error: 'has no createdAt' },
    { rows: [goodRow, goodRow], error: 'has two records with id' },
    { rows: {}, error: 'is not a list' },
  ];
  const faults = [
    { patch: { settings: [] }, error: 'settings section is not an object' },
    { patch: { data: false }, error: 'file has no data section' },
    { patch: { app: 1 }, error: 'not a Countersign export' },
    ...storeFaults.map(({ rows, error }) => ({
      patch: { data: { ...file.data, [store]: rows } },
      error,
    })),
  ];
  const { patch, error } =
    faults[Math.floor(seed / STORE_NAMES.length) % faults.length]!;
  const cut = (Math.imul(seed, 0x9e3779b1) >>> 0) % text.length;
  return [
    { text: text.slice(0, cut), error: 'This is not a JSON file.' },
    {
      text: JSON.stringify({ ...file, schemaVersion: invalidVersion }),
      error:
        invalidVersion === 4
          ? 'newer version of Countersign'
          : 'schema version is missing or not a whole number',
    },
    { text: JSON.stringify({ ...file, ...patch }), error },
  ];
}

async function chooseFile(root: HTMLElement, content: string): Promise<void> {
  const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
  const file = new File([], 'synthetic.json', {
    type: 'application/json',
  });
  // Supply the file contents directly and flush the real async change handler.
  Object.defineProperty(file, 'text', {
    value: () => Promise.resolve(content),
  });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return Promise.resolve();
  });
}

describe('restore validation properties', () => {
  it('rejects malformed files before any data, settings or safety-copy write', async () => {
    const repo = await openIdbRepository({ dbName: 'malformed-restore' });
    const { area, saver, saves } = storage();
    await setData(repo, area, prior, priorSettings);
    const replaceAll = vi.spyOn(repo, 'replaceAll');
    const set = vi.spyOn(area, 'set');
    const deps = { now: () => NOW, newId: () => 'unused' };
    const service = createDataService({ repo, area, saver, clock: deps });
    const restore = vi.fn((file: ExportFile) => service.restore(file));
    const noWrite = (): Promise<void> => Promise.resolve();
    vi.mocked(useAppData).mockReturnValue({
      data: prior,
      settings: priorSettings,
      deps,
      service,
      restore,
      apply: noWrite,
      saveSettings: noWrite,
      reload: noWrite,
      dataReplaced: noWrite,
    });

    const root = document.createElement('div');
    document.body.append(root);
    await act(() => {
      render(h(DataPage, {}), root);
    });
    try {
      await forSeeds(async (seed) => {
        const { data, settings } = dataset(seed);
        const file = buildExport(data, settings, deps);
        // Valid-file control also verifies that the malformed file clears any
        // previous pending restore, so the old button can't submit stale data.
        await chooseFile(root, JSON.stringify(file));
        expect(root.textContent).toContain('Replace all data');
        for (const { text, error } of malformed(file, seed)) {
          await chooseFile(root, text);
          expect(root.textContent).toContain(error);
          expect(root.textContent).not.toContain('Replace all data');
        }
        expect(restore).not.toHaveBeenCalled();
        expect(replaceAll).not.toHaveBeenCalled();
        expect(set).not.toHaveBeenCalled();
        expect(saves.size).toBe(0);
        expect(await repo.snapshot()).toStrictEqual(prior);
        expect(await loadSettings(area)).toStrictEqual(priorSettings);
      });
    } finally {
      await act(() => {
        render(null, root);
      });
      root.remove();
    }
  }, 45_000);

  it('preserves optional values outside structural validation', () => {
    // docs/ARCHITECTURE.md:63 defines validation as structural: envelope,
    // version, arrays, id and createdAt. Nested field types may pass through.
    const row = { id: 'synthetic', createdAt: NOW, name: 123 };
    const settings = { noResponseDays: '30' };
    const file = imported(
      JSON.stringify({
        app: 'countersign',
        schemaVersion: 3,
        exportedAt: 123,
        data: { companies: [row] },
        settings,
      }),
    );
    expect(file.data.companies).toStrictEqual([row]);
    expect(file.settings).toStrictEqual(settings);
    expect(file.exportedAt).toBe('');
  });
});

const RESTORE_SEED = 23;

function validReplacement(): ExportFile {
  const companyId = `replacement-company-${RESTORE_SEED}`;
  const data: Snapshot = {
    ...emptySnapshot(),
    companies: [{ id: companyId, createdAt: NOW }],
    applications: [
      {
        id: `replacement-application-${RESTORE_SEED}`,
        createdAt: NOW,
        companyId,
      },
    ],
  };
  return imported(
    JSON.stringify(
      buildExport(data, { noResponseDays: 45 }, { now: () => NOW }),
    ),
  );
}

describe('restore write failures', () => {
  it(`rolls back a valid restore aborted after successful writes in two stores (seed ${RESTORE_SEED})`, async () => {
    const repo = await openIdbRepository({
      dbName: 'restore-transaction-abort',
    });
    const { area, saver, saves } = storage();
    await setData(repo, area, prior, priorSettings);
    const set = vi.spyOn(area, 'set');
    const file = validReplacement();
    const service = createDataService({
      repo,
      area,
      saver,
      clock: { now: () => NOW },
    });
    const written: IDBValidKey[] = [];
    const originalPut = Object.getOwnPropertyDescriptor(
      IDBObjectStore.prototype,
      'put',
    )?.value as IDBObjectStore['put'];
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    put.mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      const request = originalPut.call(this, value, key);
      request.addEventListener('success', () => {
        written.push(request.result);
        // The earlier company clear and put have already executed, as have
        // the application clear and put. Abort while both are uncommitted.
        if (this.name === 'applications') this.transaction.abort();
      });
      return request;
    });
    try {
      await expect(service.restore(file)).rejects.toMatchObject({
        name: 'AbortError',
      });
    } finally {
      put.mockRestore();
    }
    expect(written).toStrictEqual([
      file.data.companies[0]?.id,
      file.data.applications[0]?.id,
    ]);
    expect(await repo.snapshot()).toStrictEqual(prior);
    expect(set).not.toHaveBeenCalled();
    expect(await loadSettings(area)).toStrictEqual(priorSettings);
    expect(saves.size).toBe(1);
    const copy = imported(saves.values().next().value);
    expect(copy.data).toStrictEqual(prior);
    expect(copy.settings).toStrictEqual(priorSettings);
  });

  it(`retains the committed data and safety copy if settings fail (seed ${RESTORE_SEED})`, async () => {
    const repo = await openIdbRepository({
      dbName: 'restore-settings-failure',
    });
    const { area, saver, saves } = storage();
    await setData(repo, area, prior, priorSettings);
    vi.spyOn(area, 'set').mockRejectedValueOnce(new Error('quota exceeded'));
    const file = validReplacement();
    const service = createDataService({
      repo,
      area,
      saver,
      clock: { now: () => NOW },
    });

    // shell/data-service.test.ts:145 explicitly accepts a settings failure
    // after the atomic repository swap and expects a distinct error message.
    await expect(service.restore(file)).rejects.toThrow(
      'Data was restored, but settings were not saved: quota exceeded',
    );
    expect(await repo.snapshot()).toStrictEqual(file.data);
    expect(await loadSettings(area)).toStrictEqual(priorSettings);
    expect(saves.size).toBe(1);
    const copy = imported(saves.values().next().value);
    expect(copy.data).toStrictEqual(prior);
    expect(copy.settings).toStrictEqual(priorSettings);
  });
});
