# Job Application Logger (Chrome extension)

Logs job applications to a Google Sheet you own. Open it on a job posting and the form is already filled in. Open it on a recruiter's email in Gmail and it fills in the recruiter, role and pay from the message.

- Reads LinkedIn, Indeed, Greenhouse, Lever, Workday and Glassdoor. Other sites are read as well as possible, and you can always type.
- Warns before logging the same job twice, and can update the existing row instead.
- Tells you when you already have a role at the same company, or with the same recruiter.
- In a Gmail list, picks out the emails that look like they are from recruiters.

There is no server. Your data goes from the browser to your own sheet. See the [privacy policy](docs/PRIVACY_POLICY.md).

## Install

From the [Chrome Web Store](https://chromewebstore.google.com/detail/padllflgokcifhhebemjkokedhfolnpc), or from source (Node 22 or newer):

```bash
npm ci
npm run build
```

Then open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick `dist/`.

That is a development build: no Google sign-in, and rows are kept in the browser. For a build that writes to Google Sheets, run `npm run build:prod` and follow [Google Cloud setup](docs/GOOGLE_CLOUD_SETUP.md).

## Gmail

Open an email, then click the extension icon. It reads the message on your screen, only at that moment. The form it fills in, not the message, is kept in the browser until you save it or close Chrome, so nothing is lost if the popup closes. Nothing is sent anywhere until you press **Log application**. It does not use the Gmail API and cannot see the rest of your mailbox.

- On a list of emails it shows the likely recruiters. Choose one to fill in the form from its preview.
- When a recruiter does not name the client, it says so instead of guessing. You can log it as "Undisclosed".
- Check what it filled in. Emails are written freely, so some guesses will be wrong.

## Develop

| Task | Command |
|---|---|
| Unit tests | `npm test` |
| Coverage (fails under 90% of lines) | `npm run coverage` |
| Browser tests | `npm run test:e2e` |
| Lint | `npm run lint` |
| Lint, unit and browser tests | `npm run check` |
| Package for the Chrome Web Store | `npm run package:cws` |

The browser tests need Chromium once: `npx playwright install chromium`.

How it fits together is in [CLAUDE.md](CLAUDE.md). Releasing is in [the publishing checklist](docs/PUBLISHING_CHECKLIST.md).

## License

[MIT](LICENSE)
