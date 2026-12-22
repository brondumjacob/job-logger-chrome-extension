/** Google sign-in. Chrome holds the token; it is never stored or logged here. */

import { ERROR } from '../shared/constants.js';
import { TrackerError } from './tracker.js';

const SIGNED_OUT = 'signedOut';

async function requestToken(interactive) {
  try {
    const { token } = await chrome.identity.getAuthToken({ interactive });
    if (token) return token;
  } catch (err) {
    if (interactive && /not approve|cancel|closed/i.test(err.message)) {
      throw new TrackerError(ERROR.AUTH, 'Sign-in was cancelled. Nothing was changed.');
    }
    if (interactive) throw new TrackerError(ERROR.AUTH, `Google sign-in failed: ${err.message}`);
  }
  throw new TrackerError(ERROR.AUTH, 'Sign in with Google to save to your tracker.');
}

/** Disconnecting must hold even though Chrome could silently issue a new token. */
export async function getToken() {
  const { [SIGNED_OUT]: signedOut } = await chrome.storage.local.get(SIGNED_OUT);
  if (signedOut) throw new TrackerError(ERROR.AUTH, 'Sign in with Google to save to your tracker.');
  return requestToken(false);
}

export async function signIn() {
  await requestToken(true);
  await chrome.storage.local.remove(SIGNED_OUT);
}

export async function signOut() {
  await chrome.storage.local.set({ [SIGNED_OUT]: true });
  await chrome.identity.clearAllCachedAuthTokens();
}

export async function isSignedIn() {
  try {
    await getToken();
    return true;
  } catch {
    return false;
  }
}

export const forgetToken = (token) => chrome.identity.removeCachedAuthToken({ token });
