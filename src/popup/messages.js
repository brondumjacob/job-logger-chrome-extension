/** The notes, errors and receipts the popup shows, and the state of its button. */

import { $, setText } from './dom.js';
import { state } from './state.js';

export function showNote(text, { info = false } = {}) {
  $('page-note').classList.toggle('info', info);
  setText($('page-note'), text);
}

export function clearResult() {
  $('alert').hidden = true;
  setText($('receipt-text'), '');
  $('receipt-link').hidden = true;
}

export function showError(message, action) {
  clearResult();
  $('alert-text').textContent = message;
  setText($('alert-action'), action?.label ?? '');
  $('alert-action').onclick = action?.run ?? null;
  $('alert').hidden = false;
}

export function setButton(label = '') {
  // Not "disabled", which would drop keyboard focus in the middle of a save.
  $('submit').setAttribute('aria-disabled', String(Boolean(label)));
  $('submit').textContent = label || 'Log application';
}

export const canSave = () => $('submit').getAttribute('aria-disabled') !== 'true';

export function showReceipt(text) {
  clearResult();
  setText($('receipt-text'), text);
  if (state.sheetUrl) $('receipt-link').href = state.sheetUrl;
  $('receipt-link').hidden = !state.sheetUrl;
}

/** Edits start a new save, so the last result no longer applies. */
export function readyToSave() {
  clearResult();
  setButton();
}
