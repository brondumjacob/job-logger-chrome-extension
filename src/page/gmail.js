/**
 * Reads the Gmail view that is open. Only the fields worked out here leave the
 * page; message text is never returned, stored or sent.
 */

import { clean } from '../shared/text.js';
import { readRecruiterEmail } from './recruiter.js';

const MAX_LISTED = 8;
const BLOCKS = new Set(['P', 'DIV', 'BR', 'LI', 'TR', 'TABLE', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE']);
const QUOTED = '.gmail_quote, blockquote, style, script';

const visible = (el) => el.getClientRects === undefined || el.getClientRects().length > 0;

/** innerText without the quoted thread, which would credit one person's words to another. */
function textOf(node) {
  if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
  if (node.nodeType !== 1 || node.matches(QUOTED)) return '';
  const inner = [...node.childNodes].map(textOf).join('');
  return BLOCKS.has(node.tagName) ? `${inner}\n` : inner;
}

const ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;

/** Gmail titles a tab "Inbox (3) - me@example.com - Gmail". */
const ownAddress = (doc) => {
  const matches = doc.title.match(new RegExp(ADDRESS, 'g')) ?? [];
  return (matches.at(-1) ?? '').toLowerCase();
};

function threadLink(url, id) {
  if (!id) return url.href;
  const account = url.pathname.match(/\/u\/\d+\//)?.[0] ?? '/u/0/';
  return `${url.origin}/mail${account}#all/${id}`;
}

function openMessages(doc, own) {
  return [...doc.querySelectorAll('.adn')].flatMap((message) => {
    const sender = message.querySelector('.gD[email]');
    const body = message.querySelector('.a3s');
    if (!sender || !body || !visible(message)) return [];
    const senderEmail = sender.getAttribute('email').toLowerCase();
    if (senderEmail === own) return [];
    return [{
      senderEmail,
      senderName: clean(sender.getAttribute('name') || sender.textContent),
      body: textOf(body),
      date: clean(message.querySelector('.g3')?.getAttribute('title')),
    }];
  });
}

function readThread(doc, url, heading, messages) {
  const subject = clean(heading.textContent);
  const latest = messages.at(-1);
  // Details are often in an earlier message from the same person.
  const earlier = messages
    .slice(0, -1)
    .filter(({ senderEmail }) => senderEmail === latest.senderEmail)
    .map((message) => message.body)
    .reverse();
  const result = readRecruiterEmail({ ...latest, subject, earlier });
  return { ...result, subject, date: latest.date, url: threadLink(url, heading.dataset.legacyThreadId) };
}

function readRow(row, url, own) {
  const people = [...row.querySelectorAll('.yW [email]')]
    .filter((el) => el.getAttribute('email').toLowerCase() !== own);
  const sender = people.at(-1);
  if (!sender) return null;
  const subject = clean(row.querySelector('.bog')?.textContent);
  const snippet = clean(row.querySelector('.y2')?.textContent).replace(/^[-–—\s]+/, '');
  const result = readRecruiterEmail({
    senderEmail: sender.getAttribute('email'),
    senderName: clean(sender.getAttribute('name') || sender.textContent),
    subject,
    body: snippet,
  });
  const id = row.querySelector('[data-legacy-thread-id]')?.dataset.legacyThreadId;
  const date = clean(row.querySelector('.xW [title]')?.getAttribute('title'));
  return { ...result, subject, date, url: threadLink(url, id) };
}

export function readGmail(doc, href) {
  const url = new URL(href);
  const own = ownAddress(doc);
  const heading = [...doc.querySelectorAll('h2.hP')].find(visible);
  if (heading) {
    const messages = openMessages(doc, own);
    return messages.length
      ? { view: 'message', message: readThread(doc, url, heading, messages) }
      : { view: 'message', message: null };
  }
  const rows = [...doc.querySelectorAll('tr.zA')].filter(visible);
  const found = rows.map((row) => readRow(row, url, own)).filter((item) => item?.likely);
  return { view: 'list', scanned: rows.length, recruiters: found.slice(0, MAX_LISTED), more: Math.max(0, found.length - MAX_LISTED) };
}
