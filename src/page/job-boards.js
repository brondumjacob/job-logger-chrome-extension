/**
 * Reads a job posting out of a page. Structured data (schema.org JobPosting)
 * comes first because boards keep it accurate for Google; selectors fill gaps.
 * Pure: takes a document and its URL, returns plain fields.
 */

import { clean, findSalary, findWorkArrangement, hostMatches, plain, siteLabel, titleCase } from '../shared/text.js';

function firstText(doc, selectors) {
  for (const selector of selectors) {
    const text = clean(doc.querySelector(selector)?.textContent);
    if (text) return text;
  }
  return '';
}

const logoName = (doc, selector) =>
  clean(doc.querySelector(selector)?.getAttribute('alt')).replace(/\s+logo$/i, '');

// ---- structured data ----

function* jobPostingsIn(node) {
  if (Array.isArray(node)) {
    for (const item of node) yield* jobPostingsIn(item);
  } else if (node && typeof node === 'object') {
    if ([node['@type']].flat().includes('JobPosting')) yield node;
    if (node['@graph']) yield* jobPostingsIn(node['@graph']);
  }
}

function findStructuredPosting(doc) {
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const [posting] = jobPostingsIn(JSON.parse(script.textContent));
      if (posting) return posting;
    } catch {
      // Broken structured data is common; the selectors still apply.
    }
  }
  return null;
}

function structuredLocation({ jobLocation }) {
  const address = [jobLocation].flat()[0]?.address;
  if (typeof address === 'string') return plain(address);
  return [address?.addressLocality, address?.addressRegion].map(plain).filter(Boolean).join(', ');
}

function structuredSalary({ baseSalary }) {
  const value = baseSalary?.value;
  const amounts = [value?.minValue ?? value?.value ?? value, value?.maxValue].map(Number).filter((n) => n > 0 && Number.isFinite(n));
  if (!amounts.length || (baseSalary.currency ?? 'USD') !== 'USD') return '';
  const range = [...new Set(amounts)].map((n) => `$${n.toLocaleString('en-US')}`).join(' - ');
  const unit = clean(value?.unitText).toLowerCase();
  return unit && unit !== 'year' ? `${range} per ${unit}` : range;
}

function readStructured(posting) {
  if (!posting) return {};
  const organization = posting.hiringOrganization;
  return {
    role: plain(posting.title),
    company: plain(typeof organization === 'string' ? organization : organization?.name),
    location: structuredLocation(posting),
    salary: structuredSalary(posting),
    workArrangement: posting.jobLocationType === 'TELECOMMUTE' ? 'Remote' : '',
  };
}

// ---- LinkedIn ----

const LINKEDIN_CARD = '.job-details-jobs-unified-top-card';
const OLD_LINKEDIN_CARD = '.jobs-unified-top-card';

/**
 * Some LinkedIn sessions get markup with only hashed class names. There, climb
 * from the company link until the block also holds the role and a salary. That
 * leaves out the "similar jobs" cards, which repeat the same kinds of text.
 */
function linkedInDetails(doc, role, company) {
  const link = [...doc.querySelectorAll('a[href*="/company/"]')].find((a) => clean(a.textContent) === company);
  let fallback = null;
  for (let el = link, depth = 0; el && depth < 20; el = el.parentElement, depth += 1) {
    if (role && el.textContent.includes(role)) {
      fallback ??= el;
      if (/\$[\d,]+K?/.test(el.textContent)) return el;
    }
  }
  return fallback;
}

function leafText(container, pattern) {
  const leaf = [...(container?.querySelectorAll('span, div') ?? [])].find(
    (el) => el.children.length === 0 && el.textContent.length < 60 && pattern.test(clean(el.textContent)),
  );
  return clean(leaf?.textContent);
}

function readLinkedIn(doc) {
  // "Role | Company | LinkedIn", sometimes with an unread count in front.
  const title = clean(doc.title).replace(/^\(\d+\+?\)\s*/, '').split(' | ');
  const fromTitle = title.length >= 3 ? title : [];
  const role = firstText(doc, [
    `${LINKEDIN_CARD}__job-title`, `${OLD_LINKEDIN_CARD}__job-title`, '.topcard__title', 'h1.t-24',
  ]) || clean(fromTitle[0]);
  const company = firstText(doc, [
    `${LINKEDIN_CARD}__company-name`, `${OLD_LINKEDIN_CARD}__company-name`, '.topcard__org-name-link',
  ]) || clean(fromTitle[1]);
  const details = linkedInDetails(doc, role, company);
  const workplace = firstText(doc, [`${LINKEDIN_CARD}__workplace-type`, '[class*="workplace-type"]']);
  return {
    role,
    company,
    location: firstText(doc, [
      `${LINKEDIN_CARD}__bullet`, '.topcard__flavor--bullet', `${OLD_LINKEDIN_CARD}__bullet`,
    ]) || leafText(details, /^[A-Za-z .]+, [A-Z]{2}( \(.*\))?$|Metroplex|Metropolitan Area/),
    salary: firstText(doc, ['.salary-main-rail__salary-range']) || leafText(details, /^\$[\d,.]+K?/),
    workArrangement: findWorkArrangement(workplace || leafText(details, /^(Remote|Hybrid|On-site)$/)),
  };
}

