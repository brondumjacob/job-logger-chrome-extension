/**
 * Decides whether an email is from a recruiter and pulls out the job it is
 * about. Pure text in, plain fields out: no page access, no network.
 */

import { clean, findSalary, findWorkArrangement, normalizeCompany, readable, siteLabel, titleCase } from '../shared/text.js';

const FREE_MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|aol|proton|protonmail|msn)$/;

/** Hiring software that sends mail for its customers. The address says nothing about the employer. */
const HIRING_SOFTWARE = /^(lever|greenhouse|greenhouse-mail|ashbyhq|icims|workday|myworkday|smartrecruiters|jobvite|workable|workablemail|bamboohr|successfactors|taleo|gem|breezy|recruitee|teamtailor)$/;

/** They send alerts and relay mail; "ZipRecruiter" is not a recruiter. */
const JOB_BOARDS = /^(ziprecruiter|indeed|indeedemail|glassdoor|monster|dice|careerbuilder)$/;

const AGENCIES = [
  'roberthalf', 'michaelpage', 'pagegroup', 'randstad', 'kforce', 'insightglobal', 'lasallenetwork', 'beaconhillstaffing',
  'adecco', 'aerotek', 'teksystems', 'vaco', 'highspring', 'ledgent', 'selbyjennings', 'phaidon', 'parkerlynch',
  'cfstaffing', 'jobot', 'cybercoders', 'hays', 'kellyservices', 'manpower', 'experis', 'accountingprincipals',
  'addisongroup', 'kornferry', 'brilliantstaffing', 'brilliantfs', 'bvassociates', 'larsonmaddox', 'glocap', 'hireart',
  'lhh', 'beaconhill', 'solomonpage', 'tandymgroup', 'apexsystems', 'collabera', 'mondo', 'harnham', 'creativecircle',
];

