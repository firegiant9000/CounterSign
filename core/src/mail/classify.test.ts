import { describe, expect, it } from 'vitest';
import { classifyMail, MAX_PHRASE, PHRASE_GROUPS } from './classify';

function mail(subject: string | undefined, ...lines: string[]) {
  return { subject, text: lines.join('\n') };
}

describe('classifyMail fixtures', () => {
  const cases: Array<
    [string, { subject?: string; text?: string }, string | undefined, string]
  > = [
    [
      'plain confirmation',
      mail(
        '',
        'Thank you for applying to Acme. We will review your application.',
      ),
      'applied',
      'Thank you for applying',
    ],
    [
      'confirmation with a conditional',
      mail(
        '',
        'We have received your application. If your background matches, we will contact you to schedule an interview.',
      ),
      'applied',
      'received your application',
    ],
    [
      'rejection after an interview',
      mail(
        '',
        'Thank you for interviewing with us. We have decided not to move forward with your application.',
      ),
      'rejected',
      'not to move forward',
    ],
    [
      'rejection with offer',
      mail(
        '',
        'After review, we are unable to offer you a position at this time.',
      ),
      'rejected',
      'unable to offer you',
    ],
    [
      'invitation that opens with thanks',
      mail(
        '',
        'Thank you for applying. We would like to invite you to interview with the team.',
      ),
      'interview',
      'invite you to interview',
    ],
    [
      'phone screen',
      mail(
        '',
        'Could we schedule a call this week? It is a 30 minute phone screen.',
      ),
      'phone_screen',
      'schedule a call',
    ],
    [
      'phone interview',
      mail('', 'Next up is a phone interview with Sam.'),
      'phone_screen',
      'phone interview',
    ],
    [
      'take-home',
      mail('', 'The next step is a take-home exercise.'),
      'interview',
      'take-home',
    ],
    [
      'offer',
      mail('', 'We are pleased to offer you the role of Platform Engineer.'),
      'offer',
      'pleased to offer you',
    ],
    [
      'role closed',
      mail('', 'The position has been filled.'),
      'position_closed',
      'position has been filled',
    ],
    [
      'phrase only in the subject',
      { subject: 'Interview with Acme', text: '' },
      'interview',
      'Interview with',
    ],
    [
      'curly apostrophe and capitals',
      mail('', 'WE’VE DECIDED NOT TO PROCEED'),
      'rejected',
      'WE’VE DECIDED NOT TO PROCEED',
    ],
  ];

  it.each(cases)('%s', (_name, reading, status, contains) => {
    const v = classifyMail(reading);
    expect(v?.status).toBe(status);
    expect(v?.phrase).toContain(contains);
    expect(v!.phrase.length).toBeLessThanOrEqual(MAX_PHRASE);
  });

  it.each([
    [
      'newsletter',
      mail('Weekly digest', 'Ten tips for tidy desks. Read more on our blog.'),
    ],
    [
      'scheduling',
      mail('', 'Unfortunately the 3pm slot is taken. Can you do 4pm?'),
    ],
    [
      'conditional offer',
      mail('', 'Should you be selected, we will extend an offer.'),
    ],
    ['empty object', {}],
    ['undefined fields', { subject: undefined, text: undefined }],
  ])('returns undefined for %s', (_name, reading) => {
    expect(classifyMail(reading)).toBeUndefined();
  });

  it('keeps the original casing and trims', () => {
    const v = classifyMail(
      mail('', 'Hello.', '  We Regret To Inform you of a change.  '),
    );
    expect(v).toEqual({
      status: 'rejected',
      phrase: 'We Regret To Inform you of a change',
    });
  });

  it('cuts a 120 character window around the hit in a long unpunctuated text', () => {
    const filler = 'lorem ipsum dolor sit amet '.repeat(75).slice(0, 2000);
    const text = `${filler}we are not moving forward ${filler}`;
    expect(text.length).toBeGreaterThan(4000);
    const v = classifyMail({ text: text.slice(0, 4000) });
    expect(v?.status).toBe('rejected');
    expect(v!.phrase.length).toBeLessThanOrEqual(MAX_PHRASE);
    expect(v!.phrase).toContain('not moving forward');
  });

  it('finds a hit in a long sentence with collapsing whitespace before it', () => {
    const text = `${'a   b   '.repeat(100)}regret to inform ${'c   d   '.repeat(100)}`;
    const v = classifyMail({ text });
    expect(v?.status).toBe('rejected');
    expect(v!.phrase.length).toBeLessThanOrEqual(MAX_PHRASE);
    expect(v!.phrase.toLowerCase()).toContain('regret to inform');
  });

  it('is safe on hostile text', () => {
    const text = '(((' + '[*\\'.repeat(500);
    expect(classifyMail({ text })).toBeUndefined();
  });

  it('lets an earlier group win regardless of position', () => {
    const v = classifyMail(
      mail(
        '',
        'We are pleased to offer you a role.',
        'Sadly the other team is not moving forward.',
      ),
    );
    expect(v?.status).toBe('rejected');
  });

  it('checks the subject before the text within a group', () => {
    const v = classifyMail({
      subject: 'Technical interview',
      text: 'We have a coding challenge too.',
    });
    expect(v?.phrase).toBe('Technical interview');
  });

  it('skips conditional sentences only for offer, phone_screen and interview', () => {
    expect(
      classifyMail(mail('', 'In the event of a phone screen we call.')),
    ).toBeUndefined();
    expect(
      classifyMail(
        mail('', 'Should your interview with us go ahead, bring ID.'),
      ),
    ).toBeUndefined();
    expect(
      classifyMail(mail('', 'If we regret to inform you, we will email.'))
        ?.status,
    ).toBe('rejected');
  });
});

describe('phrase table', () => {
  const rows = PHRASE_GROUPS.flatMap((g) =>
    g.phrases.map((p) => [g.status, p] as const),
  );

  it('has the six groups in order', () => {
    expect(PHRASE_GROUPS.map((g) => g.status)).toEqual([
      'rejected',
      'position_closed',
      'offer',
      'phone_screen',
      'interview',
      'applied',
    ]);
  });

  it('does not treat unfortunately alone as a rejection', () => {
    for (const g of PHRASE_GROUPS)
      expect(g.phrases).not.toContain('unfortunately');
  });

  it.each(rows)('%s: "%s"', (status, phrase) => {
    const text = `Hello there. We write to say ${phrase.toUpperCase()} today. Bye.`;
    const v = classifyMail({ text });
    // An earlier group may legitimately win if phrases overlap; the phrase itself must still be seen.
    expect(v).toBeDefined();
    const order = PHRASE_GROUPS.map((g) => g.status);
    expect(order.indexOf(v!.status)).toBeLessThanOrEqual(order.indexOf(status));
    if (v!.status === status) expect(v!.phrase.toLowerCase()).toContain(phrase);
  });
});
