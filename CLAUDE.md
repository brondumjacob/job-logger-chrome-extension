# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Project: Job Logger Chrome Extension

## Purpose
Chrome extension that logs job applications to the user's own Google Sheet, filling the form from the open job posting or, in Gmail, from the open recruiter email.

## Status
0.3.0, not yet uploaded. The store has the published 0.2.x. Before uploading, work through `docs/PUBLISHING_CHECKLIST.md`: a real sign-in and a real Gmail message are not covered by the tests.

## Tech Stack
- Manifest V3, plain JavaScript modules, no UI framework, no runtime dependencies
- esbuild bundles; ESLint; `node --test` with linkedom; Playwright and axe for browser tests
- Node 22+, npm

## Commands
| Task | Command |
|------|---------|
| Install | `npm ci` |
| Development build (no Google) | `npm run build`, then load `dist/` in `chrome://extensions` |
| Production build | `npm run build:prod` |
| Store package | `npm run package:cws` |
| Lint, unit and browser tests | `npm run check` |
| Coverage, at least 90% of lines outside `src/popup/`, which the browser tests cover | `npm run coverage` |
| New homepage and store picture | `npm run screenshot` |

## Key Paths
| Path | What |
|------|------|
| `src/shared/` | Columns and options (`constants.js`), text parsing (`text.js`), site rules (`sites.js`) |
| `src/background/tracker.js` | The rules: matching, logging, updating. Works on any store |
| `src/background/sheets.js`, `local-store.js` | The two stores: Google Sheets and development |
| `src/background/auth.js` | Google sign-in through `chrome.identity` |
| `src/page/job-boards.js`, `gmail.js`, `recruiter.js` | Read a posting; read Gmail; decide if an email is from a recruiter |
| `src/background/saves.js` | Runs a save and keeps its outcome |
| `src/shared/badge.js` | The "+" and "!" on the icon, and saves that still need attention |
| `src/popup/` | `popup.js` (start), `form.js` (fields), `saving.js`, `recruiters.js` (Gmail), `account.js`, `tracked.js` (heads-ups), `page.js` (open tab, drafts) |
| `scripts/build.mjs`, `package.mjs` | Build into `dist/`; make the store zip |
| `tests/`, `e2e/` | Unit tests; browser tests with fixtures |

## How it works
1. The popup opens and runs `read-posting.js` or `read-gmail.js` in the tab with `chrome.scripting`. There are no content scripts.
2. The popup fills the form. Fields the user edited are never overwritten.
3. The popup messages the service worker: `STATUS`, `SIGN_IN`, `SIGN_OUT`, `FIND_MATCHES`, `FIND_RECRUITERS`, `LOG`, `UPDATE`. Replies are `{ok: true, result}` or `{ok: false, code, error}`; codes are in `constants.js`.
4. `LOG` and `UPDATE` finish in the worker even if the popup closes. `saves.js` keeps the outcome in `chrome.storage.session` until a popup has shown it, runs one save at a time, and puts "!" on the icon after a failure. If the tab has moved on, the next popup shows the failure with a way back.

`DEV_MODE` is set by the build, not by hand.

## Decisions
- **Gmail without the Gmail API** (2026-12): reads the open tab on click through `activeTab`. No new scope, no restricted-scope review, no new warning for current users. The cost is that it depends on Gmail's page structure (the selectors are in `gmail.js`).
- **`drive.file` scope** (2026-07): only the sheet the extension created. No OAuth verification needed.
- **Columns are found by header**, so users can move and add columns.
- **Updating** fills blanks and saves edited fields, including ones the user emptied. Notes are added to, not replaced. The original date stays, except that updating a "Not Yet Applied" row with another status moves both its status and date on.
- **Saves with a lost answer**: Google may have stored the row. The tracker is read again to find out; if that fails too, the popup says to check instead of "not saved" (`ERROR.UNSURE`).
- **Job board hosts stay in the manifest**: reading a page needs only `activeTab`, but the "+" on the icon needs the address of tabs the user has not clicked on. Removing them would remove that published feature.
- **"Undisclosed" is not one company**: two such rows match only if the recruiter is the same.
- **Column A needs a heading**: Google appends from the first headed column, so a blank one would shift the row. Logging is refused with an explanation.
- **The Mac app is offered here**: its own repository is private, so `docs/mac.html` is its download page, `docs/mac.json` names the version the app compares itself with, and the `.dmg` is a release of this repository tagged `mac-v…`. Publish the release first, then merge the page.
- **Owner-only docs are not published**: `docs/_config.yml` keeps the store listing, checklist and Cloud setup off jobs-logger.com.
- **Cells are saved as literal text**, so nothing from a page can run as a formula.
- **No brand lists in the store description**: rejected as keyword spam on 2026-07-13.

## Known Issues / Deferred Work
- The Gmail reader has only been tested against hand-written pages that copy Gmail's structure, not live Gmail.
- A tracker in the Drive trash still accepts writes, and `drive.file` through the Sheets API cannot tell.
- The OAuth consent screen is in production with only `drive.file` (checked 2026-12-22).

## Notes
- `ENGINEERING.md` has the release gate, data rules and risk by path. `DESIGN.md` and `PRODUCT.md` guide the UI.
- Global skill routing and coding standards are in `~/.claude/CLAUDE.md`

## Arsenal (Global)
Skills, agents, and MCP servers are available in every session via `~/.claude/CLAUDE.md`.
Full index with trigger conditions: `~/.claude/skills/INDEX.md`

Key skills active in this project:
- **brand-voice** — marketing copy, messaging, tone review
- **frontend-design** — UI implementation, component design, visual polish
- **canvas-design** — posters, design artifacts, visual systems
- **theme-factory** — apply color/font themes to any artifact
- **figma-automation** — Figma files, tokens, exports via MCP
- **shadcn** — shadcn/ui components and design systems
- **emil-design-eng** — UI polish, animation, micro-interaction guidance
- **userinterface-wiki** — CSS, animation, typography, UX pattern review
- **brand-guidelines** — user-facing copy, error messages, empty states
- **escalation** — incidents and decisions needing executive action
- **context7-mcp** — library/framework documentation lookup
- **neon-postgres** — Neon Serverless Postgres tasks

## Personal Memory MCP

**Server:** `https://memory.jacobmemory.dev/mcp`

- **Session start**: call `search_memory` with keywords relevant to this project or the current task
- **During session**: call `save_memory` when the user shares preferences, decisions, project context, or facts worth retaining long-term — not one-off remarks
- Use tags: `work`, `preferences`, `projects/job-logger-chrome`, etc.
- Tools: `save_memory` · `search_memory` · `list_memories` · `delete_memory`
