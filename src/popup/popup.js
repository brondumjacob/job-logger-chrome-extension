/** Popup controller. Reads the open tab, fills the form and asks the worker to save. */

import { ERROR } from '../shared/constants.js';
import { recruiterSearchLink } from '../shared/sites.js';
import { $, make, setText } from './dom.js';
import {
  autofill, clearEdited, editedFields, enter, readForm, restoreForm, setUpForm, validate,
} from './form.js';
import { activeTab, dropDraft, loadDraft, readTab, saveDraft } from './page.js';

let tab = {};
let sheetUrl = '';
let matchRequest = 0;

class WorkerError extends Error {
  constructor({ code, error }) {
    super(error);
    this.code = code;
  }
}

async function ask(type, payload = {}) {
  const reply = await chrome.runtime.sendMessage({ type, ...payload });
  if (!reply?.ok) throw new WorkerError(reply ?? { code: ERROR.OTHER, error: 'The extension did not respond. Try again.' });
  return reply.result;
}

// ---- messages ----

function showNote(text, { info = false } = {}) {
  $('page-note').classList.toggle('info', info);
  setText($('page-note'), text);
}

function clearResult() {
  $('alert').hidden = true;
  setText($('receipt-text'), '');
  $('receipt-link').hidden = true;
}

function showError(message, action) {
  clearResult();
  $('alert-text').textContent = message;
  setText($('alert-action'), action?.label ?? '');
  $('alert-action').onclick = action?.run ?? null;
  $('alert').hidden = false;
}

function setBusy(label) {
  $('submit').disabled = Boolean(label);
  $('submit').textContent = label || 'Log application';
}

function showReceipt(text) {
  clearResult();
  setText($('receipt-text'), text);
  if (sheetUrl) $('receipt-link').href = sheetUrl;
  $('receipt-link').hidden = !sheetUrl;
  // Stays off until something changes, so a second click cannot log it twice.
  setBusy('Logged');
  clearEdited();
}

// ---- account ----

async function refreshAccount() {
  const { signedIn, dev, sheet } = await ask('STATUS');
  sheetUrl = signedIn ? (sheet?.url ?? '') : '';
  $('dev').hidden = !dev;
  $('sign-in').hidden = signedIn;
  $('disconnect').hidden = dev || !signedIn;
  $('open-tracker').hidden = !sheetUrl;
  if (sheetUrl) $('open-tracker').href = sheetUrl;
  if (!signedIn) $('account').textContent = 'Not connected to Google Sheets.';
  else $('account').textContent = sheet ? `Saving to ${sheet.name}.` : 'Connected. The first save creates your tracker.';
  return signedIn;
}

async function signIn() {
  $('google').disabled = true;
  try {
    await ask('SIGN_IN');
    clearResult();
    await refreshAccount();
    $('submit').focus();
    await checkCompany();
  } catch (err) {
    showError(err.message);
  } finally {
    $('google').disabled = false;
  }
}

async function disconnect() {
  try {
    await ask('SIGN_OUT');
    await refreshAccount();
    $('account').textContent = 'Disconnected. Your tracker stays in your Drive, and signing in again picks it back up.';
  } catch (err) {
    showError(err.message);
  }
}

// ---- already tracked ----

function describe({ role, recruiter, status }) {
  const via = recruiter ? ` via ${recruiter}` : '';
  return `${role || 'a role'}${via}${status ? ` (${status})` : ''}`;
}

function describeAll(entries) {
  const latest = entries.at(-1);
  const others = entries.length - 1;
  return `${describe(latest)}${others ? ` and ${others} more` : ''}`;
}

/** A quiet heads-up while filling in. Saving does its own check and reports errors. */
async function checkCompany() {
  const { company, role } = readForm();
  matchRequest += 1;
  const request = matchRequest;
  let text = '';
  if (company && $('sign-in').hidden) {
    try {
      const { exact, sameCompany } = await ask('FIND_MATCHES', { company, role });
      if (exact) text = `Already in your tracker: ${describe(exact)}.`;
      else if (sameCompany.length) text = `Also at ${company}: ${describeAll(sameCompany)}.`;
    } catch {
      return;
    }
  }
  if (request === matchRequest) setText($('company-note'), text);
}

// ---- Gmail ----

function noteForEmail({ subject, date }) {
  const day = date.split(/,? \d{1,2}:\d{2}/)[0];
  return `Email: ${subject}${day ? ` (${day})` : ''}`;
}

function fillFromEmail(email) {
  autofill({ ...email.fields, notes: noteForEmail(email), url: email.url }, { reset: true });
  $('undisclosed').hidden = !email.clientHidden;
  return checkCompany();
}

async function trackedBy(emails) {
  if (!$('sign-in').hidden) return {};
  return ask('FIND_RECRUITERS', { emails: emails.filter(Boolean) }).catch(() => ({}));
}

