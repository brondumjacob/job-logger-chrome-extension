/** Starts the popup: reads the open tab, fills the form and wires the controls. */

import { UNNAMED_COMPANY } from '../shared/constants.js';
import { disconnect, refreshAccount, signIn } from './account.js';
import { $ } from './dom.js';
import { autofill, enter, restoreForm, setUpForm } from './form.js';
import { readyToSave, showError, showNote } from './messages.js';
import { activeTab, keepDraft, loadDraft, loadTyped, readTab } from './page.js';
import { offerUndisclosed, searchGmail, showOpenEmail, showRecruiterList } from './recruiters.js';
import { lastSave, resumeSave, showProblemElsewhere, submit } from './saving.js';
import { state } from './state.js';
import { checkCompany } from './tracked.js';

/** A page that is still loading is read once it is done. */
const SLOW_MS = 400;

function onEdit() {
  offerUndisclosed();
  readyToSave();
  keepDraft();
}

function useUndisclosed() {
  enter('company', UNNAMED_COMPANY);
  onEdit();
  $('role').focus();
}

function toggleSettings() {
  $('settings').hidden = !$('settings').hidden;
  $('settings-toggle').setAttribute('aria-expanded', String(!$('settings').hidden));
  $('settings').scrollIntoView({ block: 'nearest' });
}

function showPage(page) {
  if (page.job) autofill(page.job);
  if (page.kind === 'blocked') showNote('This page could not be read. Fill in the details yourself.', { info: true });
  if (page.kind === 'posting' && !page.certain) showNote('This may not be a job posting. Check the details.', { info: true });
  if (page.view === 'message') showOpenEmail(page.message);
  if (page.view === 'list') showRecruiterList(page);
}

function setUpControls() {
  setUpForm(onEdit);
  $('job').addEventListener('submit', submit);
  for (const field of ['company', 'role']) $(field).addEventListener('change', checkCompany);
  $('google').addEventListener('click', signIn);
  $('disconnect').addEventListener('click', disconnect);
  $('settings-toggle').addEventListener('click', toggleSettings);
  $('undisclosed').addEventListener('click', useUndisclosed);
  $('duplicate-cancel').addEventListener('click', () => $('duplicate').close());
  for (const id of ['gmail-search', 'recruiter-search']) $(id).addEventListener('click', searchGmail);
}

async function start() {
  setUpControls();
  state.tab = await activeTab();
  // Google can be slow to answer, and nothing in the form depends on it.
  const account = refreshAccount();
  account.catch(() => {});
  const reading = readTab(state.tab);
  const [draft, previous, kept] = await Promise.all([loadDraft(), lastSave(), loadTyped()]);
  state.typed = kept;
  const typed = previous?.form ?? draft;
  if (typed) {
    state.picked = typed.picked ?? '';
    restoreForm(typed);
  }
  const slow = setTimeout(showNote, SLOW_MS, 'Reading this page…', { info: true });
  const page = await reading;
  clearTimeout(slow);
  showNote('');
  showPage(page);
  if (previous) {
    await resumeSave(previous);
  } else {
    await showProblemElsewhere();
  }
  await account;
  await checkCompany();
}

start().catch((err) => showError(`Something went wrong while opening: ${err.message}`));
