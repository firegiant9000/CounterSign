// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';
import { readGreenhouse } from './greenhouse';

const URL_OK = 'https://job-boards.greenhouse.io/example/jobs/1';

function load(name: string, url: string = URL_OK): Document {
  const html = readFileSync(
    join(import.meta.dirname, 'fixtures', name),
    'utf8',
  );
  const window = new Window({ url });
  window.document.write(html);
  return window.document as unknown as Document;
}

function page(html: string, url: string = URL_OK): Document {
  const window = new Window({ url });
  window.document.write(html);
  return window.document as unknown as Document;
}

function job(title: string, pageTitle: string, url: string = URL_OK) {
  return page(
    `<html><head><title>${pageTitle}</title></head><body><div class="job__title"><h1>${title}</h1></div></body></html>`,
    url,
  );
}

function dispatchOwner(node: object): object {
  let proto: object | null = Object.getPrototypeOf(node) as object | null;
  while (proto && !Object.hasOwn(proto, 'dispatchEvent')) {
    proto = Object.getPrototypeOf(proto) as object | null;
  }
  if (!proto) throw new Error('no dispatchEvent in the fixture chain');
  return proto;
}

function spyOnDispatch(doc: Document) {
  const owners = new Set([
    dispatchOwner(doc.body),
    dispatchOwner(doc),
    dispatchOwner(doc.createTextNode('t')),
    ...(doc.defaultView ? [dispatchOwner(doc.defaultView)] : []),
  ]);
  return [...owners].map((proto) =>
    vi.spyOn(proto as EventTarget, 'dispatchEvent'),
  );
}

describe('readGreenhouse', () => {
  it('reads every field from a full page', () => {
    const r = readGreenhouse(load('greenhouse.html'));
    expect(r?.title).toBe('Robotics Engineer');
    expect(r?.companyName).toBe('Acme Robotics');
    expect(r?.location).toBe('Springfield, Illinois, United States');
    expect(r?.descriptionHtml).toContain('Build robots for Acme.');
    expect(r?.payHtml).toContain('$90,000');
  });

  it('leaves payHtml out when there is no pay block', () => {
    const r = readGreenhouse(load('greenhouse-no-pay.html'));
    expect(r).toBeDefined();
    expect('payHtml' in (r as object)).toBe(false);
  });

  it('leaves companyName out when the page title has no company', () => {
    const r = readGreenhouse(load('greenhouse-no-company.html'));
    expect(r?.title).toBe('Robotics Engineer');
    expect('companyName' in (r as object)).toBe(false);
  });

  it('finds the company when the job title contains " at "', () => {
    const r = readGreenhouse(
      job(
        'Engineer at Large',
        'Job Application for Engineer at Large at Acme Robotics',
      ),
    );
    expect(r?.title).toBe('Engineer at Large');
    expect(r?.companyName).toBe('Acme Robotics');
  });

  it('keeps a company name that contains " at "', () => {
    const r = readGreenhouse(
      job(
        'Robotics Engineer',
        'Job Application for Robotics Engineer at Example at Home',
      ),
    );
    expect(r?.companyName).toBe('Example at Home');
  });

  it('collapses whitespace in the job title', () => {
    const doc = page(
      '<html><head><title>Job Application for Robotics Engineer at Acme Robotics</title></head><body><div class="job__title"><h1>Robotics\n   Engineer</h1></div></body></html>',
    );
    const r = readGreenhouse(doc);
    expect(r?.title).toBe('Robotics Engineer');
    expect(r?.companyName).toBe('Acme Robotics');
  });

  it('leaves companyName out when nothing follows " at "', () => {
    const r = readGreenhouse(
      job('Robotics Engineer', 'Job Application for Robotics Engineer at '),
    );
    expect(r?.title).toBe('Robotics Engineer');
    expect('companyName' in (r as object)).toBe(false);
  });

  it('only reads https pages on the Greenhouse hosts', () => {
    expect(
      readGreenhouse(load('greenhouse.html', 'https://example.com/jobs/1')),
    ).toBeUndefined();
    expect(
      readGreenhouse(
        load(
          'greenhouse.html',
          'https://job-boards.greenhouse.io.example.com/x',
        ),
      ),
    ).toBeUndefined();
    expect(
      readGreenhouse(
        load(
          'greenhouse.html',
          'http://job-boards.greenhouse.io/example/jobs/1',
        ),
      ),
    ).toBeUndefined();
    expect(
      readGreenhouse(
        load(
          'greenhouse.html',
          'https://job-boards.eu.greenhouse.io/example/jobs/1',
        ),
      )?.title,
    ).toBe('Robotics Engineer');
  });

  it('returns undefined when the job title is missing or blank', () => {
    expect(
      readGreenhouse(page('<html><body><h1>Open roles</h1></body></html>')),
    ).toBeUndefined();
    expect(
      readGreenhouse(
        page(
          '<html><body><div class="job__title"><h1>  </h1></div></body></html>',
        ),
      ),
    ).toBeUndefined();
  });

  it('leaves location out when the element is empty', () => {
    const doc = page(
      '<html><body><div class="job__title"><h1>Robotics Engineer</h1></div><div class="job__location"> </div></body></html>',
    );
    const r = readGreenhouse(doc);
    expect(r?.title).toBe('Robotics Engineer');
    expect('location' in (r as object)).toBe(false);
  });

  it('still reads the page when document.title throws', () => {
    const doc = load('greenhouse.html');
    Object.defineProperty(doc, 'title', {
      get: () => {
        throw new Error('x');
      },
      configurable: true,
    });
    const r = readGreenhouse(doc);
    expect(r?.title).toBe('Robotics Engineer');
    expect(r?.descriptionHtml).toContain('Build robots for Acme.');
    expect('companyName' in (r as object)).toBe(false);
  });

  it('loses only the description when its innerHTML getter throws', () => {
    const doc = load('greenhouse.html');
    const el = doc.querySelector('.job__description') as Element;
    Object.defineProperty(el, 'innerHTML', {
      get: () => {
        throw new Error('x');
      },
      configurable: true,
    });
    const r = readGreenhouse(doc);
    expect(r?.title).toBe('Robotics Engineer');
    expect(r?.location).toBe('Springfield, Illinois, United States');
    expect(r?.payHtml).toContain('$90,000');
    expect('descriptionHtml' in (r as object)).toBe(false);
  });

  it('returns undefined, without throwing, when location is null', () => {
    const doc = load('greenhouse.html');
    Object.defineProperty(doc, 'location', {
      get: () => null,
      configurable: true,
    });
    expect(readGreenhouse(doc)).toBeUndefined();
  });

  it('returns undefined, without throwing, when querySelector throws', () => {
    const doc = load('greenhouse.html');
    Object.defineProperty(doc, 'querySelector', {
      value: () => {
        throw new Error('x');
      },
      configurable: true,
    });
    expect(readGreenhouse(doc)).toBeUndefined();
  });

  it('changes nothing and dispatches nothing', () => {
    const doc = load('greenhouse.html');
    const spies = spyOnDispatch(doc);
    const before = doc.documentElement.outerHTML;
    readGreenhouse(doc);
    readGreenhouse(doc);
    expect(doc.documentElement.outerHTML).toBe(before);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('keeps the forbidden calls out of its source', () => {
    const src = readFileSync(
      join(import.meta.dirname, 'greenhouse.ts'),
      'utf8',
    );
    for (const word of ['getSelection', 'console', '__remixContext', 'og:']) {
      expect(src).not.toContain(word);
    }
  });
});
