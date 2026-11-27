import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '../schema';
import type {
  Application,
  Company,
  Job,
  Snapshot,
  StatusEvent,
} from '../types';
import { SHARED_MAIL_HOSTS, mailPickerOrder, matchMail } from './match';
import type { MailReading } from './reading';

const AT = 'T12:00:00.000Z';

function snap(parts: {
  applications?: unknown[];
  companies?: unknown[];
  jobs?: unknown[];
  statusEvents?: unknown[];
}): Snapshot {
  return { ...emptySnapshot(), ...parts } as Snapshot;
}

function app(id: string, day: string, extra: object = {}): Application {
  return { id, createdAt: `2026-01-${day}${AT}`, ...extra };
}

function company(id: string, name: unknown): Company {
  return { id, createdAt: `2026-01-01${AT}`, name } as Company;
}

function job(id: string, extra: object = {}): Job {
  return { id, createdAt: `2026-01-01${AT}`, ...extra };
}

function rejected(applicationId: string): StatusEvent {
  return {
    id: `ev-${applicationId}`,
    createdAt: `2026-02-01${AT}`,
    applicationId,
    status: 'rejected',
    occurredOn: '2026-02-01',
  };
}

function mail(parts: Partial<MailReading> = {}): MailReading {
  return { client: 'gmail', source: 'message', ...parts };
}

const COMPANIES = [company('c-acme', 'Acme'), company('c-globex', 'Globex')];
const JOBS = [
  job('j-acme', {
    title: 'Platform Engineer',
    canonicalUrl: 'https://careers.acme.example/jobs/1',
  }),
  job('j-globex', {
    title: 'Support Lead',
    canonicalUrl: 'https://boards.greenhouse.io/globex/jobs/2',
  }),
];
const ACME = app('a-acme', '01', {
  companyId: 'c-acme',
  jobId: 'j-acme',
  title: 'Platform Engineer',
});
const GLOBEX = app('a-globex', '02', {
  companyId: 'c-globex',
  jobId: 'j-globex',
  title: 'Support Lead',
});

function base(extra: Parameters<typeof snap>[0] = {}): Snapshot {
  return snap({
    applications: [ACME, GLOBEX],
    companies: COMPANIES,
    jobs: JOBS,
    ...extra,
  });
}

describe('matchMail company signals', () => {
  it('matches a company in the sender name', () => {
    const m = matchMail(base(), mail({ senderName: 'Acme Recruiting' }));
    expect(m.candidates).toEqual(['a-acme']);
    expect(m.linked).toBe('a-acme');
  });

  it('matches a company in the subject', () => {
    const m = matchMail(base(), mail({ subject: 'Your Acme application' }));
    expect(m.candidates).toEqual(['a-acme']);
  });

  it('matches a company in the text', () => {
    const m = matchMail(base(), mail({ text: 'Thanks for applying to Acme.' }));
    expect(m.candidates).toEqual(['a-acme']);
  });

  it('ranks sender plus subject above text only', () => {
    const m = matchMail(
      base(),
      mail({
        senderName: 'Globex Talent',
        subject: 'Update from Globex',
        text: 'We also spoke to Acme.',
      }),
    );
    expect(m.candidates).toEqual(['a-globex', 'a-acme']);
    expect(m.linked).toBe('a-globex');
  });

  it.each([
    'Inc',
    'Inc.',
    'LLC',
    'LLC.',
    'Ltd',
    'Ltd.',
    'Corp.',
    'Co.',
    'GmbH',
  ])('removes the legal suffix %s', (suffix) => {
    const data = snap({
      applications: [ACME],
      companies: [company('c-acme', `Acme ${suffix}`)],
      jobs: [],
    });
    const m = matchMail(data, mail({ subject: 'News from Acme' }));
    expect(m.candidates).toEqual(['a-acme']);
  });

  it('matches a comma-separated suffix', () => {
    const data = snap({
      applications: [ACME],
      companies: [company('c-acme', 'Acme, Inc.')],
    });
    expect(matchMail(data, mail({ subject: 'Acme' })).candidates).toEqual([
      'a-acme',
    ]);
  });

  it('matches whole words only', () => {
    const data = snap({
      applications: [
        app('a-meta', '01', { companyId: 'c-meta' }),
        app('a-box', '02', { companyId: 'c-box' }),
      ],
      companies: [company('c-meta', 'Meta'), company('c-box', 'Box')],
    });
    const none = matchMail(
      data,
      mail({ subject: 'Your metadata', text: 'Check your inbox' }),
    );
    expect(none.candidates).toEqual([]);
    const yes = matchMail(data, mail({ text: 'The Meta team and Box.' }));
    expect(yes.candidates.sort()).toEqual(['a-box', 'a-meta']);
  });

  it('never matches a name shorter than 3 characters', () => {
    const data = snap({
      applications: [app('a-go', '01', { companyId: 'c-go' })],
      companies: [company('c-go', 'Go')],
    });
    expect(matchMail(data, mail({ subject: 'Go go go', text: 'Go' }))).toEqual({
      candidates: [],
    });
  });

  it('is not confused by regex characters in a name', () => {
    const data = snap({
      applications: [
        app('a-cpp', '01', { companyId: 'c-cpp' }),
        app('a-ab', '02', { companyId: 'c-ab' }),
      ],
      companies: [company('c-cpp', 'C++ Labs'), company('c-ab', 'A.B (UK)')],
    });
    expect(
      matchMail(data, mail({ text: 'Hello from C++ Labs' })).candidates,
    ).toEqual(['a-cpp']);
    expect(
      matchMail(data, mail({ text: 'Hi, A.B (UK) here' })).candidates,
    ).toEqual(['a-ab']);
    expect(matchMail(data, mail({ text: 'plain words' })).candidates).toEqual(
      [],
    );
  });
});

