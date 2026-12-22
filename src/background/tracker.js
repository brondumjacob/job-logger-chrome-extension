/**
 * Tracker rules. They work on any store that offers readRows, appendRow and
 * writeCells, so development and Google Sheets behave the same.
 */

import { COLUMNS, DEFAULTS, ERROR } from '../shared/constants.js';
import { clean, localDate, normalize } from '../shared/text.js';

export class TrackerError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const KEEP_ON_UPDATE = new Set(['company', 'role', 'dateApplied', 'notes']);

/** Map each field to its column by header, so moved or added columns are safe. */
function findColumns(headerRow) {
  const headers = headerRow.map(normalize);
  const columns = COLUMNS.map(({ key, header }) => [key, headers.indexOf(normalize(header))]);
  const missing = columns.flatMap(([, index], i) => (index < 0 ? [COLUMNS[i].header] : []));
  if (missing.length) {
    throw new TrackerError(
      ERROR.LAYOUT,
      `Your tracker's first row is missing: ${missing.join(', ')}. Add it back, then try again.`,
    );
  }
  return Object.fromEntries(columns);
}

function readEntries([headerRow = [], ...rows]) {
  const columns = findColumns(headerRow);
  const entries = rows.map((row, i) => ({
    rowNumber: i + 2,
    ...Object.fromEntries(Object.entries(columns).map(([key, index]) => [key, String(row[index] ?? '').trim()])),
  }));
  return { columns, entries, width: headerRow.length };
}

const sameCompany = (a, b) => normalize(a.company) === normalize(b.company);
const sameJob = (a, b) => sameCompany(a, b) && normalize(a.role) === normalize(b.role);
const emailIn = (text) => text.toLowerCase().match(/[\w.+-]+@[\w.-]+\w/)?.[0] ?? '';

function mergeNotes(existing, incoming, { touched, link }) {
  const notes = [];
  if (incoming.notes && touched.has('notes') && !existing.notes.includes(incoming.notes)) {
    notes.push(incoming.notes);
  }
  // Two recruiters on one job is exactly what a candidate needs to see later.
  const newRecruiter = incoming.recruiter && existing.recruiter
    && normalize(incoming.recruiter) !== normalize(existing.recruiter);
  if (newRecruiter && !touched.has('recruiter') && !existing.notes.includes(incoming.recruiter)) {
    notes.push(`Also contacted by ${incoming.recruiter}${link ? ` (${link})` : ''}`);
  }
  if (!notes.length) return null;
  return [existing.notes, ...notes].filter(Boolean).join('\n');
}

export function createTracker(store) {
  async function load() {
    return readEntries(await store.readRows());
  }

  return {
    async findMatches({ company, role }) {
      if (!normalize(company)) return { exact: null, sameCompany: [] };
      const { entries } = await load();
      const target = { company, role };
      const atCompany = entries.filter((entry) => sameCompany(entry, target));
      const exact = normalize(role) ? atCompany.filter((entry) => sameJob(entry, target)) : [];
      return {
        exact: exact.at(-1) ?? null,
        sameCompany: atCompany.filter((entry) => !exact.includes(entry)),
      };
    },

    /** Rows already in the tracker for each recruiter address. */
    async findRecruiters(emails) {
      const { entries } = await load();
      return Object.fromEntries(emails.map((email) => [
        email,
        entries.filter((entry) => email && emailIn(entry.recruiter) === email.toLowerCase()),
      ]));
    },

    async log(data) {
      const { columns, width } = await load();
      const entry = { ...DEFAULTS, dateApplied: localDate(), ...data };
      if (!clean(entry.company) || !clean(entry.role)) {
        throw new TrackerError(ERROR.OTHER, 'A company and a role are needed.');
      }
      const row = Array(width).fill(null);
      for (const [key, index] of Object.entries(columns)) row[index] = String(entry[key] ?? '').trim();
      await store.appendRow(row);
    },

    /**
     * Fill blanks and save what the user edited. Everything else in the row,
     * including the original date, stays as it is.
     */
    async update({ rowNumber, data, touched = [] }) {
      const { columns, entries } = await load();
      const existing = entries.find((entry) => entry.rowNumber === rowNumber);
      if (!existing || !sameJob(existing, data)) {
        throw new TrackerError(ERROR.CHANGED, 'The tracker changed while this was open. Log it again to check.');
      }
      const edited = new Set(touched);
      const changes = {};
      for (const { key } of COLUMNS) {
        const value = String(data[key] ?? '').trim();
        const wanted = value && (edited.has(key) || !existing[key]);
        if (!KEEP_ON_UPDATE.has(key) && wanted && value !== existing[key]) changes[key] = value;
      }
      const notes = mergeNotes(existing, data, { touched: edited, link: data.url });
      if (notes) changes.notes = notes;
      if (Object.keys(changes).length) {
        const cells = Object.entries(changes).map(([key, value]) => ({ column: columns[key], value }));
        await store.writeCells(rowNumber, cells);
      }
      return Object.keys(changes);
    },
  };
}
