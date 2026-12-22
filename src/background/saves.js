/**
 * A save finishes even if the popup closes. Its outcome is kept until the popup
 * has shown it, and a failure is marked on the icon.
 */

import { refreshBadge } from '../shared/badge.js';
import { ERROR, SAVE } from '../shared/constants.js';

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
  const record = (outcome) => chrome.storage.session.set({ [key]: { form, tabId, ...outcome } });
  await record({ state: SAVE.PENDING, startedAt: Date.now() });
  try {
    const result = await inTurn(action);
    await record({ state: SAVE.DONE, result });
    if (result.duplicate) await refreshBadge(tabId);
    return result;
  } catch (err) {
    await record({ state: SAVE.FAILED, code: err.code ?? ERROR.OTHER, error: err.message });
    await refreshBadge(tabId);
    throw err;
  }
}
