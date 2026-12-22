import { ERROR } from '../shared/constants.js';

class WorkerError extends Error {
  constructor({ code, error }) {
    super(error);
    this.code = code;
  }
}

/** Ask the service worker for something. Failures carry a code from ERROR. */
export async function ask(type, payload = {}) {
  const reply = await chrome.runtime.sendMessage({ type, ...payload });
  if (!reply?.ok) {
    throw new WorkerError(reply ?? { code: ERROR.OTHER, error: 'The extension did not respond. Try again.' });
  }
  return reply.result;
}
