/** The form: options, autofill, what the user edited, and field errors. */

import {
  COLUMNS, DEFAULTS, SOURCE_GROUPS, STATUS_GROUPS, TIERS, WORK_ARRANGEMENTS,
} from '../shared/constants.js';
import { localDate } from '../shared/text.js';
import { $, setText } from './dom.js';

const FIELDS = COLUMNS.map(({ key }) => key).filter((key) => key !== 'dateApplied');
/** Fields worth marking as missing when a page was read. The rest are often absent. */
const EXPECTED = new Set(['company', 'role', 'salary', 'location']);
const touched = new Set();

const option = (value) => new Option(value, value);

function fillSelect(id, { groups, values = [], blank = false }) {
  const children = groups
    ? Object.entries(groups).map(([label, items]) => {
      const group = document.createElement('optgroup');
      group.label = label;
      group.append(...items.map(option));
      return group;
    })
    : values.map(option);
  $(id).replaceChildren(...(blank ? [new Option('Not set', '')] : []), ...children);
}

export function setUpForm(onEdit) {
  fillSelect('status', { groups: STATUS_GROUPS });
  fillSelect('source', { groups: SOURCE_GROUPS, blank: true });
  fillSelect('tier', { values: TIERS });
  fillSelect('workArrangement', { values: WORK_ARRANGEMENTS, blank: true });
  for (const [key, value] of Object.entries(DEFAULTS)) $(key).value = value;
  $('job').addEventListener('input', ({ target }) => {
    markEdited(target.id);
    onEdit(target.id);
  });
}

function setBadge(field, text) {
  const badge = $(`${field}-badge`);
  if (!badge) return;
  badge.classList.toggle('missing', text === 'Not found');
  setText(badge, text);
}

function markEdited(field) {
  touched.add(field);
  setBadge(field, '');
  setFieldError(field, '');
}

export const editedFields = () => [...touched];

/** Set a field on the user's behalf, as if they had typed it. */
export function enter(field, value) {
  $(field).value = value;
  markEdited(field);
}

/** Fill what was found. Anything the user already typed wins. */
export function autofill(values, { reset = false } = {}) {
  for (const field of FIELDS) {
    if (touched.has(field) || !(field in values || reset)) continue;
    const input = $(field);
    const value = values[field] ?? '';
    const standard = DEFAULTS[field] ?? '';
    input.value = value || standard;
    const missing = EXPECTED.has(field) ? 'Not found' : '';
    setBadge(field, value && value !== standard && input.value === value ? 'Auto' : missing);
  }
}

export function readForm() {
  const values = FIELDS.map((field) => [field, $(field).value.trim()]);
  return { ...Object.fromEntries(values), dateApplied: localDate() };
}

export const snapshot = () => ({ values: readForm(), edited: editedFields() });

export function restoreForm({ values, edited }) {
  autofill(Object.fromEntries(FIELDS.flatMap((field) => (values[field] ? [[field, values[field]]] : []))));
  for (const field of edited) enter(field, values[field] ?? '');
}

export function clearEdited() {
  touched.clear();
}

export function setFieldError(field, text) {
  const message = $(`${field}-error`);
  if (!message) return;
  setText(message, text);
  if (text) $(field).setAttribute('aria-invalid', 'true');
  else $(field).removeAttribute('aria-invalid');
}

/** Point out missing required fields next to them, and go to the first. */
export function validate(values) {
  const missing = ['company', 'role'].filter((field) => !values[field]);
  for (const field of ['company', 'role']) {
    setFieldError(field, missing.includes(field) ? `Add the ${field}.` : '');
  }
  if (missing.length) $(missing[0]).focus();
  return !missing.length;
}
