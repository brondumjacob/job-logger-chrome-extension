/** Google Sheets connection: what is shown, signing in and disconnecting. */

import { $ } from './dom.js';
import { clearResult, showError } from './messages.js';
import { state } from './state.js';
import { checkCompany } from './tracked.js';
import { ask } from './worker.js';

export async function refreshAccount() {
  const { signedIn, dev, sheet } = await ask('STATUS');
  state.sheetUrl = signedIn ? (sheet?.url ?? '') : '';
  $('dev').hidden = !dev;
  $('sign-in').hidden = signedIn;
  $('disconnect').hidden = dev || !signedIn;
  $('open-tracker').hidden = !state.sheetUrl;
  if (state.sheetUrl) $('open-tracker').href = state.sheetUrl;
  let text = 'Not connected to Google Sheets.';
  if (dev) text = 'Development build. Rows are kept in this browser.';
  else if (signedIn) text = sheet ? `Saving to “${sheet.name}” in Google Sheets.` : 'Connected. The first save creates your tracker.';
  $('account').textContent = text;
}

export async function signIn() {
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

export async function disconnect() {
  try {
    await ask('SIGN_OUT');
    await refreshAccount();
    $('account').textContent = 'Disconnected. Your tracker stays in your Drive, and signing in again picks it back up.';
    $('settings-toggle').focus();
  } catch (err) {
    showError(err.message);
  }
}
