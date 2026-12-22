/**
 * A save finishes even if the popup closes. Its outcome is kept until the popup
 * has shown it, and a failure is marked on the icon.
 */

import { ERROR, SAVE } from '../shared/constants.js';

const ALERT_COLOR = '#a50013';

async function flag(tabId) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: ALERT_COLOR });
    await chrome.action.setBadgeText({ tabId, text: '!' });
  } catch {
    // The tab closed. The outcome is still kept for its page.
  }
}

let queue = Promise.resolve();

/** One save at a time, so two popups cannot both find "no duplicate" and log twice. */
function inTurn(action) {
  const turn = queue.then(action);
  queue = turn.catch(() => {});
  return turn;
}

/**
 * @param {{key: string, tabId: number, form: object}} from where the popup will look for the outcome
 * @param {() => Promise<object>} action
 */
export async function runSave({ key, tabId, form }, action) {
  const record = (outcome) => chrome.storage.session.set({ [key]: { form, ...outcome } });
  await record({ state: SAVE.PENDING, startedAt: Date.now() });
  try {
    const result = await inTurn(action);
    await record({ state: SAVE.DONE, result });
    if (result.duplicate) await flag(tabId);
    return result;
  } catch (err) {
    await record({ state: SAVE.FAILED, code: err.code ?? ERROR.OTHER, error: err.message });
    await flag(tabId);
    throw err;
  }
}
