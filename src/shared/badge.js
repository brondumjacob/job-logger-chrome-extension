/** The mark on the toolbar icon: "!" for a save that needs attention, "+" on a job posting. */

import { SAVE } from './constants.js';
import { isJobPosting } from './sites.js';

const GREEN = '#00582c';
const RED = '#a50013';
const SAVE_PREFIX = 'save:';

export const saveKey = (url) => `${SAVE_PREFIX}${url}`;

/** Saves that failed or stopped at a duplicate, and that no popup has shown yet. */
export async function unseenProblems() {
  const kept = await chrome.storage.session.get(null);
  return Object.entries(kept)
    .filter(([key, save]) => key.startsWith(SAVE_PREFIX) && (save.state === SAVE.FAILED || save.result?.duplicate))
    .map(([key, save]) => ({ ...save, url: key.slice(SAVE_PREFIX.length) }));
}

export async function refreshBadge(tabId, url) {
  const problem = (await unseenProblems()).some((save) => save.tabId === tabId);
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: problem ? RED : GREEN });
    await chrome.action.setBadgeText({ tabId, text: problem ? '!' : isJobPosting(url) ? '+' : '' });
  } catch {
    // The tab closed. A problem is still shown the next time a popup opens.
  }
}
