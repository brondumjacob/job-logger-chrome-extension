import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { readPosting } from '../src/page/job-boards.js';
import { isGmail, isJobPosting, postingLink, recruiterSearchLink } from '../src/shared/sites.js';
import { findSalary, findWorkArrangement, localDate, normalizeCompany } from '../src/shared/text.js';

const read = (url, body, title = '') =>
  readPosting(parseHTML(`<html><head><title>${title}</title></head><body>${body}</body></html>`).document, url);
const ld = (job) => `<script type="application/ld+json">${JSON.stringify(job)}</script>`;
const summary = ({ company, role, location, source }) => [company, role, location, source];

test('LinkedIn classic page', () => {
  const html = readFileSync(new URL('../e2e/linkedin.html', import.meta.url), 'utf8');
  const job = readPosting(parseHTML(html).document, 'https://www.linkedin.com/jobs/view/1/');
  assert.deepEqual(job, {
    company: '3 Bridge Networks', role: 'Senior Fund Accountant', location: 'Boston, MA',
    salary: '$150,000/yr + Bonus', workArrangement: 'Remote', source: 'LinkedIn', certain: true,
  });
});

test('LinkedIn page with hashed class names ignores the similar jobs', () => {
  const job = read('https://www.linkedin.com/jobs/view/1/', `
    <main><div><a href="/company/acme">Acme</a><p>Controller</p><span>Chicago, IL</span><span>$120K/yr - $140K/yr</span><span>Hybrid</span></div>
    <div><a href="/company/other">Other</a><span>Miami, FL</span><span>$50K/yr</span><span>Remote</span></div></main>`, '(3) Controller | Acme | LinkedIn');
  assert.deepEqual(summary(job), ['Acme', 'Controller', 'Chicago, IL', 'LinkedIn']);
  assert.equal(job.salary, '$120K/yr - $140K/yr');
  assert.equal(job.workArrangement, 'Hybrid');
});

test('LinkedIn job search with nothing open fills nothing', () => {
  assert.deepEqual(summary(read('https://www.linkedin.com/jobs/', '', 'Jobs | LinkedIn')), ['', '', '', 'LinkedIn']);
});

const PAGES = [
  ['Indeed', 'https://www.indeed.com/viewjob?jk=1', '<h1 data-testid="jobsearch-JobInfoHeader-title">Analyst - job post</h1><div data-testid="inlineHeader-companyName">Acme</div><div data-testid="job-location">Chicago, IL</div>', ['Acme', 'Analyst', 'Chicago, IL', 'Indeed']],
  ['Greenhouse', 'https://job-boards.greenhouse.io/acme/jobs/1', '<img class="logo" alt="Acme Logo"><div class="job__title"><h1>Analyst</h1></div><div class="job__location">NYC</div>', ['Acme', 'Analyst', 'NYC', 'Greenhouse']],
  ['old Greenhouse', 'https://boards.greenhouse.io/acme-co/jobs/1', '<h1 class="app-title">Analyst</h1><div class="location">NYC</div>', ['Acme Co', 'Analyst', 'NYC', 'Greenhouse']],
  ['Lever', 'https://jobs.lever.co/acme/1', '<div class="posting-headline"><h2>Analyst</h2></div><div class="posting-categories"><div class="location">Chicago</div></div>', ['Acme', 'Analyst', 'Chicago', 'Lever']],
  ['Workday', 'https://acme.wd5.myworkdayjobs.com/x/job/1', `${ld({ '@type': 'JobPosting', title: 'Analyst', hiringOrganization: { name: 'Acme LLC' }, jobLocation: { address: { addressLocality: 'Chicago' } } })}<dl data-automation-id="locations"><dt>locations</dt><dd>Chicago, IL</dd></dl>`, ['Acme LLC', 'Analyst', 'Chicago, IL', 'Workday']],
  ['Glassdoor', 'https://www.glassdoor.com/job-listing/1', '<h1>Analyst</h1><div data-test="employer-name">Acme</div><div data-test="location">Chicago</div>', ['Acme', 'Analyst', 'Chicago', 'Glassdoor']],
  ['a company site', 'https://careers.acme.com/1', '<h1>Analyst</h1>', ['Acme', 'Analyst', '', 'Company Website']],
];
for (const [name, url, body, expected] of PAGES) {
  test(`reads ${name}`, () => assert.deepEqual(summary(read(url, body)), expected));
}

test('structured data gives pay, place and remote work', () => {
  const job = read('https://acme.com/job', `${ld({ broken: 1 })}<script type="application/ld+json">{oops</script>${ld({ '@graph': [{
    '@type': ['JobPosting'], title: 'Analyst', hiringOrganization: 'Acme', jobLocationType: 'TELECOMMUTE',
    jobLocation: [{ address: 'Chicago' }],
    baseSalary: { currency: 'USD', value: { minValue: 90000, maxValue: '110000', unitText: 'YEAR' } },
  }] })}`);
  assert.deepEqual(job, {
    company: 'Acme', role: 'Analyst', location: 'Chicago', salary: '$90,000 - $110,000', workArrangement: 'Remote', source: 'Company Website', certain: true,
  });
});

test('hourly and foreign pay', () => {
  const pay = (baseSalary) => read('https://acme.com/job', ld({ '@type': 'JobPosting', title: 'A', baseSalary })).salary;
  assert.equal(pay({ value: { value: 45, unitText: 'HOUR' } }), '$45 per hour');
  assert.equal(pay({ currency: 'EUR', value: 50000 }), '');
});

test('a page that may not be a job is marked uncertain', () => {
  assert.equal(read('https://news.com/', '<h1>Hi</h1>').certain, false);
});

