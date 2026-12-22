/**
 * Saving. The worker does the work and keeps the outcome, so a popup that was
 * closed halfway shows what happened the next time it opens.
 */

import { ERROR, SAVE, saveKey } from '../shared/constants.js';
import { isJobPosting } from '../shared/sites.js';
import { refreshAccount } from './account.js';
import { $, setText } from './dom.js';
import { clearEdited, readForm, snapshot, validate } from './form.js';
import { clearResult, setButton, showError, showReceipt } from './messages.js';
import { dropDraft } from './page.js';
import { state } from './state.js';
import { describe } from './tracked.js';
import { ask } from './worker.js';

const PENDING_LIMIT = 60_000;
const LABELS = { workArrangement: 'work arrangement', keyDetails: 'key details', nextSteps: 'next steps', url: 'link' };

/** Nothing can be edited mid-save: the edit would be in neither the row nor the receipt. */
function lock(label) {
  clearResult();
  setButton(label);
  const { activeElement } = document;
  document.querySelector('main').inert = true;
  return () => {
    document.querySelector('main').inert = false;
    setButton();
    activeElement?.focus();
  };
}

async function markShown() {
  await chrome.storage.session.remove(saveKey(state.tab.url));
  const text = isJobPosting(state.tab.url) ? '+' : '';
  await chrome.action.setBadgeText({ tabId: state.tab.id, text }).catch(() => { /* The tab closed. */ });
}

async function showSaved(text) {
  // The row is saved by now, so a failed refresh must not read as a failed save.
  await refreshAccount().catch(() => { state.sheetUrl = ''; });
  setText($('company-note'), '');
  showReceipt(text);
  // Off until something changes, so a second click cannot log it twice.
  setButton('Logged');
  clearEdited();
  await dropDraft();
}

async function showResult({ duplicate, updated }, data) {
  if (duplicate) {
    askAboutDuplicate(duplicate);
  } else if (updated) {
    const names = updated.map((key) => LABELS[key] ?? key).join(', ');
    await showSaved(updated.length ? `Updated ${names}.` : 'Nothing to update. That row already has all of this.');
  } else {
    await showSaved(`Logged ${data.role} at ${data.company} as ${data.status}.`);
  }
}

function showFailure({ code, message }) {
  if (code === ERROR.AUTH) {
    $('sign-in').hidden = false;
    showError(message);
    $('google').focus();
  } else if (code === ERROR.MISSING) {
    showError(message, { label: 'Create a new tracker', run: () => save('Creating tracker…', 'LOG', { newTracker: true }) });
  } else {
    showError(message);
  }
}

async function save(label, type, options = {}) {
  const form = { ...snapshot(), picked: state.picked };
  const from = { key: saveKey(state.tab.url), tabId: state.tab.id, form };
  const unlock = lock(label);
  try {
    const result = await ask(type, { data: form.values, touched: form.edited, from, ...options });
    unlock();
    await showResult(result, form.values);
  } catch (err) {
    unlock();
    showFailure(err);
  }
  await markShown();
}

function askAboutDuplicate(entry) {
  const added = entry.dateApplied ? `, added ${entry.dateApplied}` : '';
  $('duplicate-text').textContent = `${entry.company}: ${describe(entry)}${added}.`;
  const choose = (...args) => () => {
    $('duplicate').close();
    save(...args);
  };
  $('duplicate-update').onclick = choose('Updating…', 'UPDATE', { rowNumber: entry.rowNumber });
  $('duplicate-new').onclick = choose('Saving…', 'LOG', { allowDuplicate: true });
  $('duplicate').showModal();
}

export async function submit(event) {
  event.preventDefault();
  if ($('submit').disabled || !validate(readForm())) return;
  await save('Saving…', 'LOG');
}

// ---- a save from before the popup closed ----

export async function lastSave() {
  const key = saveKey(state.tab.url);
  return (await chrome.storage.session.get(key))[key] ?? null;
}

function settled(startedAt) {
  const key = saveKey(state.tab.url);
  return new Promise((resolve) => {
    const finish = (outcome) => {
      clearTimeout(timer);
      chrome.storage.session.onChanged.removeListener(listen);
      resolve(outcome);
    };
    const listen = ({ [key]: change }) => {
      if (change?.newValue && change.newValue.state !== SAVE.PENDING) finish(change.newValue);
    };
    const timer = setTimeout(finish, Math.max(0, startedAt + PENDING_LIMIT - Date.now()), null);
    chrome.storage.session.onChanged.addListener(listen);
    // It may have finished before the listener was added.
    lastSave().then((now) => { if (now?.state !== SAVE.PENDING) finish(now); });
  });
}

export async function resumeSave(previous) {
  let outcome = previous;
  if (previous.state === SAVE.PENDING) {
    const unlock = lock('Saving…');
    outcome = await settled(previous.startedAt);
    unlock();
  }
  if (outcome?.state === SAVE.DONE) await showResult(outcome.result, outcome.form.values);
  else if (outcome) showFailure({ code: outcome.code, message: `Not saved. ${outcome.error}` });
  else showError('The last save did not finish. Check your tracker before logging this again.');
  await markShown();
}
