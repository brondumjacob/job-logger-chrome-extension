# ENGINEERING.md: Job Application Logger extension

- Purpose: logs job applications and recruiter emails to the user's own Google Sheet.
- Approver: the repo owner. Agents work on branches; only the owner merges, publishes or changes Google Cloud settings.
- Last reviewed: 2026-12-22

## Gate

`npm run check` (lint, unit tests, browser tests), then `npm run package:cws`. All must exit 0. CI runs the same on every pull request.

## Commands

| Purpose | Exact command | Expected result |
|---|---|---|
| Install | `npm ci` | exit 0 |
| Lint | `npm run lint` | exit 0 |
| Unit tests (all) | `npm run coverage` | exit 0, at least 90% of lines |
| E2E | `npm run test:e2e` | exit 0 |
| Build | `npm run package:cws` | exit 0, writes the store zip |

## Release and rollback

The Chrome Web Store is the only deploy target, and uploading is manual. See `docs/PUBLISHING_CHECKLIST.md`. To roll back, upload the previous code with a higher version number: the store does not accept a lower one.

## Data

| Data | Class | Where it may go |
|---|---|---|
| Rows in the tracker | personal | the user's own sheet; never logs, never a server |
| Email text | sensitive | read in the page, reduced to form fields there; the body never leaves the page script |
| Unsaved typing | personal | `chrome.storage.session`, gone when the browser closes |
| OAuth token | secret | held by Chrome; never stored or logged |
| `keys/*.pem` | secret | this machine only; ignored by git |

## Risk by path

| Tier | Paths |
|---|---|
| Top: plan, test first, independent review | `manifest.json` (permissions, scopes), `src/background/`, `src/page/gmail.js`, `src/page/recruiter.js`, `docs/PRIVACY_POLICY.md` |
| Standard | `src/popup/`, `src/page/job-boards.js`, `scripts/` |

## Rules

- No new permission, host or OAuth scope without the owner's yes. A new host turns the extension off for current users until they accept it.
- The privacy policy and store disclosures change in the same commit as the behaviour they describe.
- Text from pages and emails is untrusted: write it with `textContent`, and save it as literal text so it cannot run as a formula.
- An update never changes a cell the user did not edit. It blanks one only when the user emptied that field, and says so.
- When a recruiter does not name the company, leave it blank. Do not guess.
