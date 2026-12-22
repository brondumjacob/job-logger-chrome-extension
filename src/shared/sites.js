/** Which addresses are job postings or Gmail, and how to store them. */

import { hostMatches } from './text.js';

const POSTING_PATHS = [
  ['linkedin.com', /^\/jobs\/(view|search|collections)/],
  ['indeed.com', /^\/(viewjob|jobs)/],
  ['boards.greenhouse.io', /\/jobs\//],
  ['job-boards.greenhouse.io', /\/jobs\//],
  ['jobs.lever.co', /^\/[^/]+\/[^/]+/],
  ['myworkdayjobs.com', /\/job\//],
  ['glassdoor.com', /^\/job-listing/],
];

export function parseUrl(text) {
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

export function isJobPosting(text) {
  const url = parseUrl(text);
  return Boolean(url) && POSTING_PATHS.some(
    ([domain, path]) => hostMatches(url.hostname, domain) && path.test(url.pathname),
  );
}

export const isGmail = (text) => parseUrl(text)?.hostname === 'mail.google.com';

/** The shortest link that still opens this posting, without tracking parameters. */
export function postingLink(text) {
  const url = parseUrl(text);
  if (!url) return '';
  if (hostMatches(url.hostname, 'linkedin.com')) {
    const id = url.searchParams.get('currentJobId') ?? url.pathname.match(/\/jobs\/view\/(?:.*-)?(\d+)/)?.[1];
    if (id) return `https://www.linkedin.com/jobs/view/${id}/`;
  }
  if (hostMatches(url.hostname, 'indeed.com')) {
    const id = url.searchParams.get('jk') ?? url.searchParams.get('vjk');
    if (id) return `${url.origin}/viewjob?jk=${id}`;
  }
  for (const name of [...url.searchParams.keys()]) {
    if (/^(utm_\w+|gh_src|lever-source|trk|refId|trackingId)$/.test(name)) url.searchParams.delete(name);
  }
  return url.href;
}

const RECRUITER_QUERY = [
  'newer_than:6m -from:me',
  '{recruiter recruiting staffing "talent acquisition" "my client" "our client" "your background" "your resume"}',
  '-from:{jobalerts-noreply jobs-noreply alert.indeed.com glassdoor.com ziprecruiter.com}',
  '-subject:{"thank you for applying" "application received"}',
].join(' ');

/** Gmail search for recruiter mail, in the account the tab is already showing. */
export function recruiterSearchLink(tabUrl) {
  const account = isGmail(tabUrl) ? parseUrl(tabUrl).pathname.match(/\/u\/\d+\//)?.[0] : null;
  return `https://mail.google.com/mail${account ?? '/u/0/'}#search/${encodeURIComponent(RECRUITER_QUERY)}`;
}
