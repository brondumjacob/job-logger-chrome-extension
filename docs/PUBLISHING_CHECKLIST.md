# Publishing checklist

The extension is live on the Chrome Web Store (item `padllflgokcifhhebemjkokedhfolnpc`). Uploading, Google Cloud and store settings are done by hand by the owner.

## Before the 0.3.0 upload

- [x] **Google Cloud Console → OAuth consent screen:** in production, open to everyone, with `.../auth/drive.file` as the only scope. Checked on 2026-12-22.
- [ ] **Try it with a real account.** Run `npm run build:prod`, load `dist/`, sign in, log a posting, and check the row in the sheet. Then open a recruiter email in Gmail and log that. The automated tests use a stand-in for Google, and hand-written pages that copy Gmail's structure.
- [ ] **Check an existing tracker.** Sheets made before the move to `drive.file` may not be reachable. The extension then says so and offers to create a new tracker; the old sheet stays in Drive.
- [ ] **Upload the small promotional tile** from `docs/screenshots/`. The store requires one.
- [ ] **Publish the privacy policy first.** Merging to `main` updates jobs-logger.com. It must be live before the store reviews a version that reads Gmail.

## Every release

1. Raise the version in `manifest.json` and `package.json`. The build fails if they differ.
2. Run `npm run check`, then `npm run package:cws`. This makes a production build and writes `job-application-logger-cws.zip` without the `key` field, which the store refuses.
3. If the popup looks different, run `npm run screenshot`. It replaces the picture on the homepage. Upload the same file to the store listing.
4. Upload the zip in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole).
5. If permissions or data use changed, update the listing, justifications and disclosures from [STORE_LISTING.md](STORE_LISTING.md).
6. Submit for review.

To roll back, upload the older code with a higher version number.

## Moving sign-in to production

While the consent screen is in **Testing**, only accounts on the test-user list can sign in, up to 100.

1. In [Search Console](https://search.google.com/search-console), verify `jobs-logger.com` as a Domain property.
2. On the consent screen, set the home page, privacy policy, terms and authorized domain to `jobs-logger.com`.
3. Under **Audience**, choose **Publish app**. `drive.file` is a non-sensitive scope, so no demo video or scope review is needed.

## Good to know

- The store gives the item its ID. The `key` in `manifest.json` is the store's public key (Package tab → View public key), so an unpacked build has the same ID and the same OAuth client works.
- `keys/extension-key.pem` is an older local key. It is ignored by git and must never be committed.
- The store rejected the listing on 2026-07-13 for naming six job boards in the description. Keep brand lists out of it.
- Google's app review does not accept `github.io` as a home page, which is why the site uses its own domain.