describe('matchMail domain signal', () => {
  it('matches a parent domain of the job host', () => {
    const m = matchMail(base(), mail({ senderAddress: 'talent@acme.example' }));
    expect(m.candidates).toEqual(['a-acme']);
    expect(m.linked).toBe('a-acme');
  });

  it('matches a sender subdomain against the application url', () => {
    const data = snap({
      applications: [app('a-1', '01', { url: 'https://acme.example/apply' })],
    });
    const m = matchMail(data, mail({ senderAddress: 'x@mail.acme.example' }));
    expect(m).toEqual({ linked: 'a-1', candidates: ['a-1'] });
  });

  it('does not match an unrelated host sharing a suffix', () => {
    const m = matchMail(base(), mail({ senderAddress: 'x@notacme.example' }));
    expect(m.candidates).toEqual([]);
  });

  it('ignores shared hosts', () => {
    const m = matchMail(
      base(),
      mail({ senderAddress: 'no-reply@greenhouse.io' }),
    );
    expect(m.candidates).toEqual([]);
  });

  it('treats a subdomain of a shared host as shared', () => {
    const m = matchMail(
      base(),
      mail({ senderAddress: 'no-reply@mail.greenhouse.io' }),
    );
    expect(m.candidates).toEqual([]);
  });

  it('lists the shared hosts from the design', () => {
    expect(SHARED_MAIL_HOSTS).toHaveLength(19);
    expect(SHARED_MAIL_HOSTS).toContain('gmail.com');
    expect(SHARED_MAIL_HOSTS).toContain('hire.lever.co');
  });

  it('survives a malformed sender address and urls', () => {
    const data = snap({
      applications: [app('a-1', '01', { url: 'not a url' })],
      jobs: [],
    });
    expect(matchMail(data, mail({ senderAddress: 'nonsense' }))).toEqual({
      candidates: [],
    });
    expect(matchMail(data, mail({ senderAddress: '@' }))).toEqual({
      candidates: [],
    });
  });
});

