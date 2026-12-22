/**
 * Tracker rules. They work on any store that offers readRows, appendRow and
 * writeCells, so development and Google Sheets behave the same.
 */

import { COLUMNS, DEFAULTS, ERROR, LEAD_STATUS, UNNAMED_COMPANY } from '../shared/constants.js';
import { clean, localDate, normalize, normalizeCompany, normalizeRole } from '../shared/text.js';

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
  return { columns, entries, width: headerRow.length, startsBlank: !clean(headerRow[0]) };
}

const emailIn = (text) => text.toLowerCase().match(/[\w.+-]+@[\w.-]+\w/)?.[0] ?? '';
const recruiterOf = ({ recruiter = '' }) => emailIn(recruiter) || normalize(recruiter);

/** Two recruiters who both hide their client are not known to have the same one. */
const sameCompany = (a, b) => normalizeCompany(a.company) === normalizeCompany(b.company)
  && (normalize(a.company) !== normalize(UNNAMED_COMPANY) || recruiterOf(a) === recruiterOf(b));
const sameJob = (a, b) => sameCompany(a, b) && normalizeRole(a.role) === normalizeRole(b.role);

/** Whole lines only: "offer" is news even if an older note says "no offer yet". */
const hasLines = (notes, lines) => `\n${notes}\n`.includes(`\n${lines}\n`);

function mergeNotes(existing, incoming, { touched, link }) {
  const notes = [];
  if (incoming.notes && (touched.has('notes') || !existing.notes) && !hasLines(existing.notes, incoming.notes)) {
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
    async findMatches(target) {
      if (!normalize(target.company)) return { exact: null, sameCompany: [] };
      const { entries } = await load();
      const atCompany = entries.filter((entry) => sameCompany(entry, target));
      const exact = normalize(target.role) ? atCompany.filter((entry) => sameJob(entry, target)) : [];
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
      const { columns, entries, width, startsBlank } = await load();
      if (startsBlank) {
        // Google starts new rows at the first column with a heading, which would shift every cell.
        throw new TrackerError(ERROR.LAYOUT, 'Column A of your tracker has no heading. Add one or delete the column, then try again.');
      }
      const entry = { ...DEFAULTS, dateApplied: localDate(), ...data };
      if (!clean(entry.company) || !clean(entry.role)) {
        throw new TrackerError(ERROR.OTHER, 'A company and a role are needed.');
      }
      const row = Array(width).fill(null);
      for (const [key, index] of Object.entries(columns)) row[index] = String(entry[key] ?? '').trim();
      await store.appendRow(row, entries.length + 1);
    },

    /**
     * Fill blanks and save what the user edited or emptied. Everything else in the row
     * stays as it is, except that a lead the user has now applied to moves on
     * to the new status and date.
     * @returns {Promise<{updated: string[], status: string}>} what changed, and the row's status now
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
        // An edited field counts even when it was emptied.
        const wanted = edited.has(key) || (value && !existing[key]);
        if (!KEEP_ON_UPDATE.has(key) && wanted && value !== existing[key]) changes[key] = value;
      }
      if (normalize(existing.status) === normalize(LEAD_STATUS) && data.status && data.status !== existing.status) {
        changes.status = data.status;
        changes.dateApplied = data.dateApplied ?? localDate();
      }
      const notes = mergeNotes(existing, data, { touched: edited, link: data.url });
      if (notes) changes.notes = notes;
      if (Object.keys(changes).length) {
        const cells = Object.entries(changes).map(([key, value]) => ({ column: columns[key], value }));
        await store.writeCells(rowNumber, cells);
      }
      return { updated: Object.keys(changes), status: changes.status ?? existing.status };
    },
  };
}
