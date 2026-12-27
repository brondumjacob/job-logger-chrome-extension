---
---

# Privacy Policy — Job Application Logger

**Effective date:** 2026-12-27
**Contact:** jacob.t.brondum@gmail.com

This describes what Job Application Logger ("the extension") does with data. It was checked against the source code of version 0.3.0.

## What the extension does

It lets you save details about a job (company, role, location, salary, recruiter, status, notes) to a spreadsheet in your own Google Drive. You can type the details, or let the extension read them from the job posting or email you have open.

## What it reads, and when

**The page you are on, when you open the extension.** Clicking the icon reads the current tab once to fill in the form:

- **Job postings:** job title, company, location, salary, work arrangement and the page address.
- **Gmail:** if the tab is Gmail, it reads the message you have open, or the list of messages on screen. It looks for signs that the sender is a recruiter and picks out the sender's name, email address and firm, the subject, the date, and any company, role, location, salary and work arrangement mentioned. The text of the message is examined inside the Gmail page and is not copied out of it, saved or sent anywhere.

The extension does not use the Gmail API, cannot open other messages, and does not read Gmail in the background.

**Page addresses, to mark the icon.** On the supported job boards (LinkedIn, Indeed, Greenhouse, Lever, Workday, Glassdoor), the extension checks the address of the page to show a "+" on its icon when it is a job posting. The address is not stored or sent.

## Where it goes

- **Your Google Sheet.** When you press "Log application" or "Update that row", what is in the form is written to a spreadsheet in your own Google Drive, using your own Google authorization. The extension also reads that spreadsheet, to warn you about jobs and recruiters you already have.
- **Your browser.** What is in the form, and the result of the last save, are kept in memory so that closing the popup does not lose them. They are cleared once the save has been shown, or when you close the browser.
- **Chrome sync.** The name and address of your tracker spreadsheet are kept in Chrome's synced storage, so your other computers use the same one. If you have Chrome sync on, Google stores this with your account.

The developer has no server and receives nothing. The only address the extension contacts is `sheets.googleapis.com`. Google sign-in is handled by Chrome. There is no analytics, advertising or tracking, and nothing is sold or shared.

A development build, which is not the one in the Chrome Web Store, keeps rows in the browser instead of a Google Sheet.

## Google API Services User Data Policy

The extension's use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements:

- It asks only for the `drive.file` scope, which covers files the extension itself created: your tracker. It cannot see any other file in your Drive.
- The data is used only to save and show your job applications. It is not used for advertising, is not transferred to anyone, and is not read by the developer.

## Security

- Requests go straight from your browser to Google over HTTPS.
- The sign-in token is held by Chrome. The extension does not store or log it.
- Your tracker has the same protection as any other file in your Google Drive.

## Keeping and deleting data

- Delete rows, or the whole spreadsheet, in Google Drive.
- Remove the extension to clear what it keeps in the browser.
- "Disconnect Google Sheets" in the extension's settings signs it out on this computer. To withdraw its access completely, use [myaccount.google.com/permissions](https://myaccount.google.com/permissions).

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the current tab when you click the icon, including Gmail. |
| `scripting` | Run the code that reads that tab. |
| `storage` | Remember your tracker, whether you disconnected, and unsaved typing. |
| `identity` | Sign in with your Google account. |
| Job board sites | Recognize job postings there and read them. |
| `sheets.googleapis.com` | Save to and read from your tracker. |

## The Mac app

Job Logger for Mac is a separate app. Everything above is about the extension; this is about the app.

- **Your applications** are saved in an Excel file you choose on your Mac. The app keeps the last 10 versions of it, your settings and an error log in `~/Library/Application Support/Job Logger`. If you keep your tracker in a synced folder such as iCloud Drive, that service stores it too.
- **Job postings:** when you press "Fill from link", the app downloads that page from the job site, as a browser would.
- **New versions:** once a day while it runs, the app reads `jobs-logger.com/mac.json`. It sends nothing about you or your applications. Like any website, the one that hosts the file, GitHub, sees your internet address.

There is no account, analytics, advertising or tracking, and the developer receives nothing. To delete everything, delete the app, that folder and your tracker.

## Changes

If this policy changes, the date above changes too. Material changes are noted in the Chrome Web Store listing.

## Source code

[github.com/brondumjacob/job-logger-chrome-extension](https://github.com/brondumjacob/job-logger-chrome-extension)