describe('matchMail title and linking', () => {
  it('makes a title-only match a candidate but never links it', () => {
    const m = matchMail(
      base(),
      mail({ subject: 'Re: Platform Engineer role' }),
    );
    expect(m.candidates).toEqual(['a-acme']);
    expect(m.linked).toBeUndefined();
  });

  it('links the application whose title is named', () => {
    const data = snap({
      applications: [
        app('a-plat', '01', {
          companyId: 'c-acme',
          title: 'Platform Engineer',
        }),
        app('a-data', '02', { companyId: 'c-acme', title: 'Data Engineer' }),
      ],
      companies: COMPANIES,
    });
    const m = matchMail(
      data,
      mail({ senderName: 'Acme', text: 'About the Data Engineer role' }),
    );
    expect(m.candidates).toEqual(['a-data', 'a-plat']);
    expect(m.linked).toBe('a-data');
  });

  it('links nothing when two open applications tie', () => {
    const data = snap({
      applications: [
        app('a-plat', '01', {
          companyId: 'c-acme',
          title: 'Platform Engineer',
        }),
        app('a-data', '02', { companyId: 'c-acme', title: 'Data Engineer' }),
      ],
      companies: COMPANIES,
    });
    const m = matchMail(data, mail({ senderName: 'Acme' }));
    expect(m.candidates).toEqual(['a-data', 'a-plat']);
    expect(m.linked).toBeUndefined();
  });

  it('prefers the open application over a closed one at equal score', () => {
    const data = snap({
      applications: [
        app('a-old', '05', { companyId: 'c-acme' }),
        app('a-open', '01', { companyId: 'c-acme' }),
      ],
      companies: COMPANIES,
      statusEvents: [rejected('a-old')],
    });
    const m = matchMail(data, mail({ subject: 'Acme' }));
    expect(m.candidates).toEqual(['a-open', 'a-old']);
    expect(m.linked).toBe('a-open');
  });

  it('links a lone closed application', () => {
    const data = snap({
      applications: [app('a-old', '05', { companyId: 'c-acme' })],
      companies: COMPANIES,
      statusEvents: [rejected('a-old')],
    });
    const m = matchMail(data, mail({ subject: 'Acme' }));
    expect(m).toEqual({ linked: 'a-old', candidates: ['a-old'] });
  });

  it('orders equal open applications newest first', () => {
    const data = snap({
      applications: [
        app('a-1', '01', { companyId: 'c-acme' }),
        app('a-2', '09', { companyId: 'c-acme' }),
      ],
      companies: COMPANIES,
    });
    expect(matchMail(data, mail({ subject: 'Acme' })).candidates).toEqual([
      'a-2',
      'a-1',
    ]);
  });

  it('returns no candidates for an empty reading', () => {
    expect(matchMail(base(), mail())).toEqual({ candidates: [] });
  });
});

describe('matchMail tolerance of bad records', () => {
  it('does not throw and falls back to the job company name', () => {
    const data = snap({
      applications: [
        app('a-dangling', '01', { companyId: 'nowhere', jobId: 'j-1' }),
        app('a-nojob', '02', { companyId: 'c-bad' }),
        app('a-badjob', '03', { jobId: 'missing' }),
        null,
        7,
        { id: 9, createdAt: 3, title: 4, url: 5 },
      ],
      companies: [company('c-bad', 7), null, { id: 'x' }],
      jobs: [
        job('j-1', { companyName: 'Initech' }),
        { id: 'j-2', canonicalUrl: 42, companyName: {} },
        null,
      ],
      statusEvents: [null, { id: 'e1' }, { applicationId: 3 }, 'x'],
    });
    const m = matchMail(data, mail({ subject: 'Initech offer' }));
    expect(m).toEqual({ linked: 'a-dangling', candidates: ['a-dangling'] });
    expect(() => mailPickerOrder(data, { candidates: [] })).not.toThrow();
  });

  it('survives a snapshot with missing stores', () => {
    const data = { applications: [ACME] } as unknown as Snapshot;
    expect(() => matchMail(data, mail({ subject: 'Acme' }))).not.toThrow();
  });
});

describe('mailPickerOrder', () => {
  it('lists candidates first, then the rest newest first, closed included', () => {
    const data = snap({
      applications: [
        app('a-1', '01'),
        app('a-2', '02'),
        app('a-3', '03'),
        app('a-4', '04'),
      ],
      statusEvents: [rejected('a-3')],
    });
    expect(mailPickerOrder(data, { candidates: ['a-2', 'a-1'] })).toEqual([
      'a-2',
      'a-1',
      'a-4',
      'a-3',
    ]);
  });

  it('has no duplicates and skips unknown candidate ids', () => {
    const data = snap({ applications: [app('a-1', '01'), app('a-2', '02')] });
    expect(
      mailPickerOrder(data, {
        linked: 'a-1',
        candidates: ['a-1', 'a-1', 'zzz'],
      }),
    ).toEqual(['a-1', 'a-2']);
  });
});
