import { describe, expect, it } from 'vitest';
import { MAIL_LIMITS, mailClientFor, toMailReading } from './reading';

describe('toMailReading', () => {
  it('returns undefined for anything that is not a plain object', () => {
    expect(toMailReading(null)).toBeUndefined();
    expect(toMailReading('x')).toBeUndefined();
    expect(toMailReading([])).toBeUndefined();
    expect(toMailReading(7)).toBeUndefined();
  });

  it('returns undefined when client is not gmail', () => {
    expect(
      toMailReading({ client: 'outlook', source: 'message' }),
    ).toBeUndefined();
    expect(toMailReading({ source: 'message' })).toBeUndefined();
  });

  it('trims the string fields and keeps the known keys', () => {
    expect(
      toMailReading({
        client: 'gmail',
        source: 'message',
        senderName: '  Acme Recruiting ',
        senderAddress: 'jobs@acme.example',
        subject: 'Your application',
        sentText: 'Nov 20, 2026',
        text: 'Hello',
      }),
    ).toEqual({
      client: 'gmail',
      source: 'message',
      senderName: 'Acme Recruiting',
      senderAddress: 'jobs@acme.example',
      subject: 'Your application',
      sentText: 'Nov 20, 2026',
      text: 'Hello',
    });
  });

  it('maps an unknown source to none', () => {
    expect(toMailReading({ client: 'gmail', source: 'weird' })).toEqual({
      client: 'gmail',
      source: 'none',
    });
  });

  it('omits keys that are not strings or are blank', () => {
    const reading = toMailReading({
      client: 'gmail',
      source: 'message',
      subject: 7,
      text: '',
      senderName: '   ',
    });
    expect(reading).toEqual({ client: 'gmail', source: 'message' });
    expect(reading).not.toHaveProperty('subject');
    expect(reading).not.toHaveProperty('text');
    expect(reading).not.toHaveProperty('senderName');
  });

  it('caps each field at its MAIL_LIMITS length', () => {
    const reading = toMailReading({
      client: 'gmail',
      source: 'message',
      text: 'a'.repeat(5000),
      subject: 'b'.repeat(600),
    });
    expect(reading?.text).toHaveLength(4000);
    expect(reading?.text).toHaveLength(MAIL_LIMITS.text);
    expect(reading?.subject).toHaveLength(500);
    expect(reading?.subject).toHaveLength(MAIL_LIMITS.subject);
  });

  it('keeps newlines inside text', () => {
    expect(
      toMailReading({
        client: 'gmail',
        source: 'selection',
        text: 'Line one\nLine two',
      })?.text,
    ).toBe('Line one\nLine two');
  });

  it('does not copy unknown keys', () => {
    const reading = toMailReading({
      client: 'gmail',
      source: 'none',
      extra: 'x',
    });
    expect(reading).toEqual({ client: 'gmail', source: 'none' });
    expect(reading).not.toHaveProperty('extra');
  });
});

describe('mailClientFor', () => {
  it('recognises Gmail over https, ignoring path and host case', () => {
    expect(mailClientFor('https://mail.google.com/mail/u/0/#inbox/abc')).toBe(
      'gmail',
    );
    expect(mailClientFor('https://MAIL.GOOGLE.COM/')).toBe('gmail');
  });

  it('rejects other protocols, hosts and inputs without throwing', () => {
    expect(mailClientFor('http://mail.google.com/')).toBeUndefined();
    expect(mailClientFor('https://mail.google.com.example/')).toBeUndefined();
    expect(mailClientFor('https://docs.google.com/')).toBeUndefined();
    expect(mailClientFor('about:blank')).toBeUndefined();
    expect(mailClientFor('not a url')).toBeUndefined();
    expect(mailClientFor('')).toBeUndefined();
    expect(mailClientFor(undefined)).toBeUndefined();
  });
});
