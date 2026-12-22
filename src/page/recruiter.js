/**
 * Decides whether an email is from a recruiter and pulls out the job it is
 * about. Pure text in, plain fields out: no page access, no network.
 */

import { clean, findSalary, findWorkArrangement, normalize, titleCase } from '../shared/text.js';

const FREE_MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|aol|proton|protonmail|msn)$/;

const AGENCIES = [
  'roberthalf', 'michaelpage', 'pagegroup', 'randstad', 'kforce', 'insightglobal', 'lasallenetwork', 'beaconhillstaffing',
  'adecco', 'aerotek', 'teksystems', 'vaco', 'highspring', 'ledgent', 'selbyjennings', 'phaidon', 'parkerlynch',
  'cfstaffing', 'jobot', 'cybercoders', 'hays', 'kellyservices', 'manpower', 'experis', 'accountingprincipals',
  'addisongroup', 'kornferry', 'brilliantstaffing', 'brilliantfs', 'bvassociates', 'larsonmaddox', 'glocap', 'hireart',
];

const AGENCY_WORDS = /staffing|recruit|talent|headhunt|executive ?search|search ?(group|partners|firm|associates)|placement|(?<!re)search$/i;
const RECRUITER_WORDS = /\b(recruiter|recruiting|recruitment|talent acquisition|talent partner|sourcer|staffing|headhunter|search consultant)\b/i;
const IN_HOUSE_WORDS = /\b(join (us|our)|here at|we('re| are) (hiring|growing|expanding)|our team is (hiring|growing|looking)|talent acquisition)\b/i;
const CLIENT_WORDS = /\b(my|our) client\b|\bon behalf of (a|my|our)\b|\bclient of (mine|ours)\b/i;

const REASONS_FOR = [
  [3, ({ agency }) => agency],
  [3, ({ text }) => CLIENT_WORDS.test(text)],
  [3, ({ relay }) => relay],
  [2, ({ text, senderName }) => RECRUITER_WORDS.test(`${senderName} ${text}`)],
  [1, ({ text }) => /\b(opportunity|position|role|opening)\b/i.test(text)],
  [1, ({ text }) => /\byour (background|experience|profile|resume|résumé)\b/i.test(text)],
  [1, ({ text }) => /\b(quick|brief|intro\w*) (call|chat)\b|open to (a|new|hearing|exploring|discussing)\b|\bavailab(le|ility)\b/i.test(text)],
  [1, ({ role }) => Boolean(role)],
];

const REASONS_AGAINST = [
  [8, ({ text }) => /\b(thank you|thanks) for (applying|your application|your interest in)|application (was |has been )?(received|submitted|viewed)|we('ve| have)? received your application/i.test(text)],
  [8, ({ text, address }) => /\bjob alert|jobs? (for you|you may|matching)|new jobs\b|recommended jobs|\d+\+? (new )?jobs\b/i.test(text) || /job-?alerts?|jobs-(noreply|listings)|alert@/i.test(address)],
  [4, ({ address, relay }) => !relay && /no-?reply|do-?not-?reply|notifications?@|newsletter|marketing@/i.test(address)],
  [2, ({ text }) => /\b(webinar|% off|sale ends|view in browser|weekly digest)\b/i.test(text)],
];

const LIKELY = 4;

// ---- who ----

function domainLabel(address) {
  const parts = (address.split('@')[1] ?? '').toLowerCase().split('.');
  const label = parts.at(-2) ?? '';
  return FREE_MAIL.test(label) ? '' : label;
}

/** "northsidesearch" -> "Northside Search", if the email spells it out somewhere. */
function spellOut(label, text) {
  if (!label) return '';
  const words = text.match(/[\p{L}\d&+.'’]+/gu) ?? [];
  const squash = (list) => list.join('').toLowerCase().replace(/[^a-z\d]/g, '');
  for (let start = 0; start < words.length; start += 1) {
    if (!/^[\p{Lu}\d]/u.test(words[start])) continue;
    for (let size = 1; size <= 5; size += 1) {
      const phrase = words.slice(start, start + size);
      const squashed = squash(phrase);
      if (squashed === label) return phrase.join(' ').replace(/[.,]$/, '');
      if (squashed.length > label.length) break;
    }
  }
  return titleCase(label);
}

export function describeRecruiter({ name, firm, email }) {
  const who = [name, firm].filter(Boolean).join(', ');
  if (!email) return who;
  return who ? `${who} (${email})` : email;
}

// ---- what ----

const JOB_NOUN = String.raw`(?:Accountant|Accounting|Analyst|Controller|Comptroller|Manager|Associate|Director|Engineer|Developer|Designer|Administrator|Specialist|Auditor|Coordinator|Consultant|Officer|Architect|Scientist|Strategist|Supervisor|Lead|CFO|VP|Vice President|President|Partner)`;
const TITLE_WORD = String.raw`(?:[A-Z][\w/&.-]*|of|and|&)`;
const SPACE = String.raw`[^\S\n]+`;
const ROLE = new RegExp(String.raw`(?:${TITLE_WORD}${SPACE}){0,5}${JOB_NOUN}s?\b(?:${SPACE}(?:I{1,3}|IV)\b)?(?:,?${SPACE}(?:of${SPACE})?(?:Fund|Finance|Tax|Accounting|Operations|FP&A|Reporting)\b(?:${SPACE}(?:Accounting|Operations|Reporting)\b)?)?`, 'g');
const NOT_A_ROLE = /recruit|talent|staffing|search|account (manager|executive)|sourc|client|practice|branch|hiring/i;
const LEAD_IN = /^(?:(?:re|fwd?|new|exciting|great|urgent|immediate|confidential|opportunity|role|position|job|opening|the|a|an|for|hi|hello|dear|our|and|of|&|hiring|remote|hybrid|chicago)[:\s-]+)+/i;

function findRole(text) {
  for (const [match] of text.matchAll(ROLE)) {
    const role = clean(match.replace(LEAD_IN, ''));
    if (role.includes(' ') || /^(Controller|Comptroller|CFO|Accountant|Auditor)$/.test(role)) {
      if (!NOT_A_ROLE.test(role)) return role;
    }
  }
  return '';
}

const NAME = String.raw`([A-Z][\w&.'’-]*(?:[^\S\n]+(?:[A-Z][\w&.'’-]*|of|&|and)){0,4})`;
const COMPANY_IN_BODY = [
  new RegExp(String.raw`\b(?:[Mm]y|[Oo]ur) client,?[^\S\n]+${NAME}`),
  new RegExp(String.raw`\b(?:role|position|opportunity|opening|job)[^\S\n]+(?:is[^\S\n]+)?(?:with|at)[^\S\n]+${NAME}`),
];
const COMPANY_IN_SUBJECT = new RegExp(String.raw`(?:\bat|\bwith|@)[^\S\n]+${NAME}`);
const NOT_A_COMPANY = /^(a|an|the|my|our|your|you|is|has|this|chicago|new york|i|we|top|leading|large|private|growing|global|boutique|january|february|march|april|may|june|july|august|september|october|november|december|(mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;

function findClient(subject, body, firm) {
  const candidates = [subject.match(COMPANY_IN_SUBJECT), ...COMPANY_IN_BODY.map((pattern) => body.match(pattern))];
  for (const match of candidates) {
    const name = clean(match?.[1]).replace(/[.,]+$/, '').replace(/\s+(and|of|&)$/, '');
    if (name && !NOT_A_COMPANY.test(name) && normalize(name) !== normalize(firm)) return name;
  }
  return '';
}

function findLocation(text) {
  return clean(text.match(/\b[A-Z][a-z]+(?:[^\S\n][A-Z][a-z]+)?, (?:IL|NY|CA|TX|MA|CT|NJ|FL|GA|PA|WI|IN|MI|OH|MN|CO|WA|NC|VA|DC|MD|AZ|MO|TN)\b/)?.[0]);
}

/**
 * @param {{senderName: string, senderEmail: string, subject: string, body: string}} email
 */
export function readRecruiterEmail({ senderName, senderEmail, subject, body }) {
  const address = clean(senderEmail).toLowerCase();
  // LinkedIn InMail arrives from a shared address, so only the name is theirs.
  const relay = /@(\w+\.)?linkedin\.com$/.test(address) && /inmail|hit-reply|messag/i.test(address);
  const name = clean(senderName).replace(/ (via|on) LinkedIn$/i, '').replace(/^["']|["']$/g, '');
  const text = `${subject}\n${body}`;
  const label = relay ? '' : domainLabel(address);
  const firm = spellOut(label, body);
  const agency = AGENCIES.includes(label) || [label, firm].some((name) => AGENCY_WORDS.test(name));
  const role = findRole(subject) || findRole(body);

  const facts = { address, senderName: name, text, agency, relay, role };
  const total = (reasons) => reasons.reduce((sum, [points, applies]) => sum + (applies(facts) ? points : 0), 0);
  const score = total(REASONS_FOR) - total(REASONS_AGAINST);

  const client = findClient(clean(subject), body, firm);
  // Only call the sender's firm the employer when the email says so. A wrong
  // company in the tracker is worse than a blank one.
  const inHouse = Boolean(label) && !agency && !CLIENT_WORDS.test(text) && IN_HOUSE_WORDS.test(text);
  const email = relay ? '' : address;
  return {
    likely: score >= LIKELY,
    score,
    email,
    name,
    clientHidden: !client && !inHouse,
    fields: {
      company: client || (inHouse ? firm : ''),
      role,
      location: findLocation(text),
      salary: findSalary(text),
      workArrangement: findWorkArrangement(text),
      recruiter: describeRecruiter({ name: name === address ? '' : name, firm, email }),
      source: 'Recruiter',
      status: 'Not Yet Applied',
    },
  };
}
