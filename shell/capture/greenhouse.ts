/** Reads a Greenhouse job page. Pure and read-only: it never changes the page. */

const HOSTS = ['job-boards.greenhouse.io', 'job-boards.eu.greenhouse.io'];
const TITLE = '.job__title h1';
const LOCATION = '.job__location';
const DESCRIPTION = '.job__description';
const PAY = '.job__pay-ranges';
const TITLE_PREFIX = 'Job Application for ';

export interface GreenhouseFields {
  title: string;
  companyName?: string;
  location?: string;
  descriptionHtml?: string;
  payHtml?: string;
}

function collapse(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function isGreenhousePage(doc: Document): boolean {
  try {
    const { protocol, hostname } = doc.location;
    return (
      protocol === 'https:' &&
      typeof hostname === 'string' &&
      HOSTS.includes(hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function readText(doc: Document, selector: string): string {
  try {
    return collapse(doc.querySelector(selector)?.textContent);
  } catch {
    return '';
  }
}

function readHtml(doc: Document, selector: string): string {
  try {
    const html = doc.querySelector(selector)?.innerHTML;
    return typeof html === 'string' && html.trim() !== '' ? html : '';
  } catch {
    return '';
  }
}

function readCompany(doc: Document, title: string): string {
  try {
    const pageTitle = collapse(doc.title);
    const lead = `${TITLE_PREFIX}${title} at `;
    return pageTitle.startsWith(lead)
      ? pageTitle.slice(lead.length).trim()
      : '';
  } catch {
    return '';
  }
}

/** Reads a Greenhouse job page. Returns undefined anywhere else. Never throws, never changes `doc`. */
export function readGreenhouse(doc: Document): GreenhouseFields | undefined {
  try {
    if (!isGreenhousePage(doc)) return undefined;
    const title = readText(doc, TITLE);
    if (title === '') return undefined;
    const companyName = readCompany(doc, title);
    const location = readText(doc, LOCATION);
    const descriptionHtml = readHtml(doc, DESCRIPTION);
    const payHtml = readHtml(doc, PAY);
    return {
      title,
      ...(companyName !== '' && { companyName }),
      ...(location !== '' && { location }),
      ...(descriptionHtml !== '' && { descriptionHtml }),
      ...(payHtml !== '' && { payHtml }),
    };
  } catch {
    return undefined;
  }
}
