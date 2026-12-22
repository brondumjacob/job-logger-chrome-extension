/** Service worker: routes popup messages and marks job postings on the icon. */

import { ERROR, TRACKER_TITLE } from '../shared/constants.js';
import { isJobPosting } from '../shared/sites.js';
import { isSignedIn, signIn, signOut } from './auth.js';
import { localStore } from './local-store.js';
import { runSave } from './saves.js';
import { createSheet, getSheetInfo, sheetsStore } from './sheets.js';
import { createTracker } from './tracker.js';

const tracker = createTracker(DEV_MODE ? localStore : sheetsStore);

const account = DEV_MODE
  ? {
    status: async () => ({ signedIn: true, dev: true, sheet: { name: `${TRACKER_TITLE} (dev)` } }),
    signIn: async () => {},
    signOut: async () => {},
    createSheet: async () => {},
  }
  : {
    status: async () => ({ signedIn: await isSignedIn(), dev: false, sheet: await getSheetInfo() }),
    signIn,
    signOut,
    createSheet,
  };

const handlers = {
  STATUS: () => account.status(),
  SIGN_IN: () => account.signIn(),
  SIGN_OUT: () => account.signOut(),
  FIND_MATCHES: ({ company, role }) => tracker.findMatches({ company, role }),
  FIND_RECRUITERS: ({ emails }) => tracker.findRecruiters(emails),
  LOG: ({ data, from, allowDuplicate, newTracker }) => runSave(from, async () => {
    if (newTracker) await account.createSheet();
    const { exact } = allowDuplicate ? {} : await tracker.findMatches(data);
    if (exact) return { duplicate: exact };
    await tracker.log(data);
    return { logged: true };
  }),
  UPDATE: ({ rowNumber, data, touched, from }) => runSave(from, async () => (
    { updated: await tracker.update({ rowNumber, data, touched }) }
  )),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = Object.hasOwn(handlers, message?.type) ? handlers[message.type] : null;
  if (sender.id !== chrome.runtime.id || !handler) return false;
  Promise.resolve()
    .then(() => handler(message))
    .then((result) => sendResponse({ ok: true, result }))
    .catch((err) => sendResponse({ ok: false, code: err.code ?? ERROR.OTHER, error: err.message }));
  return true;
});

const BADGE_COLOR = '#00582c';

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status !== 'complete' && !change.url) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR });
    await chrome.action.setBadgeText({ tabId, text: isJobPosting(tab.url) ? '+' : '' });
  } catch {
    // The tab closed before its badge was set.
  }
});
