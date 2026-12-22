import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRecruiterEmail } from '../src/page/recruiter.js';

const AGENCY = {
  senderName: 'Dana Reyes',
  senderEmail: 'dreyes@northsidesearch.com',
  subject: 'Senior Fund Accountant opportunity - Chicago',
  body: `Hi there,

I came across your background and have a hybrid role that may fit. My client, Golub Capital, is hiring a Senior Fund Accountant in Chicago, IL.
Base is $95,000 - $115,000. Are you open to a quick call this week?

Dana Reyes
Senior Recruiter
Northside Search
312-555-0100`,
};

test('an agency email fills the whole form', () => {
  const { likely, email, clientHidden, fields } = readRecruiterEmail(AGENCY);
  assert.equal(likely, true);
  assert.equal(email, 'dreyes@northsidesearch.com');
  assert.equal(clientHidden, false);
  assert.deepEqual(fields, {
    company: 'Golub Capital',
    role: 'Senior Fund Accountant',
    location: 'Chicago, IL',
    salary: '$95,000 - $115,000',
    workArrangement: 'Hybrid',
    recruiter: 'Dana Reyes, Northside Search (dreyes@northsidesearch.com)',
    source: 'Recruiter',
    status: 'Not Yet Applied',
  });
});

test('an unnamed client is left blank, never guessed', () => {
  for (const phrase of ['My client is a leading private equity firm', 'Our client, a boutique hedge fund, is hiring', 'I have a role with a large asset manager']) {
    const { clientHidden, fields } = readRecruiterEmail({ ...AGENCY, body: `${phrase}.\nDana\nNorthside Search` });
    assert.equal(fields.company, '', phrase);
    assert.equal(clientHidden, true, phrase);
  }
});

test('an in-house recruiter means their own company', () => {
  const { likely, fields } = readRecruiterEmail({
    senderName: 'Sam Ortiz',
    senderEmail: 'sam.ortiz@careers.citadel.com',
    subject: 'Fund Accounting Manager at Citadel',
    body: "Hi, I'm on the talent acquisition team here at Citadel. Your experience stood out for this role.",
  });
  assert.equal(likely, true);
  assert.equal(fields.company, 'Citadel');
  assert.equal(fields.role, 'Fund Accounting Manager');
});

test('an unknown firm is not assumed to be the employer', () => {
  const { likely, clientHidden, fields } = readRecruiterEmail({
    senderName: 'Kim Wu', senderEmail: 'kim@brightpath.com', subject: 'Controller opportunity', body: 'I am a recruiter with an opening at a private equity firm. Your resume fits.',
  });
  assert.equal(likely, true);
  assert.equal(fields.company, '');
  assert.equal(clientHidden, true);
});

test('LinkedIn InMail keeps the person and drops the shared address', () => {
  const { likely, email, fields } = readRecruiterEmail({
    senderName: 'Priya Shah via LinkedIn',
    senderEmail: 'inmail-hit-reply@linkedin.com',
    subject: 'Controller opportunity',
    body: 'Hi, are you open to a new role?',
  });
  assert.equal(likely, true);
  assert.equal(email, '');
  assert.equal(fields.recruiter, 'Priya Shah');
  assert.equal(fields.company, '');
});

test('a recruiter on a personal address is still found', () => {
  const { likely, fields } = readRecruiterEmail({
    senderName: 'Lee Park', senderEmail: 'leepark@gmail.com', subject: 'Tax Manager role', body: 'I am a recruiter. My client needs help.',
  });
  assert.equal(likely, true);
  assert.equal(fields.recruiter, 'Lee Park (leepark@gmail.com)');
});

const NOT_RECRUITERS = {
  'job alert': ['LinkedIn Job Alerts', 'jobalerts-noreply@linkedin.com', '“fund accountant”: Golub Capital - Fund Accountant and more', '30+ new jobs in Chicago match your preferences'],
  'application received': ['Workday', 'acme@myworkday.com', 'Thank you for applying to Acme', 'We received your application for the Fund Accountant position. Our talent acquisition team will review your background.'],
  'agency application receipt': ['Robert Half', 'noreply@roberthalf.com', 'Application received', 'Your application for the Staff Accountant role was received.'],
  friend: ['Alex', 'alex@gmail.com', 'Dinner on Friday', 'Are you available at 7?'],
  newsletter: ['Morning Brew', 'crew@morningbrew.com', 'The role of rates', 'View in browser. Markets rallied.'],
  store: ['Target', 'marketing@target.com', 'A great opportunity: 20% off', 'Sale ends Sunday'],
  rejection: ['Citadel Recruiting', 'recruiting@citadel.com', 'Your application', 'Thank you for your time. We have decided to move forward with other candidates for the Fund Accountant role.'],
  'polite rejection': ['Dana Reyes', 'dana@northsidesearch.com', 'Controller role', 'Unfortunately my client is not moving forward. I will keep your resume.'],
  'ZipRecruiter alert': ['ZipRecruiter', 'phil@ziprecruiter.com', 'Fund Accountant opening at Acme', 'Your profile matches this role. Apply now.'],
  lawyer: ['Pat Stone', 'pat@stonelaw.com', 'Settlement', 'Our client rejects your position. Opposing counsel will respond.'],
  colleague: ['Jo Kim', 'jo@acme.com', 'Q3 report', 'The Finance Manager needs your numbers by noon. Quick call?'],
};

for (const [name, [senderName, senderEmail, subject, body]] of Object.entries(NOT_RECRUITERS)) {
  test(`not a recruiter: ${name}`, () => {
    const { likely, score } = readRecruiterEmail({ senderName, senderEmail, subject, body });
    assert.equal(likely, false, `score ${score}`);
  });
}

