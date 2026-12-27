# Chrome Web Store Listing — Job Application Logger

Text to paste into the Chrome Web Store Developer Dashboard.

## Title

```
Job Application Logger
```

## Category

**Productivity** (closest fit; "Workflow & Planning" is the subcategory if the dashboard asks for one)

## Short description (132 characters at most)

Taken from `description` in `manifest.json`, so the two cannot differ:

```
Log job applications to Google Sheets. Reads the details from the job posting or recruiter email you have open.
```

## Full description

Do not list the job boards by name here. The store rejected that as keyword spam on 2026-07-13.

```
Job Application Logger saves you from copying and pasting every time you apply to a job.

Open it on a job posting and it fills in the company, role, location, salary and work arrangement from the page. Check it, pick a status and click Log application. It is saved to a Google Sheet in your own Google Drive.

RECRUITER EMAILS
Open a recruiter's email in Gmail and click the icon. It fills in who wrote, the role, and any company, pay and location they mention. In a list of emails, it picks out the ones that look like they are from recruiters. If you already have a role with that recruiter or company, it tells you.

FEATURES
• Reads job postings on major job boards, and does its best elsewhere
• Reads the recruiter email you have open
• Warns you before you log the same job twice, and can update the row instead
• Tracks status from first contact to offer
• Everything is in a spreadsheet you own

PRIVACY
Your data goes straight from your browser to your own Google Sheet. There is no server, no analytics and no tracking. Emails are read only when you click the icon, and their text is never saved or sent. Privacy policy: https://jobs-logger.com/PRIVACY_POLICY.html
```

## Permission justifications

**activeTab**
> When the user clicks the icon, the extension reads the current tab to fill in the form: a job posting, or the Gmail message or message list on screen. Nothing is read before that click.

**scripting**
> Runs the bundled script that reads the current tab after the user clicks the icon. Only files inside the package are run.

**storage**
> Remembers which Google Sheet is the user's tracker, whether they disconnected, and unsaved form text until the browser closes.

**identity**
> Lets the user sign in with their Google account so the extension can write to a spreadsheet in their own Drive. The token is held by Chrome.

**Host permissions (one field for all of them)**
> The job board sites (linkedin.com, indeed.com, boards.greenhouse.io, job-boards.greenhouse.io, jobs.lever.co, *.myworkdayjobs.com, glassdoor.com) are used to recognize job postings, mark the icon and read the posting when the user clicks it. sheets.googleapis.com is used to save to and read from the user's own tracker spreadsheet. Pages are never modified.

**Remote code**
> No. All code is in the package. Requests to sheets.googleapis.com exchange JSON only.

**OAuth scope drive.file**
> Creates the tracker spreadsheet and reads and writes its rows. The extension cannot see any other file in the user's Drive.

## Data disclosures (Privacy practices tab)

Version 0.3.0 reads Gmail, so these must be updated before it is submitted:

- **Personally identifiable information:** yes (recruiter names and email addresses the user chooses to save).
- **Personal communications:** yes (the open email is read to fill in the form; its text is not saved or sent).
- **Website content:** yes (job postings).
- **Authentication information, health, financial, location, web history, user activity:** no.
- Certify all three statements: not sold, not used for unrelated purposes, not used for creditworthiness.

## Single purpose

```
Job Application Logger has one purpose: to save the details of job applications, from the job posting or recruiter email the user has open or typed by hand, to a spreadsheet the user owns.
```

## Assets checklist (see docs/PRIVACY_POLICY.md and README for content)

- [ ] Store icon: 128×128 PNG — have one at `dist/icons/icon128.png`, confirm it follows the 96×96-glyph-with-16px-transparent-padding convention before submitting
- [x] Screenshot, 1280×800 PNG: `docs/screenshots/cws-screenshot-1-autofill.png`. Remake it with `npm run screenshot` when the popup changes. Up to 4 more are allowed
- [x] Small promotional tile, 440×280 PNG: `docs/screenshots/cws-promo-tile-440x280.png`. Drawn in `scripts/promo-tile.html`; remake it with `npx playwright screenshot --viewport-size=440,280 "file://$PWD/scripts/promo-tile.html" docs/screenshots/cws-promo-tile-440x280.png`
- [ ] Marquee promo tile: 1400×560 PNG/JPEG (optional, only needed if seeking featured placement)
- [x] Hosted, publicly-reachable privacy policy URL — https://jobs-logger.com/PRIVACY_POLICY.html (custom domain, replaces the github.io URL — see below) — raw GitHub fallback still works too: https://raw.githubusercontent.com/brondumjacob/job-logger-chrome-extension/main/docs/PRIVACY_POLICY.md
- [x] Homepage — https://jobs-logger.com/ (`docs/index.html`) — paste into the CWS "Homepage URL" field on the Support tab and the OAuth consent screen's Application home page field
- [x] Terms of Service — https://jobs-logger.com/TERMS_OF_SERVICE.html (`docs/TERMS_OF_SERVICE.md`) — CWS doesn't require a dedicated ToS field, but it's linked from the homepage and privacy policy, and add it to the OAuth consent screen's Terms of Service field too

**Custom domain migration (2026-07-12):** Google's OAuth review rejected the `brondumjacob.github.io` homepage — third-party platform subdomains (github.io, vercel.app, etc.) can't be verified as "owned by you," per Google's own app-homepage guidance. Bought `jobs-logger.com` and pointed it at the same GitHub Pages site via `docs/CNAME`. All internal links in `index.html`/`PRIVACY_POLICY.md`/`TERMS_OF_SERVICE.md` are relative, so no content changes were needed — only DNS + this checklist + the OAuth consent screen fields need updating to the new domain.
