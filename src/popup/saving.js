/**
 * Saving. The worker does the work and keeps the outcome, so a popup that was
 * closed halfway shows what happened the next time it opens.
 */

import { refreshBadge, saveKey, unseenProblems } from '../shared/badge.js';
import { ERROR, SAVE } from '../shared/constants.js';
import { parseUrl } from '../shared/sites.js';
import { refreshAccount } from './account.js';
import { $, setText } from './dom.js';
import { clearEdited, readForm, snapshot, validate } from './form.js';
import { clearResult, setButton, showError, showReceipt } from './messages.js';
import { dropDraft, keepDraftFor } from './page.js';
import { state } from './state.js';
import { describe } from './tracked.js';
import { ask } from './worker.js';

const PENDING_LIMIT = 60_000;
const LABELS = {
  dateApplied: 'date applied', workArrangement: 'work arrangement', keyDetails: 'key details', nextSteps: 'next steps', url: 'link',
};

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
  await refreshBadge(state.tab.id, state.tab.url);
}

async function showSaved(text) {
  // The row is saved by now, so a failed refresh must not read as a failed save.
  await refreshAccount().catch(() => { state.sheetUrl = ''; });
  setText($('company-note'), '');
  showReceipt(text);
  // Off until something changes, so a second click cannot log it twice.
  setButton('Logged');
  // The button is off now, so keyboard focus needs somewhere to be.
  $('receipt').focus();
  clearEdited();
  await dropDraft();
}

function describeUpdate({ updated, status }, data) {
  const names = updated.map((key) => LABELS[key] ?? key).join(', ');
  const kept = status !== data.status ? ` Its status stays “${status}”. To change it, pick a status here and update again.` : '';
  return `${updated.length ? `Updated ${names}.` : 'Nothing to update.'}${kept}`;
}

async function showResult(result, data) {
  const { duplicate, updated } = result;
  if (duplicate) {
    askAboutDuplicate(duplicate);
  } else if (updated) {
    await showSaved(describeUpdate(result, data));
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

/** A save that went wrong after its tab moved on is shown on whichever page comes next. */
export async function showProblemElsewhere() {
  const problem = (await unseenProblems()).at(-1);
  if (!problem) return;
  const { url, tabId, form, error, result } = problem;
  const reason = result?.duplicate ? 'It is already in your tracker.' : error;
  const goBack = {
    label: 'Go back to it',
    run: () => {
      chrome.tabs.update(state.tab.id, { url });
      window.close();
    },
  };
  showError(`Not saved: ${form.values.role} at ${form.values.company}. ${reason}`, parseUrl(url) ? goBack : undefined);
  await keepDraftFor(url, form);
  await chrome.storage.session.remove(saveKey(url));
  const { url: tabUrl } = await chrome.tabs.get(tabId).catch(() => ({}));
  await refreshBadge(tabId, tabUrl);
}
