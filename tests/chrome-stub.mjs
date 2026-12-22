/** In-memory stand-ins for the chrome APIs and the Sheets endpoints the worker uses. */

function area() {
  const data = {};
  return {
    data,
    get: async (key) => (key === null ? structuredClone(data) : key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items) => void Object.assign(data, structuredClone(items)),
    remove: async (key) => void delete data[key],
  };
}

export function stubChrome({ tokens = ['token-1'] } = {}) {
  const state = { removed: [], cleared: 0, interactive: 0, badges: [] };
  globalThis.chrome = {
    storage: { local: area(), sync: area(), session: area() },
    action: {
      setBadgeBackgroundColor: async () => {},
      setBadgeText: async ({ text }) => void state.badges.push(text),
    },
    identity: {
      getAuthToken: async ({ interactive }) => {
        if (interactive) state.interactive += 1;
        const [token] = tokens;
        if (!token) throw new Error('The user did not approve access.');
        return { token };
      },
      removeCachedAuthToken: async ({ token }) => {
        state.removed.push(token);
        if (tokens[0] === token) tokens.shift();
      },
      clearAllCachedAuthTokens: async () => void (state.cleared += 1),
    },
  };
  return state;
}

/** Records calls and answers each with the next queued [status, body]. */
export function stubFetch(...answers) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, method: options.method, body: options.body && JSON.parse(options.body), auth: options.headers.Authorization });
    const answer = answers.shift();
    if (!answer) throw new TypeError('Failed to fetch');
    const [status, body = {}] = answer;
    return new Response(JSON.stringify(body), { status });
  };
  return calls;
}