function recruiterButton(item, tracked) {
  const button = make('button', 'recruiter', '');
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  button.append(
    make('span', 'recruiter-name', item.name || item.email),
    tracked ? make('span', 'badge', 'In tracker') : make('time', '', item.date.split(',').slice(0, 2).join(',')),
    make('span', 'recruiter-subject', item.subject),
  );
  button.addEventListener('click', () => {
    for (const other of $('recruiter-list').querySelectorAll('button')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    onEdit();
    showNote('Filled in from the preview. Open the email first to pick up more details.', { info: true });
    fillFromEmail(item);
  });
  return button;
}

async function showRecruiterList({ recruiters, more, scanned }) {
  const tracked = await trackedBy(recruiters.map(({ email }) => email));
  const items = recruiters.map((item) => {
    const li = document.createElement('li');
    li.append(recruiterButton(item, tracked[item.email]?.length));
    return li;
  });
  $('recruiter-list').replaceChildren(...items);
  let hint = items.length ? 'Choose one to fill in the form.' : 'None found here.';
  if (!scanned) hint = 'No emails are showing. Open a message or your inbox, then open this again.';
  if (more) hint += ` ${more} more in this view.`;
  $('recruiter-hint').textContent = hint;
  $('recruiters').hidden = false;
}

async function showOpenEmail(email) {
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
    };
    return;
  }
  const { [email.email]: tracked = [] } = await trackedBy([email.email]);
  if (tracked.length) {
    showNote(`${email.name} is already in your tracker for ${describeAll(tracked.map(({ role, company, status }) => ({ role: `${role} at ${company}`, status })))}.`);
  }
  await fillFromEmail(email);
}

function searchGmail() {
  const url = recruiterSearchLink(tab.url);
  if (tab.url?.startsWith('https://mail.google.com/')) chrome.tabs.update(tab.id, { url });
  else chrome.tabs.create({ url });
  window.close();
}

// ---- saving ----

function showSaveError(err, data) {
  setBusy('');
  if (err.code === ERROR.AUTH) {
    $('sign-in').hidden = false;
    showError(err.message);
    $('google').focus();
  } else if (err.code === ERROR.MISSING) {
    showError(err.message, {
      label: 'Create a new tracker',
      run: () => save('Creating tracker…', data, async () => {
        await ask('CREATE_TRACKER');
        await logNew(data);
      }),
    });
  } else {
    showError(err.message);
  }
}

async function save(label, data, action) {
  clearResult();
  setBusy(label);
  try {
    await action();
  } catch (err) {
    showSaveError(err, data);
  }
}

async function finish(text) {
  await refreshAccount().catch(() => {});
  setText($('company-note'), '');
  showReceipt(text);
  await dropDraft(tab.url);
}

async function logNew(data) {
  await ask('LOG', { data });
  await finish(`Logged ${data.role} at ${data.company}.`);
}

const LABELS = { workArrangement: 'work arrangement', keyDetails: 'key details', nextSteps: 'next steps', url: 'link' };

async function updateRow(entry, data) {
  const changed = await ask('UPDATE', { rowNumber: entry.rowNumber, data, touched: editedFields() });
  const names = changed.map((key) => LABELS[key] ?? key).join(', ');
  await finish(changed.length ? `Updated ${names}.` : 'Nothing to update. That row already has all of this.');
}

function askAboutDuplicate(entry, data) {
  setBusy('');
  const added = entry.dateApplied ? `, added ${entry.dateApplied}` : '';
  $('duplicate-text').textContent = `${entry.company}: ${describe(entry)}${added}.`;
  const choose = (label, action) => () => {
    $('duplicate').close();
    save(label, data, action);
  };
  $('duplicate-update').onclick = choose('Updating…', () => updateRow(entry, data));
  $('duplicate-new').onclick = choose('Saving…', () => logNew(data));
  $('duplicate').showModal();
}

async function submit(event) {
  event.preventDefault();
  if ($('submit').disabled) return;
  const data = readForm();
  if (!validate(data)) return;
  await save('Saving…', data, async () => {
    const { exact } = await ask('FIND_MATCHES', data);
    if (exact) askAboutDuplicate(exact, data);
    else await logNew(data);
  });
}

// ---- start ----

function onEdit() {
  clearResult();
  setBusy('');
}

function keepDraft() {
  if (tab.url) saveDraft(tab.url, { values: readForm(), edited: editedFields() });
}

function useUndisclosed() {
  enter('company', 'Undisclosed');
  $('undisclosed').hidden = true;
  onEdit();
  keepDraft();
  $('role').focus();
}

function toggleSettings() {
  $('settings').hidden = !$('settings').hidden;
  $('settings-toggle').setAttribute('aria-expanded', String(!$('settings').hidden));
}

async function showPage(page) {
  if (page.job) autofill(page.job);
  if (page.kind === 'blocked') showNote('This page could not be read. Fill in the details yourself.', { info: true });
  if (page.kind === 'posting' && !page.certain) showNote('This may not be a job posting. Check the details.', { info: true });
  if (page.view === 'message') await showOpenEmail(page.message);
  if (page.view === 'list') await showRecruiterList(page);
  await checkCompany();
}

async function start() {
  setUpForm(() => {
    onEdit();
    keepDraft();
  });
  $('job').addEventListener('submit', submit);
  for (const field of ['company', 'role']) $(field).addEventListener('change', checkCompany);
  $('google').addEventListener('click', signIn);
  $('disconnect').addEventListener('click', disconnect);
  $('settings-toggle').addEventListener('click', toggleSettings);
  $('undisclosed').addEventListener('click', useUndisclosed);
  $('duplicate-cancel').addEventListener('click', () => $('duplicate').close());
  for (const id of ['gmail-search', 'recruiter-search']) $(id).addEventListener('click', searchGmail);

  tab = await activeTab();
  const [page, draft] = await Promise.all([readTab(tab), loadDraft(tab.url), refreshAccount()]);
  if (draft) restoreForm(draft);
  await showPage(page);
}

start().catch((err) => showError(`Something went wrong while opening: ${err.message}`));
