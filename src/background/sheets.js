/** Google Sheets store. The only place that talks to the network. */

import { COLUMNS, ERROR, TAB_NAME, TRACKER_TITLE } from '../shared/constants.js';
import { forgetToken, getToken } from './auth.js';
import { TrackerError } from './tracker.js';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEET_KEY = 'sheetInfo';
const TIMEOUT_MS = 20_000;

async function send(token, path, { method = 'GET', body } = {}) {
  try {
    return await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new TrackerError(ERROR.OFFLINE, 'Could not reach Google Sheets. Check your connection and try again.');
  }
}

async function explain(response) {
  const { error } = await response.json().catch(() => ({}));
  const scopeProblem = error?.details?.some((detail) => detail.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT');
  if (response.status === 401 || scopeProblem) {
    return new TrackerError(ERROR.AUTH, 'Your Google sign-in expired. Sign in again to save.');
  }
  if (response.status === 403 || response.status === 404) {
    return new TrackerError(
      ERROR.MISSING,
      'Your tracker could not be opened. It may have been deleted, or this version may no longer have access to it.',
    );
  }
  if (response.status === 400 && /unable to parse range/i.test(error?.message)) {
    return new TrackerError(ERROR.LAYOUT, `Your tracker has no "${TAB_NAME}" tab. Rename it back, then try again.`);
  }
  if (response.status === 429 || response.status >= 500) {
    return new TrackerError(ERROR.OFFLINE, 'Google Sheets is busy. Wait a moment and try again.');
  }
  return new TrackerError(ERROR.OTHER, `Google Sheets refused the request: ${error?.message ?? response.status}`);
}

async function request(path, options) {
  let token = await getToken();
  let response = await send(token, path, options);
  if (response.status === 401) {
    // Chrome caches tokens past a revoke, so drop this one and ask once more.
    await forgetToken(token);
    token = await getToken();
    response = await send(token, path, options);
  }
  if (!response.ok) {
    const error = await explain(response);
    if (error.code === ERROR.AUTH) await forgetToken(token);
    throw error;
  }
  return response.json();
}

export async function getSheetInfo() {
  return (await chrome.storage.sync.get(SHEET_KEY))[SHEET_KEY] ?? null;
}

export async function createSheet() {
  const values = COLUMNS.map(({ header }) => ({
    userEnteredValue: { stringValue: header },
    userEnteredFormat: { textFormat: { bold: true } },
  }));
  const sheet = await request('', {
    method: 'POST',
    body: {
      properties: { title: TRACKER_TITLE },
      sheets: [{
        properties: { title: TAB_NAME, gridProperties: { frozenRowCount: 1 } },
        data: [{ startRow: 0, startColumn: 0, rowData: [{ values }] }],
      }],
    },
  });
  const info = {
    id: sheet.spreadsheetId,
    name: TRACKER_TITLE,
    url: `https://docs.google.com/spreadsheets/d/${sheet.spreadsheetId}`,
  };
  await chrome.storage.sync.set({ [SHEET_KEY]: info });
  return info;
}

/** 0 -> A, 25 -> Z, 26 -> AA */
export function columnLetter(index) {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : columnLetter(Math.floor(index / 26) - 1) + letter;
}

const IS_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Page text must never run as a formula or be turned into a date or number.
 * A leading apostrophe makes Sheets keep it as text, and is not shown.
 */
export function asLiteral(value) {
  if (!value || IS_DATE.test(value) || /^https?:\/\//.test(value)) return value;
  return `'${value}`;
}

const HEADER = COLUMNS.map(({ header }) => header);

export const sheetsStore = {
  /** A tracker that does not exist yet reads as empty; it is created on first save. */
  async readRows() {
    const info = await getSheetInfo();
    if (!info) return [HEADER];
    return (await request(`/${info.id}/values/${TAB_NAME}`)).values ?? [];
  },

  async appendRow(row) {
    const info = (await getSheetInfo()) ?? (await createSheet());
    await request(
      `/${info.id}/values/${TAB_NAME}!A1:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { method: 'POST', body: { values: [row.map(asLiteral)] } },
    );
  },

  async writeCells(rowNumber, cells) {
    const { id } = await getSheetInfo();
    await request(`/${id}/values:batchUpdate`, {
      method: 'POST',
      body: {
        valueInputOption: 'USER_ENTERED',
        data: cells.map(({ column, value }) => ({
          range: `${TAB_NAME}!${columnLetter(column)}${rowNumber}`,
          values: [[asLiteral(value)]],
        })),
      },
    });
  },
};
