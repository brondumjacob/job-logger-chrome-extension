import { ERROR } from '../shared/constants.js';

class WorkerError extends Error {
  constructor({ code, error }) {
    super(error);
    this.code = code;
  }
}

/** Ask the service worker for something. Failures carry a code from ERROR. */
export async function ask(type, payload = {}) {
  const reply = await chrome.runtime.sendMessage({ type, ...payload }).catch(() => {
    // Chrome stopped the worker, perhaps in the middle of a save.
    throw new WorkerError({ code: ERROR.UNSURE, error: 'The extension stopped before it could answer. If you were saving, check your tracker before trying again.' });
  });
  if (!reply?.ok) {
    throw new WorkerError(reply ?? { code: ERROR.OTHER, error: 'The extension did not respond. Try again.' });
  }
  return reply.result;
}
