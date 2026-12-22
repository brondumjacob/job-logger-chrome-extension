# Google Cloud Setup Guide

This guide walks you through setting up Google Cloud credentials for the Job Application Logger extension.

You only need this for a production build. `npm run build` makes a development build that skips Google and keeps rows in the browser.

## Step 1: Create a Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click the project dropdown (top left) → **New Project**
3. Name it: `Job Application Logger`
4. Click **Create**
5. Wait for the project to be created, then select it

## Step 2: Enable Google Sheets API

1. Go to **APIs & Services** → **Library**
2. Search for "Google Sheets API"
3. Click on **Google Sheets API**
4. Click **Enable**

## Step 3: Configure OAuth Consent Screen

1. Go to **APIs & Services** → **OAuth consent screen**
2. Select **External** (unless you have a Google Workspace org)
3. Click **Create**
4. Fill in:
   - **App name**: Job Application Logger
   - **User support email**: Your email
   - **Developer contact email**: Your email
5. Click **Save and Continue**
6. On **Scopes** page, click **Add or Remove Scopes**
   - Search for `drive.file`
   - Check `https://www.googleapis.com/auth/drive.file`
   - Click **Update**
   - `drive.file` is a non-sensitive scope, so it needs no OAuth review.
7. Click **Save and Continue** through remaining screens
8. Under **Test users**, add your Google account

## Step 4: Create OAuth 2.0 Credentials

1. Go to **APIs & Services** → **Credentials**
2. Click **+ Create Credentials** → **OAuth client ID**
3. Application type: **Chrome Extension**
4. Name: `Job Logger Extension`
5. **Item ID**: You'll need your extension ID:
   - Go to `chrome://extensions/`
   - Enable Developer mode
   - Load your unpacked `dist/` extension
   - Copy the **ID** (looks like: `abcdefghijklmnopqrstuvwxyz123456`)
6. Paste the extension ID
7. Click **Create**
8. **Copy the Client ID** (looks like: `123456789-abcdef.apps.googleusercontent.com`)

## Step 5: Update manifest.json

Open `manifest.json` and update the `oauth2` section:

```json
"oauth2": {
  "client_id": "YOUR_ACTUAL_CLIENT_ID.apps.googleusercontent.com",
  "scopes": [
    "https://www.googleapis.com/auth/drive.file"
  ]
}
```

Then run `npm run build:prod` and reload the extension.

## Step 6: Reload Extension

1. Go to `chrome://extensions/`
2. Click the refresh icon on your extension
3. Click the extension icon — it should now show "Sign in with Google"

---

## Columns

The extension creates the sheet with the columns in `src/shared/constants.js`. It finds them by their header, so you can move them and add your own. Do not rename or delete them.

---

## Troubleshooting

### "Access blocked: This app's request is invalid"
- Make sure the extension ID in Google Cloud matches your actual extension ID
- Rebuild and reload the extension after updating `manifest.json`

### "This app isn't verified"
- During development, this is expected
- Click **Advanced** → **Go to Job Application Logger (unsafe)**
- Publishing in the Chrome Web Store does not remove it. That depends on the OAuth consent screen: see "Moving sign-in to production" in the publishing checklist

### "Error: redirect_uri_mismatch"
- The extension ID changed (happens when you reload unpacked extensions)
- Update the Item ID in Google Cloud Console to match the new ID

### Extension ID changes
- Keep the `"key"` field in `manifest.json`. It fixes the ID.
