/** Small text helpers with no browser dependencies. */

export const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/** Compare names the way a person would: case, spacing and trailing "Inc." do not matter. */
export const normalize = (value) =>
  clean(value)
    .toLowerCase()
    .replace(/[,.]/g, '')
    .replace(/ (inc|llc|ltd|corp|co)$/, '');

export const titleCase = (slug) =>
  clean(slug.replace(/[-_]+/g, ' ')).replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

/** Local calendar date. toISOString() would give tomorrow's date on a US evening. */
export function localDate(now = new Date()) {
  const part = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${part(now.getMonth() + 1)}-${part(now.getDate())}`;
}

export function hostMatches(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

const MONEY = String.raw`\$\s?\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\$\s?\d+(?:\.\d+)?\s?[kK]|\$\s?\d{2,3}(?:\.\d{2})?`;
const PERIOD = String.raw`\s*(?:/|per|an?)\s*(?:yr|year|hr|hour|annum)|\s+annually`;
const RANGE = new RegExp(
  String.raw`(?:${MONEY})(?:${PERIOD})?\s*(?:-|–|—|to)\s*(?:${MONEY}|\d{2,3}\s?[kK]\b)(?:${PERIOD})?`,
  'i',
);
const SINGLE = new RegExp(String.raw`(?:${MONEY})(?:${PERIOD})`, 'i');

/** Find pay in free text: a range, or one amount with a period such as "per year". */
export function findSalary(text) {
  const match = text.match(RANGE) ?? text.match(SINGLE);
  return match ? clean(match[0]) : '';
}

export function findWorkArrangement(text) {
  if (/\bhybrid\b/i.test(text)) return 'Hybrid';
  if (/\b(?:fully |100% )?remote\b/i.test(text)) return 'Remote';
  if (/\bon-?\s?site\b/i.test(text)) return 'On-site';
  return '';
}
