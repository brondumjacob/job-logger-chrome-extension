/** Development store: rows in chrome.storage.local instead of a Google Sheet. */

import { COLUMNS } from '../shared/constants.js';

const KEY = 'devRows';
const HEADER = COLUMNS.map((column) => column.header);

async function rows() {
  return (await chrome.storage.local.get(KEY))[KEY] ?? [];
}

export const localStore = {
  readRows: async () => [HEADER, ...(await rows())],

  async appendRow(row) {
    await chrome.storage.local.set({ [KEY]: [...(await rows()), row] });
  },

  async writeCells(rowNumber, cells) {
    const values = new Map(cells.map(({ column, value }) => [column, value]));
    const updated = (await rows()).map((row, i) => (
      i + 2 === rowNumber ? row.map((old, column) => values.get(column) ?? old) : row
    ));
    await chrome.storage.local.set({ [KEY]: updated });
  },
};
