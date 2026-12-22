/** Small text helpers with no browser dependencies. */

export const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeOnce(text) {
  return text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,6})|#x([\da-f]{1,5}));/gi, (_, name, decimal, hex) => (
    name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16))
  ));
}

/** Boards often escape structured data twice: "R&amp;amp;D". */
export const plain = (value) => clean(decodeOnce(decodeOnce(decodeOnce(clean(value)))));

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
  String.raw`(?:${MONEY})(?:${PERIOD})?\s*(?:-|–|—|to)\s*(?:${MONEY}|\d{2,3}\s?[kK]\b|\d{2,3}(?:\.\d{2})?(?=${PERIOD}))(?:${PERIOD})?`,
  'i',
);
const SINGLE = new RegExp(String.raw`(?:${MONEY})(?:${PERIOD})`, 'i');

/** "90k-100k" has no currency sign, so both ends must look like a salary. */
const BARE_RANGE = /(?<![\d$,.])(?:[3-9]\d|[1-9]\d\d)\s?k\s*(?:-|–|—|to)\s*(?:[3-9]\d|[1-9]\d\d)\s?k\b/i;
/** One amount without a period counts only next to a word for pay: "up to $180K base". */
const AMOUNT = String.raw`(?:up to\s+)?\$\s?\d{2,3}(?:,\d{3}(?![,\d])|\s?k\b)`;
const BEFORE_PAY = new RegExp(String.raw`(${AMOUNT})\s+(?:base|salary|OTE|DOE)\b`, 'i');
const AFTER_PAY = new RegExp(String.raw`\b(?:base|salary|pay|compensation)(?:\s+(?:is|of|range))?:?\s+(${AMOUNT})`, 'i');

const LONGEST_TEXT = 30_000;
const LONGEST_WORD = 80;

/** Pages and emails are untrusted: drop runs that could stall the patterns that read them. */
export const readable = (text) =>
  String(text ?? '').slice(0, LONGEST_TEXT).replace(/\S+/g, (word) => (word.length > LONGEST_WORD ? '' : word));

/** Find pay in free text: a range, or one amount with a period such as "per year". */
export function findSalary(text) {
  const safe = readable(text);
  for (const pattern of [RANGE, SINGLE, BARE_RANGE, BEFORE_PAY, AFTER_PAY]) {
    const match = safe.match(pattern);
    if (match) return clean(match[1] ?? match[0]);
  }
  return '';
}

const NOT_REMOTE = /\b(?:not|no|isn['’]t|non)[\s-]+(?:\w+\s+){0,3}remote\b/gi;

const REMOTE_IS_NOT = /\bremote(?:\s+\w+)?\s+(?:(?:is|are)\s+(?:\w+\s+)?not|isn['’]t|aren['’]t|(?:is\s+)?unavailable)\b/gi;

export function findWorkArrangement(source) {
  const text = source.replace(NOT_REMOTE, ' ').replace(REMOTE_IS_NOT, ' ');
  if (/\bhybrid\b/i.test(text)) return 'Hybrid';
  if (/\b(?:fully |100% )?remote\b/i.test(text)) return 'Remote';
  if (/\bon-?\s?site\b/i.test(text)) return 'On-site';
  return '';
}
