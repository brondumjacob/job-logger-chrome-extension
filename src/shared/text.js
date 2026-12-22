/** Small text helpers with no browser dependencies. */

export const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeOnce(text) {
  return text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,6})|#x([\da-f]{1,5}));/gi, (_, name, decimal, hex) => (
    name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16))
  ));
}

/** Boards often escape structured data twice: "R&amp;amp;D". */
export const plain = (value) => (
  value && typeof value === 'object' ? '' : clean(decodeOnce(decodeOnce(decodeOnce(clean(value)))))
);

/** Compare text the way a person would: case, spacing, accents, punctuation and curly quotes do not matter. */
export const normalize = (value) => clean(
  String(value ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\p{M}.'’‘`]/gu, '')
    .replace(/&/g, ' and ')
    // The signs in C++ and C# are part of the name.
    .replace(/(?<![\p{L}\d+#])[+#]|[^\p{L}\d\s+#]/gu, ' '),
);

const LEGAL_ENDING = /(?<=\S)(?: and)? (co|company|corp|corporation|inc|incorporated|limited|llc|llp|lp|ltd|plc)$/;

/** Acme, Acme Inc. and Acme Corporation are one employer. */
export function normalizeCompany(value) {
  const name = normalize(value);
  const shorter = name.replace(LEGAL_ENDING, '');
  return shorter === name ? name : normalizeCompany(shorter);
}

const SHORT_TITLES = { sr: 'senior', jr: 'junior', mgr: 'manager' };
export const normalizeRole = (value) => normalize(value).replace(/\b(sr|jr|mgr)\b/g, (short) => SHORT_TITLES[short]);

export const titleCase = (slug) =>
  clean(slug.replace(/[-_]+/g, ' ')).replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

/** Local calendar date. toISOString() would give tomorrow's date on a US evening. */
export function localDate(now = new Date()) {
  const part = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${part(now.getMonth() + 1)}-${part(now.getDate())}`;
}

/** barclays.co.uk is "barclays", not "co". */
export function siteLabel(hostname) {
  const parts = hostname.toLowerCase().split('.');
  const twoPartEnding = parts.length > 2 && parts.at(-1).length === 2 && /^(co|com|org|net|ac|gov)$/.test(parts.at(-2));
  return parts.at(twoPartEnding ? -3 : -2) ?? '';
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

/** "$50 - $100 million funds" and "$900,000,000 AUM" are about the firm. */
const AFTER_FUND_SIZE = /^\s*(?:[MB]\b|MM\b|bn\b|million|billion|trillion|AUM\b|in assets|(?:of )?assets under)/i;
const MILLIONS = /\d,\d{3},\d{3}/;

/** Find pay in free text: a range, or one amount with a period such as "per year". */
export function findSalary(text) {
  const safe = readable(text);
  for (const pattern of [RANGE, SINGLE, BARE_RANGE, BEFORE_PAY, AFTER_PAY]) {
    for (const match of safe.matchAll(new RegExp(pattern, 'gi'))) {
      const fundSize = MILLIONS.test(match[0]) || AFTER_FUND_SIZE.test(safe.slice(match.index + match[0].length));
      if (!fundSize) return clean(match[1] ?? match[0]);
    }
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
