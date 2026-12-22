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
