/** The tab the popup was opened on: reading it, and drafts typed over it. */

import { isGmail, parseUrl, postingLink } from '../shared/sites.js';
import { snapshot } from './form.js';
import { state } from './state.js';

export async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? {};
}

async function run(tabId, file) {
  const [frame] = await chrome.scripting.executeScript({ target: { tabId }, files: [file] });
  if (!frame?.result) throw new Error(`${file} returned nothing`);
  return frame.result;
}

/** @returns {Promise<{kind: 'none'|'blocked'|'posting'|'gmail'}>} */
export async function readTab({ id, url }) {
  // Chrome's own pages and new tabs have nothing to read, and no useful link.
  if (!parseUrl(url)) return { kind: 'none' };
  try {
    if (isGmail(url)) return { kind: 'gmail', ...(await run(id, 'read-gmail.js')) };
    const { certain, ...job } = await run(id, 'read-posting.js');
    return { kind: 'posting', certain, job: { ...job, url: postingLink(url) } };
  } catch {
    return { kind: 'blocked', job: { url: postingLink(url) } };
  }
}

const draftKey = () => `draft:${state.tab.url}`;

/** Signing in or clicking away closes the popup, so typing is kept until the browser closes. */
export async function loadDraft() {
  return (await chrome.storage.session.get(draftKey()))[draftKey()] ?? null;
}

export const keepDraft = () => chrome.storage.session.set({ [draftKey()]: { ...snapshot(), picked: state.picked } });
/** Keep a form for another page, to find when the user goes back to it. */
export const keepDraftFor = (url, form) => chrome.storage.session.set({ [`draft:${url}`]: form });
export const dropDraft = () => chrome.storage.session.remove(draftKey());

const typedKey = () => `typed:${state.tab.url}`;
export const keepTyped = () => chrome.storage.session.set({ [typedKey()]: state.typed });
export const loadTyped = async () => (await chrome.storage.session.get(typedKey()))[typedKey()] ?? {};