test('job posting addresses', () => {
  for (const url of ['https://www.linkedin.com/jobs/view/1', 'https://job-boards.greenhouse.io/a/jobs/1', 'https://a.wd1.myworkdayjobs.com/en/job/x',
    'https://www.glassdoor.com/job-listing/x', 'https://www.indeed.com/viewjob?jk=1', 'https://boards.greenhouse.io/a/jobs/1', 'https://jobs.lever.co/a/1']) {
    assert.ok(isJobPosting(url), url);
  }
  for (const url of ['https://notlinkedin.com/jobs/view/1', 'https://x.com/?u=linkedin.com/jobs/view', 'https://www.linkedin.com/feed/', 'chrome://newtab', undefined]) {
    assert.ok(!isJobPosting(url), url);
  }
  assert.ok(isGmail('https://mail.google.com/mail/u/0/'));
  assert.ok(!isGmail('https://mail.google.com.evil.com/'));
});

test('links are shortened to the posting', () => {
  assert.equal(postingLink('https://www.linkedin.com/jobs/search/?currentJobId=42&trk=x'), 'https://www.linkedin.com/jobs/view/42/');
  assert.equal(postingLink('https://www.linkedin.com/jobs/view/analyst-at-acme-42?refId=x'), 'https://www.linkedin.com/jobs/view/42/');
  assert.equal(postingLink('https://www.indeed.com/jobs?q=a&vjk=9f'), 'https://www.indeed.com/viewjob?jk=9f');
  assert.equal(postingLink('https://acme.com/job?id=7&utm_source=x'), 'https://acme.com/job?id=7');
  assert.equal(postingLink('chrome://extensions'), '');
});

test('the Gmail search stays in the open account', () => {
  assert.match(recruiterSearchLink('https://mail.google.com/mail/u/2/#inbox'), /^https:\/\/mail\.google\.com\/mail\/u\/2\/#search\/newer_than/);
  assert.match(recruiterSearchLink('https://acme.com/u/5/'), /\/u\/0\/#search/);
});

test('pay in free text', () => {
  const cases = [
    ['Pay is $90,000 - $110,000 plus bonus', '$90,000 - $110,000'], ['$120K–$150K', '$120K–$150K'], ['from $95k to 110k', '$95k to 110k'],
    ['$45/hr', '$45/hr'], ['$45 - $55 per hour', '$45 - $55 per hour'], ['$5 billion in assets', ''], ['a $250 gift card', ''], ['manages $100,000,000', ''],
  ];
  for (const [text, expected] of cases) assert.equal(findSalary(text), expected, text);
});

test('text helpers', () => {
  assert.equal(normalizeCompany('  ACME,  Inc. '), 'acme');
  assert.equal(localDate(new Date(2026, 0, 5, 23)), '2026-01-05');
  assert.equal(findWorkArrangement('On site'), 'On-site');
  assert.equal(findWorkArrangement('office'), '');
});

test('names escaped twice are read as written', () => {
  const job = read('https://acme.com/job', ld({ '@type': 'JobPosting', title: 'R&amp;amp;D Accountant', hiringOrganization: { name: 'Smith &amp; Co &#8211; O&#x27;Hare' } }));
  assert.deepEqual([job.role, job.company], ['R&D Accountant', "Smith & Co – O'Hare"]);
});

test('Indeed work arrangement and place are separated', () => {
  const at = (place) => {
    const { location, workArrangement } = read('https://www.indeed.com/viewjob?jk=1', `<div data-testid="job-location">${place}</div>`);
    return [location, workArrangement];
  };
  assert.deepEqual(at('Hybrid work in Chicago, IL 60601'), ['Chicago, IL', 'Hybrid']);
  assert.deepEqual(at('Remote in Boston, MA'), ['Boston, MA', 'Remote']);
  assert.deepEqual(at('Chicago, IL'), ['Chicago, IL', '']);
});

const PAY = [
  ['Pay is $35-40/hr on W2', '$35-40/hr'],
  ['Range: 90k-100k plus bonus', '90k-100k'],
  ['Offering up to $180K base', 'up to $180K'],
  ['Base salary: $95,000 plus bonus', '$95,000'],
  ['We raised up to $50K for charity', ''],
  ['A 10k-15k run', ''],
  ['Pay for $250,000,000 funds', ''],
  ['Funds of $50 - $100 million', ''],
  ['We manage $500,000,000 - $900,000,000 AUM', ''],
  ['A $50 - $100 million fund. Pay: $95,000 - $110,000.', '$95,000 - $110,000'],
];
for (const [text, pay] of PAY) test(`pay in "${text}"`, () => assert.equal(findSalary(text), pay));

test('remote work that is ruled out is not remote', () => {
  for (const text of ['Remote is not possible', 'Remote work is not available', "Remote isn't an option", 'This is not a remote role']) {
    assert.equal(findWorkArrangement(text), '', text);
  }
  assert.equal(findWorkArrangement('This role is remote. Travel is not needed.'), 'Remote');
});

test('damaged job data is left blank', () => {
  const job = read('https://acme.com/job', ld({
    '@type': 'JobPosting', title: { a: 1 }, hiringOrganization: { name: ['x', {}] }, baseSalary: { value: { minValue: '1e999' } },
  }));
  assert.doesNotMatch(JSON.stringify(job), /object Object|∞/);
});

test('a company site with a two-part ending is named after the company', () => {
  assert.equal(read('https://careers.acme.co.uk/jobs/1', '<h1>Accountant</h1>').company, 'Acme');
});
