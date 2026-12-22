/** Heads-ups about jobs and recruiters that are already in the tracker. */

import { $, setText } from './dom.js';
import { readForm } from './form.js';
import { ask } from './worker.js';

let latest = 0;

const signedIn = () => $('sign-in').hidden;

export function describe({ role, recruiter, status }) {
  const via = recruiter ? ` via ${recruiter}` : '';
  return `${role || 'a role'}${via}${status ? ` (${status})` : ''}`;
}

export function describeAll(entries) {
  const others = entries.length - 1;
  return `${describe(entries.at(-1))}${others ? ` and ${others} more` : ''}`;
}

/** A quiet note while filling in. Saving does its own check and reports errors. */
export async function checkCompany() {
  const { company, role, recruiter } = readForm();
  latest += 1;
  const request = latest;
  let text = '';
  if (company && signedIn()) {
    try {
      const { exact, sameCompany } = await ask('FIND_MATCHES', { job: { company, role, recruiter } });
      if (exact) text = `Already in your tracker: ${describe(exact)}.`;
      else if (sameCompany.length) text = `Also at ${company}: ${describeAll(sameCompany)}.`;
    } catch {
      // No answer is no heads-up. The last one was about another job.
    }
  }
  if (request === latest) setText($('company-note'), text);
}

/** Rows for each address. An unreachable tracker only costs the heads-up. */
export async function trackedBy(emails) {
  const known = emails.filter(Boolean);
  if (!known.length || !signedIn()) return {};
  return ask('FIND_RECRUITERS', { emails: known }).catch(() => ({}));
}