const ROLES = [
  ['Re: Exciting Opportunity: Assistant Controller', 'Assistant Controller'],
  ['Director of Fund Accounting - hybrid', 'Director of Fund Accounting'],
  ['Senior Associate, Fund Accounting', 'Senior Associate, Fund Accounting'],
  ['FP&A Manager with Acme Partners', 'FP&A Manager'],
  ['VP of Finance', 'VP of Finance'],
  ['Checking in', ''],
];
for (const [subject, role] of ROLES) {
  test(`role in "${subject}"`, () => {
    assert.equal(readRecruiterEmail({ ...AGENCY, subject, body: 'Thanks,\nDana Reyes\nRecruiting Manager\nNorthside Search' }).fields.role, role);
  });
}

test('empty email does not throw', () => {
  assert.equal(readRecruiterEmail({ senderName: '', senderEmail: '', subject: '', body: '' }).likely, false);
});

const read = (changes) => readRecruiterEmail({ ...AGENCY, subject: 'Senior Accountant opportunity', ...changes }).fields;

const COMPANIES = [
  ['My client, Fortune 500 manufacturer, is hiring.', ''],
  ['A role with NYC hedge fund.', ''],
  ['A position at Series B startup Foo.', ''],
  ['My client, Based in Chicago, seeks an accountant.', ''],
  ['A role here at Northside Search.', ''],
  ['My client Citadel Securities. We need CPAs.', 'Citadel Securities'],
  ['My client J.P. Morgan is hiring.', 'J.P. Morgan'],
  ['The role is at Golub Capital. They want CPAs.', 'Golub Capital'],
];
for (const [body, company] of COMPANIES) {
  test(`company in "${body}"`, () => assert.equal(read({ body }).company, company));
}

const SUBJECTS = [
  ['Quick call with Jacob - Senior Accountant role', ''],
  ['Senior Accountant role - call at Noon?', ''],
  ['Fund Accountant with CPA', ''],
  ['Your background as Senior Analyst at Morgan Stanley', ''],
  ['Senior Accountant @ Golub Capital | $120k', 'Golub Capital'],
];
for (const [subject, company] of SUBJECTS) {
  test(`company in subject "${subject}"`, () => assert.equal(read({ subject, body: 'My client is hiring.' }).company, company));
}

const HIRING = 'Join our team at Ramp. Your experience looks great.\nJane\nTalent Acquisition';
const SENDERS = [
  ['jane@barclays.co.uk', HIRING.replace('Ramp', 'Barclays'), 'Barclays'],
  ['jane@hire.lever.co', HIRING, 'Ramp'],
  ['jane@us.greenhouse-mail.io', 'Join our team. Your experience looks great.', ''],
  ['jane@unlisted.com', 'A PE firm is hiring. Your experience looks great.\nJane\nTalent Acquisition Consultant', ''],
];
for (const [senderEmail, body, company] of SENDERS) {
  test(`employer of ${senderEmail}`, () => assert.equal(read({ senderName: 'Jane Doe', senderEmail, body }).company, company));
}

test("the recruiter's own title, address and current jobs are not the opening", () => {
  const subject = 'Opportunity';
  assert.equal(read({ subject, body: 'I am a Senior Manager at Northside. My client needs a Senior Accountant.' }).role, 'Senior Accountant');
  assert.equal(read({ subject, body: 'I saw your work as Fund Accountant at Citco. I need a Controller.' }).role, 'Controller');
  assert.equal(read({ subject, body: 'Do you have your CPA. Senior Accountant needed' }).role, 'Senior Accountant');
  assert.equal(read({ body: 'My client is in Boston.\nDana\nNorthside Search\n1 Wacker Dr, Chicago, IL' }).location, '');
});

test('places and work arrangements are read whole', () => {
  const { location, workArrangement } = read({ body: 'A role in New York City, NY. This is not a remote role; on-site 5 days.' });
  assert.equal(location, 'New York City, NY');
  assert.equal(workArrangement, 'On-site');
});

test('a hostile email cannot stall the page', () => {
  const start = performance.now();
  for (const body of ['A'.repeat(1e5), `$${'1'.repeat(1e5)}`, 'Senior Fund Of '.repeat(1e4), 'A \n'.repeat(5e4)]) read({ body });
  assert.ok(performance.now() - start < 1000);
});

test('less usual recruiter wording is recognised', () => {
  const from = (changes) => readRecruiterEmail({ ...AGENCY, subject: 'Hello', ...changes });
  const retained = from({ senderEmail: 'kim@brightpath.com', body: 'Guggenheim Partners has retained us to find a Controller.' });
  assert.deepEqual([retained.likely, retained.fields.company], [true, 'Guggenheim Partners']);
  const interview = from({ senderEmail: 'kim@ramp.com', body: 'We would like to schedule an interview for the Controller role.' });
  assert.equal(interview.likely, true);
});

test('an in-house team is the employer, whichever way it is said', () => {
  for (const body of [
    "I'm on the recruiting team at Stripe and we have a Controller opening. Your background fits.",
    "I'm a recruiter. We're hiring a Controller at Stripe.",
    'I am a recruiter. There is a Controller role on our finance team.',
  ]) assert.equal(read({ senderName: 'Jane Doe', senderEmail: 'jane@stripe.com', body }).company, 'Stripe', body);
});

test('an interview invitation that thanks you for applying is still wanted', () => {
  const found = readRecruiterEmail({
    senderName: 'Jane Doe', senderEmail: 'jane@acme.com', subject: 'Fund Accountant interview',
    body: 'Thank you for your application. We would like to invite you to an interview for the role.',
  });
  assert.equal(found.likely, true);
});
