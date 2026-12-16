import { expect, it } from 'vitest';
import { parseExport } from '../src/export';
import { MAX_QUESTION } from '../src/fill-records';
import { MAX_FORM_URL, MAX_FORM_URLS } from '../src/form-link';
import { FILL_OUTCOMES, SITE_TYPES } from '../src/formhand';
import { MAX_POSTING_TEXT } from '../src/jobposting';
import { REMINDER_KINDS } from '../src/reminders';
import { ROUND_KINDS } from '../src/round-kinds';
import { emptySnapshot } from '../src/schema';
import { STATUS_KEYS } from '../src/status';
import type {
  AnswerType,
  AnswerValue,
  BaseRecord,
  Settings,
  Snapshot,
  StoreMap,
  StoreName,
} from '../src/types';

const SEEDS = Array.from({ length: 1_024 }, (_, index) => index + 1);
// The remaining early seeds cover empty, answer-only and settings-only exports.
const BOUNDARY_SEEDS = new Set([1, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
const LARGE_STORE_SIZE = 512;
const LARGE_UNCAPPED_LIST = 256;
const LONG_NOTE_LENGTH = 131_072; // Application notes have no code limit.
const UNUSUAL_TEXT = '\ud800a\udfff\u0000\t\n\r\u001f';

// Persistence inventory: every field in the record factories below, including
// id and createdAt, is covered by README's all-data export and backup promises.
// ARCHITECTURE and the migration/parse tests promise the same fields on migration
// when present; stores absent from an older file are filled with empty arrays.
// BackupState (writesSince, countingSince, lastBackupAt, lastAttemptAt,
// lastFailure.at and lastFailure.message), derived views and document bytes
// have no export home. Export metadata is checked separately from the records.
const STORE_VERSION = {
  companies: 1,
  applications: 1,
  statusEvents: 1,
  documents: 1,
  canonicalAnswers: 1,
  jobs: 2,
  statements: 2,
  contacts: 2,
  contactEvents: 2,
  tasks: 2,
  profileFields: 2,
  rounds: 3,
  stories: 3,
  weeklyReviews: 3,
} as const satisfies Record<StoreName, number>;
export const STORE_NAMES = Object.keys(STORE_VERSION) as StoreName[];

const DAYS = ['0001-01-01', '2000-02-29', '2026-12-31', '9999-12-31'];
const INSTANTS = [
  '0001-01-01T00:00:00.000Z',
  '1969-12-31T23:59:59.999Z',
  '1970-01-01T00:00:00.000Z',
  '2000-02-29T12:00:00.000Z',
  '9999-12-31T23:59:59.999Z',
];
const ANSWER_TYPES: readonly AnswerType[] = [
  'yes_no',
  'choice',
  'money_range',
  'date',
  'text',
];

function random(seed: number) {
  let state = Math.imul(seed, 0x9e3779b1);
  const int = (limit: number): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % limit;
  };
  const pick = <T>(values: readonly T[]): T => values[int(values.length)]!;
  return { int, pick };
}

export async function forSeeds(
  run: (seed: number) => void | Promise<void>,
): Promise<void> {
  for (const seed of SEEDS) {
    try {
      await run(seed);
    } catch (cause) {
      throw new Error(`Persistence property failed with seed ${seed}`, {
        cause,
      });
    }
  }
}

type Fields = {
  [S in StoreName]: (
    index: number,
  ) => Required<Omit<StoreMap[S], keyof BaseRecord>>;
};

export function dataset(seed: number): {
  data: Snapshot;
  settings: Settings;
  exportedAt: string;
} {
  const { int, pick } = random(seed);
  const at = (): string => pick(INSTANTS);
  const day = (): string => pick(DAYS);
  const flag = (): boolean => int(2) === 1;
  const repeated = (length: number): string =>
    '例\n'.repeat(Math.ceil(length / 2)).slice(0, length);
  const text = (limit = 65_536): string => {
    if (seed % 97 === 0 && int(3) === 0) return repeated(limit);
    return pick([
      '',
      'Example',
      '例 🧪 café e\u0301',
      '\u0000\t\n\r\u001f"\\',
      `Synthetic ${int(1_000_000)}`,
    ]);
  };
  const recordId = (store: StoreName, index: number): string =>
    `${seed}-${store}-${String(index).padStart(4, '0')}`;
  const link = (store: StoreName): string =>
    recordId(store, pick([0, 1, 9999]));
  const address = (path: string): string =>
    `https://example.com/${seed}/${path}`;
  const boundary = BOUNDARY_SEEDS.has(seed);
  const atLimit = (index: number): boolean => boundary && index === 0;

  function answer(type: AnswerType): AnswerValue {
    switch (type) {
      case 'yes_no':
        return { type, value: flag() };
      case 'choice':
        return { type, value: text() };
      case 'money_range': {
        const min = int(100_000);
        return {
          type,
          ...(boundary || flag() ? { min } : {}),
          ...(boundary || flag() ? { max: min + int(100_000) / 100 } : {}),
          ...(boundary || flag()
            ? { currency: pick(['USD', 'JPY', 'EUR']) }
            : {}),
          ...(boundary || flag()
            ? { period: pick(['year', 'hour'] as const) }
            : {}),
        };
      }
      case 'date':
        return { type, value: day() };
      case 'text':
        return { type, value: text() };
    }
  }

  const full: Fields = {
    companies: () => ({
      name: text(),
      anyoneHere: 'checked_nobody',
      isTarget: flag(),
      applicationWindow: { state: 'closes', on: '2026-01-31' },
    }),
    applications: (index) => ({
      companyId: link('companies'),
      title: text(),
      url: address(`application/${index}`),
      nextActionDate: day(),
      nextActor: pick(['me', 'them']),
      resumeDocumentId: link('documents'),
      coverLetterDocumentId: link('documents'),
      notes: atLimit(index)
        ? repeated(LONG_NOTE_LENGTH - UNUSUAL_TEXT.length) + UNUSUAL_TEXT
        : text(),
      jobId: link('jobs'),
      siteType: pick(SITE_TYPES),
      fillOutcome: pick(FILL_OUTCOMES),
      fillNote: text(),
      projectsShown: text(),
      formUrls: Array.from(
        { length: atLimit(index) ? MAX_FORM_URLS : int(5) },
        (_, form) => {
          const url = address(`application/${index}/form/${form}/`);
          return atLimit(index) && form === 0
            ? url.padEnd(MAX_FORM_URL, 'x')
            : url;
        },
      ),
    }),
    statusEvents: () => ({
      applicationId: link('applications'),
      status: pick(STATUS_KEYS),
      occurredOn: day(),
      note: text(),
      voidedAt: at(),
      source: 'email',
    }),
    documents: (index) => ({
      label: text(),
      fileName: `synthetic-${index}.pdf`,
      sha256: Array.from({ length: 64 }, () => int(16).toString(16)).join(''),
    }),
    canonicalAnswers: (index) => {
      const type = boundary
        ? ANSWER_TYPES[index % ANSWER_TYPES.length]!
        : pick(ANSWER_TYPES);
      const value = answer(type);
      return {
        key: `answer-${index}`,
        label: text(),
        type,
        choices: Array.from(
          { length: atLimit(index) ? LARGE_UNCAPPED_LIST : int(5) },
          (_, choice) => `${choice} ${text()}`,
        ),
        value,
        history: Array.from(
          { length: atLimit(index) ? LARGE_UNCAPPED_LIST : int(5) },
          () => ({
            value: answer(type),
            replacedAt: at(),
          }),
        ),
      };
    },
    jobs: (index) => ({
      title: text(2_000),
      companyName: text(2_000),
      location: text(2_000),
      url: `${address(`job/${index}`)}?utm_source=synthetic`,
      canonicalUrl: address(`job/${index}`),
      relCanonical: `/job/${index}`,
      text: atLimit(index) ? repeated(MAX_POSTING_TEXT) : text(),
      source: pick(['jsonld', 'greenhouse', 'selection', 'paste']),
    }),
    statements: (index) => ({
      applicationId: link('applications'),
      answerKey: `answer-${index}`,
      value: answer(pick(ANSWER_TYPES)),
      exception: flag(),
      source: 'fill',
      question: atLimit(index) ? 'Q'.repeat(MAX_QUESTION) : text(MAX_QUESTION),
    }),
    contacts: () => ({
      companyId: link('companies'),
      name: text(),
      role: text(),
      howKnown: text(),
      notes: text(),
      followUpOn: day(),
      followUpApplicationId: link('applications'),
    }),
    contactEvents: () => ({
      contactId: link('contacts'),
      applicationId: link('applications'),
      kind: pick([
        'reached_out',
        'replied',
        'referred',
        'followed_up',
        'call_held',
      ]),
      occurredOn: day(),
      note: text(),
      voidedAt: at(),
    }),
    tasks: () => ({
      title: text(),
      dueOn: day(),
      doneAt: at(),
      applicationId: link('applications'),
    }),
    profileFields: (index) => ({
      key: `profile-${index}`,
      label: text(),
      value: text(),
    }),
    rounds: (index) => ({
      applicationId: link('applications'),
      kind: pick(ROUND_KINDS),
      date: day(),
      time: pick(['00:00', '12:30', '23:59']),
      interviewerIds: Array.from(
        { length: atLimit(index) ? LARGE_UNCAPPED_LIST : int(3) },
        (_, contact) => recordId('contacts', contact),
      ),
      notes: text(),
      debriefAsked: text(),
      debriefWentWell: text(),
      debriefToChange: text(),
      debriefStoriesUsed: text(),
    }),
    stories: (index) => ({
      title: text(),
      situation: text(),
      task: text(),
      action: text(),
      result: text(),
      tags: Array.from(
        { length: atLimit(index) ? LARGE_UNCAPPED_LIST : int(5) },
        (_, tag) => `${tag} ${text()}`,
      ),
    }),
    weeklyReviews: () => ({
      weekStart: pick(['0001-01-01', '1999-12-27', '2026-12-28', '9999-12-27']),
      outreachTarget: pick([0, 999, int(1_000)]),
      applicationCap: pick([0, 999, int(1_000)]),
    }),
  };

  const data = emptySnapshot();
  const rowsByStore: Record<StoreName, BaseRecord[]> = data;
  function fill(store: StoreName, count: number): void {
    rowsByStore[store] = Array.from({ length: count }, (_, index) => {
      const id = recordId(store, index);
      const createdAt = at();
      if ((!boundary && index === 0) || index >= 5) return { id, createdAt };
      const fields = full[store](index);
      const kept =
        index < 2 || boundary
          ? fields
          : Object.fromEntries(
              Object.entries(fields).filter(() => int(4) !== 0),
            );
      return { ...kept, id, createdAt };
    });
  }

  for (const store of STORE_NAMES) {
    if (
      seed === 3 ||
      seed === 5 ||
      (seed === 4 && store !== 'canonicalAnswers')
    )
      continue;
    const count =
      boundary || seed === 2 ? LARGE_STORE_SIZE : seed === 4 ? 2 : int(5);
    fill(store, count);
  }

  if (boundary || seed % 13 === 0) {
    // core/src/export.test.ts promises unknown record fields are kept.
    const application = data.applications[0] ?? {
      id: recordId('applications', 0),
      createdAt: at(),
    };
    const extensible = {
      ...application,
      futureField: { nested: ['', UNUSUAL_TEXT], count: seed },
    };
    data.applications[0] = extensible;
  }

  if (boundary || seed === 2) {
    // The snapshot has no record-count cap. Include closely related keys and
    // repeated content to exercise storage without relying on record order.
    const original = {
      id: 'synthetic-e\u0301',
      createdAt: at(),
      name: 'Example',
    };
    data.companies.splice(-2, 2, original, { ...original, id: 'synthetic-é' });
  }

  // README's settings promise covers nested labels and reminder preferences.
  if (seed === 5)
    return { data, settings: { noResponseDays: 1 }, exportedAt: at() };
  const settings: Settings = {};
  const present = (): boolean => boundary || flag();
  if (seed !== 3 && seed % 11 !== 0) {
    if (present()) {
      settings.statusLabels = Object.fromEntries(
        STATUS_KEYS.filter(present).map((key) => [key, text()]),
      );
    }
    if (present()) settings.noResponseDays = pick([1, 365, int(365) + 1]);
    if (present()) {
      const reminders: NonNullable<Settings['reminders']> = {};
      if (present()) reminders.on = flag();
      if (present()) reminders.hour = pick([0, 23, int(24)]);
      if (present()) {
        reminders.kinds = Object.fromEntries(
          REMINDER_KINDS.filter(present).map((kind) => [kind, flag()]),
        );
      }
      settings.reminders = reminders;
    }
  }
  return { data, settings, exportedAt: at() };
}

export function describeMigrationProperties(): void {
  it.each([1, 2])(
    'preserves every field with a schema 3 home from schema %i',
    async (version) => {
      await forSeeds((seed) => {
        const { data, settings, exportedAt } = dataset(seed);
        // Use today's record shapes in the stores available at each version.
        // These migrations only stamp the version, so test field preservation.
        const legacyData = Object.fromEntries(
          STORE_NAMES.filter((store) => STORE_VERSION[store] <= version).map(
            (store) => [store, data[store]],
          ),
        );
        // Old files may omit settings, the timestamp and empty stores.
        const legacy = {
          app: 'countersign',
          schemaVersion: version,
          data: Object.fromEntries(
            Object.entries(legacyData).filter(([, rows]) => rows.length > 0),
          ),
          ...(seed % 3 === 0 ? {} : { settings }),
          ...(seed % 5 === 0 ? {} : { exportedAt }),
        };
        const result = parseExport(JSON.stringify(legacy));
        if (!result.ok) throw new Error(result.errors.join('\n'));
        expect(result.file).toStrictEqual({
          app: 'countersign',
          schemaVersion: 3,
          data: { ...emptySnapshot(), ...legacyData },
          settings: legacy.settings ?? {},
          exportedAt: legacy.exportedAt ?? '',
        });
        expect(result.counts).toStrictEqual(
          Object.fromEntries(
            STORE_NAMES.map((store) => [
              store,
              (legacyData[store] ?? []).length,
            ]),
          ),
        );
      });
    },
    45_000,
  );
}
