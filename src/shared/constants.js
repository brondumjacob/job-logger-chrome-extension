/** Column layout and dropdown vocabulary, shared by the popup and the service worker. */

export const COLUMNS = [
  { key: 'status', header: 'Status' },
  { key: 'dateApplied', header: 'Date Applied' },
  { key: 'company', header: 'Company' },
  { key: 'role', header: 'Role' },
  { key: 'tier', header: 'Tier' },
  { key: 'salary', header: 'Salary Range' },
  { key: 'location', header: 'Location' },
  { key: 'workArrangement', header: 'Work Arrangement' },
  { key: 'source', header: 'Source' },
  { key: 'recruiter', header: 'Recruiter' },
  { key: 'keyDetails', header: 'Key Details' },
  { key: 'nextSteps', header: 'Next Steps' },
  { key: 'notes', header: 'Notes' },
  { key: 'url', header: 'URL' },
];

export const TAB_NAME = 'Applications';
export const TRACKER_TITLE = 'Job Application Tracker';

export const STATUS_GROUPS = {
  Common: ['Applied', 'Not Yet Applied', 'Phone Screen', 'Interview Scheduled', 'Rejected'],
  More: ['Interviewing', 'Interview 1', 'Interview 2', 'Final Round', 'Offer', 'Withdrawn', 'Ghosted'],
};

export const SOURCE_GROUPS = {
  Common: ['LinkedIn', 'Indeed', 'Company Website', 'Recruiter', 'Referral'],
  More: ['Glassdoor', 'Greenhouse', 'Lever', 'Workday', 'Other'],
};

export const TIERS = ['Tier 1', 'Tier 2', 'Tier 3'];
export const WORK_ARRANGEMENTS = ['Remote', 'Hybrid', 'On-site'];

/** The status of a job a recruiter wrote about, before the user applies. */
export const LEAD_STATUS = 'Not Yet Applied';
export const UNNAMED_COMPANY = 'Undisclosed';

export const DEFAULTS = { status: 'Applied', tier: 'Tier 2' };

/** Error codes the popup turns into a next step. */
export const ERROR = {
  AUTH: 'auth',
  MISSING: 'missing',
  LAYOUT: 'layout',
  CHANGED: 'changed',
  OFFLINE: 'offline',
  /** Google stopped answering after a save was sent, so nobody knows if it landed. */
  UNSURE: 'unsure',
  OTHER: 'other',
};

/** How a save is going, as kept in session storage. */
export const SAVE = { PENDING: 'pending', DONE: 'done', FAILED: 'failed' };

/** A save still pending after this was cut off. Creating, reading, saving and checking wait up to 20 seconds each. */
export const PENDING_LIMIT_MS = 120_000;