const AGENCY_WORDS = /staffing|recruit|talent|headhunt|executive ?search|search ?(group|partners|firm|associates)|placement|(?<!re)search$/i;
const RECRUITER_WORDS = /\b(recruiter|recruiting|recruitment|talent acquisition|talent partner|sourcer|staffing|headhunter|search consultant)\b/i;
const IN_HOUSE_WORDS = /\b(join us|join our (\w+ )?team|here at|(we are|we['’]re|our team is) (growing|hiring)|(role|position|opening) on our|our (finance|accounting|tax|operations) team|(recruiting|recruitment|talent|talent acquisition|people) team at)\b/i;
const CLIENT_WORDS = /\b(my|our) client\b|\bon behalf of (a|my|our)\b|\bclient of (mine|ours)\b|\b(retained|engaged) us\b|\bretained by\b/i;
/** Lawyers and accountants have clients too, so the email must also be about a job. */
const JOB_WORDS = /\b(role|hiring|hire|candidates?|opening|opportunit(y|ies)|recruit\w*|cpas?|your (background|experience|resume))\b/i;
const INTERVIEW = /\binvite you to (an? )?(\w+ )?interview|\bschedule (an?|your) (\w+ )?(interview|phone screen)\b/i;

const REASONS_FOR = [
  [3, ({ agency }) => agency],
  [3, ({ text, role }) => CLIENT_WORDS.test(text) && (Boolean(role) || JOB_WORDS.test(text))],
  [3, ({ text }) => INTERVIEW.test(text)],
  [3, ({ relay }) => relay],
  [2, ({ text, senderName }) => RECRUITER_WORDS.test(`${senderName} ${text}`)],
  [1, ({ text }) => /\b(opportunity|position|role|opening)\b/i.test(text)],
  [1, ({ text }) => /\byour (background|experience|profile|resume|résumé)\b/i.test(text)],
  [1, ({ text }) => /\b(quick|brief|intro\w*) (call|chat)\b|open to (a|new|hearing|exploring|discussing)\b|\bavailab(le|ility)\b/i.test(text)],
  [1, ({ role }) => Boolean(role)],
];

const REASONS_AGAINST = [
  [8, ({ text }) => /\b(not (be )?(moving|move|proceed\w*) forward|(move|moving|proceed\w*) forward with (other|another)|other candidates|decided (not )?to (pursue|proceed)|position has been filled|not (been )?selected)\b/i.test(text)],
  [4, ({ label }) => JOB_BOARDS.test(label)],
  [3, ({ text, role }) => !role && /\b(attorney|litigation|counsel|settlement|plaintiff|lawsuit|deposition)\b/i.test(text)],
  [8, ({ text }) => !INTERVIEW.test(text) && /\b(thank you|thanks) for (applying|your application|your interest in)|application (was |has been )?(received|submitted|viewed)|we('ve| have)? received your application/i.test(text)],
  [8, ({ text, address }) => /\bjob alert|jobs? (for you|you may|matching)|new jobs\b|recommended jobs|\d+\+? (new )?jobs\b/i.test(text) || /job-?alerts?|jobs-(noreply|listings)|alert@/i.test(address)],
  [4, ({ address, relay }) => !relay && /no-?reply|do-?not-?reply|notifications?@|newsletter|marketing@/i.test(address)],
  [2, ({ text }) => /\b(webinar|% off|sale ends|view in browser|weekly digest)\b/i.test(text)],
];

const LIKELY = 4;

// ---- who ----

function domainLabel(address) {
  const label = siteLabel(address.split('@')[1] ?? '');
  return FREE_MAIL.test(label) || HIRING_SOFTWARE.test(label) ? '' : label;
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
const TITLE_WORD = String.raw`(?:[SJ]r\.|[A-Z][\w/&-]*(?:\.\w+)*|of|and|&)`;
const SPACE = String.raw`[^\S\n]+`;
const ROLE = new RegExp(String.raw`(?:${TITLE_WORD}${SPACE}){0,5}${JOB_NOUN}s?\b(?:${SPACE}(?:I{1,3}|IV)\b)?(?:,?${SPACE}(?:of${SPACE})?(?:Fund|Finance|Tax|Accounting|Operations|FP&A|Reporting)\b(?:${SPACE}(?:Accounting|Operations|Reporting)\b)?)?`, 'g');
const NOT_A_ROLE = /recruit|talent|staffing|search|account (manager|executive)|sourc|client|practice|branch|hiring/i;
const LEAD_IN = /^(?:(?:re|fwd?|new|exciting|great|urgent|immediate|confidential|opportunity|role|position|job|opening|the|a|an|for|hi|hello|dear|our|and|of|&|hiring|remote|hybrid|chicago)[:\s-]+)+/i;

/** "I am a Senior Manager", "your work as Fund Accountant": someone's current job, not the opening. */
const CURRENT_JOB = /\b(?:I am|I['’]m|(?:work|worked|working|background|experience|role|time|currently) as)\s+(?:an?\s+|the\s+)?$/i;

function findRole(text) {
  for (const { 0: match, index } of text.matchAll(ROLE)) {
    if (CURRENT_JOB.test(text.slice(Math.max(0, index - 40), index))) continue;
    const role = clean(match.replace(LEAD_IN, ''));
    if (role.includes(' ') || /^(Controller|Comptroller|CFO|Accountant|Auditor)$/.test(role)) {
      if (!NOT_A_ROLE.test(role)) return role;
    }
  }
  return '';
}

// A full stop ends a name, except in initials such as "J.P. Morgan".
const NAME_WORD = String.raw`(?:(?:[A-Z]\.)+|St\.|[A-Z][\w&'’-]*(?:\.\w+)*)`;
const NAME = String.raw`(${NAME_WORD}(?:[^\S\n]+(?:${NAME_WORD}|of|&|and)){0,4})`;
const OPENING = String.raw`(?:[Rr]ole|[Pp]osition|[Oo]pportunity|[Oo]pening|[Jj]ob)`;
const DEPARTMENT = String.raw`(?:Accounting|Finance|Tax|Operations|Reporting|FP&A)`;
const COMPANY_AFTER = [
  new RegExp(String.raw`\b(?:[Mm]y|[Oo]ur) client,?[^\S\n]+${NAME}`, 'g'),
  new RegExp(String.raw`\b(?:${OPENING}|${JOB_NOUN}s?|${DEPARTMENT})[^\S\n]+(?:is[^\S\n]+)?(?:with|at|@)[^\S\n]+${NAME}`, 'g'),
  new RegExp(String.raw`(?<![\w.])${NAME}[^\S\n]+has[^\S\n]+(?:retained|engaged)[^\S\n]+us\b`, 'g'),
];
const OWN_COMPANY_AFTER = new RegExp(String.raw`\b(?:here|team|us)[^\S\n]+at[^\S\n]+${NAME}`, 'g');
const NOT_A_COMPANY = /^(a|an|the|my|our|your|you|is|has|this|based|located|chicago|new york|nyc|i|we|top|leading|large|private|growing|global|boutique|big|fortune|series|pe|vc|cpa|mba|hybrid|remote|noon|january|february|march|april|may|june|july|august|september|october|november|december|(mon|tues|wednes|thurs|fri|satur|sun)day)\b|\b(experience|background|schedule|skills|benefits|bonus)$/i;
/** "NYC hedge fund", "Fortune 500": after a real name comes punctuation or one of these words. */
const AFTER_A_NAME = /^(?:$|[^\S\n]*[^\w\s]|\s*\n|\s+(?:is|are|has|have|was|will|would|in|for|to|as|on|that|which|who|and|or|with|at|by|from|located|based|seeks|seeking|needs|wants|looking|hiring|recently|just|currently|because|where|their|team)\b|\s+[A-Z])/;
const ABOUT_THE_READER = /\b(?:your|you are|you were|you['’]re|I am an?|I['’]m an?|I was an?)\b[^.!?\n]*$/i;

function findCompany(text, patterns, { firm, senderName }) {
  const taken = [firm, senderName, senderName.split(' ')[0]].map(normalizeCompany);
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const name = clean(match[1]).replace(/[,]+$/, '').replace(/\s+(and|of|&)$/, '');
      const before = text.slice(Math.max(0, match.index - 80), match.index);
      const rest = text.slice(match.index + match[0].length);
      const wrong = NOT_A_COMPANY.test(name) || taken.includes(normalizeCompany(name)) || AGENCY_WORDS.test(name)
        || !AFTER_A_NAME.test(rest) || (pattern !== patterns[0] && ABOUT_THE_READER.test(before));
      if (!wrong) return name;
    }
  }
  return '';
}

const PLACE = /\b[A-Z][a-z]+(?:[^\S\n][A-Z][a-z]+){0,2}, (?:IL|NY|CA|TX|MA|CT|NJ|FL|GA|PA|WI|IN|MI|OH|MN|CO|WA|NC|VA|DC|MD|AZ|MO|TN)\b/;
const BEFORE_PLACE = new RegExp(String.raw`^.*\b(?:${JOB_NOUN}|${OPENING}|${DEPARTMENT}|Hybrid|Remote|Office|Location)\s+`);

const findLocation = (text) => clean(text.match(PLACE)?.[0]).replace(BEFORE_PLACE, '');

/** The message without the signature, whose title and address are the recruiter's own. */
function withoutSignature(body, name) {
  const names = [name, name.split(' ')[0]].map((part) => part.toLowerCase()).filter(Boolean);
  const lines = body.split('\n');
  const end = lines.findLastIndex((line, i) => i > 0 && names.includes(clean(line).replace(/[,.]$/, '').toLowerCase()));
  return end > 0 ? lines.slice(0, end).join('\n') : body;
}

/**
 * @param {{senderName: string, senderEmail: string, subject: string, body: string, earlier?: string[]}} email
 *   `earlier` holds the same person's previous messages, newest first
 */
export function readRecruiterEmail({ senderName, senderEmail, subject: rawSubject, body: rawBody, earlier = [] }) {
  const subject = clean(readable(rawSubject));
  const bodies = [rawBody, ...earlier].map(readable);
  const body = bodies.join('\n');
  const address = clean(senderEmail).toLowerCase();
  // LinkedIn InMail arrives from a shared address, so only the name is theirs.
  const relay = /@(\w+\.)?linkedin\.com$/.test(address) && /inmail|hit-reply|messag/i.test(address);
  const name = clean(senderName).replace(/ (via|on) LinkedIn$/i, '').replace(/^["']|["']$/g, '');
  const text = `${subject}\n${body}`;
  const label = relay ? '' : domainLabel(address);
  const firm = spellOut(label, body);
  const agency = !JOB_BOARDS.test(label) && (AGENCIES.includes(label) || [label, firm].some((part) => AGENCY_WORDS.test(part)));
  // Every message has its own signature.
  const message = bodies.map((part) => withoutSignature(part, name)).join('\n');
  const role = findRole(subject) || findRole(message);

  const facts = { address, label, senderName: name, text, agency, relay, role };
  const total = (reasons) => reasons.reduce((sum, [points, applies]) => sum + (applies(facts) ? points : 0), 0);
  const score = total(REASONS_FOR) - total(REASONS_AGAINST);

  const known = { firm, senderName: name };
  const client = findCompany(subject, COMPANY_AFTER, known) || findCompany(message, COMPANY_AFTER, known);
  // Only call the sender's firm the employer when the email says so. A wrong
  // company in the tracker is worse than a blank one.
  const inHouse = !agency && !relay && !CLIENT_WORDS.test(text) && IN_HOUSE_WORDS.test(text);
  const own = inHouse ? firm || findCompany(message, [OWN_COMPANY_AFTER], known) : '';
  const email = relay ? '' : address;
  return {
    likely: score >= LIKELY,
    score,
    email,
    name,
    clientHidden: !client && !own,
    fields: {
      company: client || own,
      role,
      location: findLocation(`${subject}\n${message}`),
      salary: findSalary(text),
      workArrangement: findWorkArrangement(text),
      recruiter: describeRecruiter({ name: name === address ? '' : name, firm, email }),
      source: 'Recruiter',
      status: 'Not Yet Applied',
    },
  };
}
