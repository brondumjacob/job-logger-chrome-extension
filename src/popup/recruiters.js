/** Gmail: fill the form from the open email, or offer the recruiters in a list. */

import { recruiterSearchLink } from '../shared/sites.js';
import { $, make } from './dom.js';
import { autofill, clearEdited, restoreForm, snapshot } from './form.js';
import { readyToSave, showNote } from './messages.js';
import { keepDraft } from './page.js';
import { state } from './state.js';
import { checkCompany, describeAll, trackedBy } from './tracked.js';

/** What was typed for each listed email, so switching never mixes two jobs. */
const typed = new Map();

function noteForEmail({ subject, date }) {
  const day = date.split(/,? \d{1,2}:\d{2}/)[0];
  return `Email: ${subject}${day ? ` (${day})` : ''}`;
}

function fillFromEmail(email) {
  autofill({ ...email.fields, notes: noteForEmail(email), url: email.url }, { reset: true });
  state.clientHidden = email.clientHidden;
  offerUndisclosed();
}

/** Offered for as long as the email hides its client and nothing is typed instead. */
export function offerUndisclosed() {
  $('undisclosed').hidden = !state.clientHidden || Boolean($('company').value.trim());
}

const keyOf = ({ email, name, subject, date }) => [email || name, subject, date].join('|');

function pick(item) {
  const key = keyOf(item);
  if (key === state.picked) return;
  if (state.picked) {
    typed.set(state.picked, snapshot());
    clearEdited();
  }
  state.picked = key;
  for (const button of $('recruiter-list').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.key === key));
  }
  readyToSave();
  fillFromEmail(item);
  if (typed.has(key)) restoreForm(typed.get(key));
  offerUndisclosed();
  showNote('Filled in from the preview. If pay or location is missing, open the email and click the icon again.', { info: true });
  keepDraft();
  checkCompany();
}

function recruiterButton(item) {
  const button = make('button', 'recruiter', '');
  button.type = 'button';
  button.dataset.key = keyOf(item);
  button.setAttribute('aria-pressed', String(button.dataset.key === state.picked));
  button.append(
    make('span', 'recruiter-name', item.name || item.email),
    make('time', '', item.date.split(',').slice(0, 2).join(',')),
    make('span', 'recruiter-subject', item.subject),
  );
  button.addEventListener('click', () => pick(item));
  return button;
}

/** The list does not wait for Google Sheets; these marks appear when it answers. */
async function markTracked(recruiters, buttons) {
  const tracked = await trackedBy(recruiters.map(({ email }) => email));
  recruiters.forEach(({ email }, i) => {
    if (tracked[email]?.length) buttons[i].querySelector('time').replaceWith(make('span', 'badge', 'In tracker'));
  });
}

export function showRecruiterList({ recruiters, more, scanned }) {
  const buttons = recruiters.map(recruiterButton);
  const items = buttons.map((button) => {
    const li = document.createElement('li');
    li.append(button);
    return li;
  });
  $('recruiter-list').replaceChildren(...items);
  state.clientHidden = Boolean(recruiters.find((item) => keyOf(item) === state.picked)?.clientHidden);
  offerUndisclosed();
  let hint = items.length ? 'Choose one to fill in the form below.' : 'None found here.';
  if (!scanned) hint = 'No emails are showing. Open a message or your inbox, then open this again.';
  if (more) hint += ` ${more} more in this view.`;
  $('recruiter-hint').textContent = hint;
  $('recruiters').hidden = false;
  markTracked(recruiters, buttons);
}

export async function showOpenEmail(email) {
  if (!email) {
    showNote('No message from someone else is open here. Expand one, then open this again.', { info: true });
    return;
  }
  if (!email.likely) {
    showNote('This email does not look like it is from a recruiter.', { info: true });
    $('use-anyway').hidden = false;
    $('use-anyway').onclick = () => {
      $('use-anyway').hidden = true;
      showNote('');
      fillFromEmail(email);
      $('company').focus();
      checkCompany();
    };
    return;
  }
  fillFromEmail(email);
  const { [email.email]: rows = [] } = await trackedBy([email.email]);
  if (rows.length) {
    const jobs = rows.map(({ role, company, status }) => ({ role: `${role} at ${company}`, status }));
    showNote(`${email.name} is already in your tracker for ${describeAll(jobs)}.`);
  }
}

export function searchGmail() {
  const url = recruiterSearchLink(state.tab.url);
  if (state.tab.url?.startsWith('https://mail.google.com/')) chrome.tabs.update(state.tab.id, { url });
  else chrome.tabs.create({ url });
  window.close();
}