// ---- other boards ----

/** Indeed writes "Hybrid work in Chicago, IL 60601". */
function readIndeed(doc) {
  const place = firstText(doc, ['[data-testid="job-location"]', '[data-testid="inlineHeader-companyLocation"]']);
  return {
    role: firstText(doc, ['[data-testid="jobsearch-JobInfoHeader-title"]', '.jobsearch-JobInfoHeader-title'])
      .replace(/ - job post$/i, ''),
    company: firstText(doc, ['[data-testid="inlineHeader-companyName"]']),
    location: place.replace(/^(?:hybrid|remote|on-?site)(?: work)? in /i, '').replace(/ \d{5}(?:-\d{4})?$/, ''),
    salary: findSalary(firstText(doc, ['#salaryInfoAndJobType', '.salary-snippet'])),
    workArrangement: findWorkArrangement(place),
  };
}

const readGreenhouse = (doc, url) => ({
  role: firstText(doc, ['.job__title h1', '.app-title', 'h1.heading', '.job-title']),
  company: logoName(doc, 'img.logo, #header .logo img')
    || firstText(doc, ['.company-name']).replace(/^at /, '')
    || titleCase(url.pathname.split('/')[1] ?? ''),
  location: firstText(doc, ['.job__location', '.location', '.job-location']),
});

const readLever = (doc, url) => ({
  role: firstText(doc, ['.posting-headline h2', 'h2']),
  company: logoName(doc, '.main-header-logo img') || titleCase(url.pathname.split('/')[1] ?? ''),
  location: firstText(doc, ['.posting-categories .location', '.sort-by-location']),
  workArrangement: findWorkArrangement(firstText(doc, ['.posting-categories'])),
});

const readWorkday = (doc, url) => ({
  role: firstText(doc, ['[data-automation-id="jobPostingHeader"]', '[data-automation-id="jobTitle"]', 'h2']),
  company: titleCase(url.hostname.split('.')[0]),
  // The block is a <dl>; its <dt> would put the word "locations" in front.
  location: firstText(doc, ['[data-automation-id="locations"] dd', '[data-automation-id="location"]']),
});

const readGlassdoor = (doc) => ({
  role: firstText(doc, ['[data-test="jobTitle"]', 'h1']),
  company: firstText(doc, ['[data-test="employer-name"]']),
  location: firstText(doc, ['[data-test="location"]']),
  salary: firstText(doc, ['[data-test="detailSalary"]']),
});

function readUnknown(doc, url) {
  const heading = firstText(doc, ['h1']);
  const site = clean(doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content'));
  return {
    role: heading.length < 120 ? heading : '',
    company: site || titleCase(siteLabel(url.hostname)),
  };
}

const BOARDS = [
  { domain: 'linkedin.com', source: 'LinkedIn', read: readLinkedIn },
  { domain: 'indeed.com', source: 'Indeed', read: readIndeed },
  { domain: 'greenhouse.io', source: 'Greenhouse', read: readGreenhouse },
  { domain: 'lever.co', source: 'Lever', read: readLever },
  // Workday's structured data can leave out the state, which its page shows.
  { domain: 'myworkdayjobs.com', source: 'Workday', read: readWorkday, preferPage: ['location'] },
  { domain: 'glassdoor.com', source: 'Glassdoor', read: readGlassdoor },
];

const FIELDS = ['company', 'role', 'location', 'salary', 'workArrangement'];

export function readPosting(doc, href) {
  const url = new URL(href);
  const board = BOARDS.find(({ domain }) => hostMatches(url.hostname, domain));
  const structured = readStructured(findStructuredPosting(doc));
  const page = (board?.read ?? readUnknown)(doc, url);
  const pick = (field) => (board?.preferPage?.includes(field)
    ? page[field] || structured[field]
    : structured[field] || page[field]) || '';
  return {
    ...Object.fromEntries(FIELDS.map((field) => [field, pick(field)])),
    source: board?.source ?? 'Company Website',
    // Without a known board or structured data, the page may not be a job at all.
    certain: Boolean(board) || Boolean(structured.role),
  };
}
