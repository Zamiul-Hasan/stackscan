# Publishing Stackscan on Google Play

Stackscan ships to Google Play as a **Trusted Web Activity (TWA)**: a small Android app that opens
https://zamiul-hasan.github.io/stackscan/ full screen. Updates to the website reach Play users right away; you only
upload a new bundle when the Android shell itself changes.

| Item | Value |
|---|---|
| Package name | `io.github.zamiulhasan.stackscan` |
| Version | 1.0.0 (version code 1) |
| Target / compile SDK | 36 (Android 16) · min SDK 24 (Android 7.0) |
| Upload key alias | `upload` |
| Upload key SHA-256 | `60:FC:2E:D0:5D:25:FB:89:1E:A2:5A:1A:AE:ED:CA:49:FD:78:FF:68:3E:8C:F6:44:6A:D5:A2:A8:DA:C3:F1:F9` |
| Privacy policy | https://zamiul-hasan.github.io/stackscan/privacy.html |

The signed bundle, test APK and upload keystore are **not** in this repository (they are private). They were handed
to the owner separately.

## 1. Before you upload

1. **Keep the keystore safe.** Back up `stackscan-upload.keystore` and its password somewhere private (password
   manager + cloud drive). With Play App Signing, Google can reset a lost upload key, but it takes days.
2. **New personal developer accounts:** Google requires a **closed test with at least 12 testers for 14 days** before
   you can apply for production. Plan for this.

## 2. Create the app in Play Console

1. Play Console → **Create app** → name `Stackscan: PDF Scanner`, default language English, **App**, **Free**.
2. Accept the declarations.

## 3. Upload the bundle

1. **Test and release → Testing → Closed testing** (or Internal testing first) → Create release.
2. Accept **Play App Signing** (recommended).
3. Upload `stackscan-1.0.0.aab`. Release name `1.0.0`. Release notes: see below.

## 4. Digital Asset Links (removes the browser bar)

The app only opens full screen once the website proves it belongs to the app.

1. Play Console → **Test and release → App integrity → App signing**. Copy the **SHA-256 certificate fingerprint**
   of the *App signing key*.
2. Put it in `assetlinks.json` in place of `PASTE_PLAY_APP_SIGNING_SHA256_HERE` (keep the upload key line too).
3. The file must be served from the domain root:
   `https://zamiul-hasan.github.io/.well-known/assetlinks.json`.
   GitHub serves the domain root from a repository named **`Zamiul-Hasan.github.io`**. Create it (public), add
   `.well-known/assetlinks.json` and an empty `.nojekyll` file, and turn on Pages for it (Deploy from a branch → main → / root).
4. Check: https://developers.google.com/digital-asset-links/tools/generator

Until this is done the app still works; Android just shows a thin address bar at the top.

## 5. Store listing

**App name (30):** Stackscan: PDF Scanner

**Short description (80):**
Scan documents to clean PDFs. Private, offline, with text extraction & signature.

**Full description:**

Stackscan turns your phone into a fast, private document scanner. Photograph receipts, notes, contracts and ID cards,
and get clean, straight, shadow-free PDFs in seconds.

SCAN BEAUTIFULLY
• Automatic edge detection straightens tilted photos
• Fine-tune the corners with a magnifier
• Magic Color, Grayscale and Black & White filters remove shadows and sharpen text
• Brightness and contrast controls for every page

STAY ORGANIZED
• Colored folders, stars, grid or list view
• Search document names and the text inside your scans
• Select several documents to move, merge or delete
• Trash keeps deleted documents for 30 days

SHARE PERFECT PDFS
• A4, Letter, Legal or fit-to-image pages, margins and quality levels
• 2 pages per sheet for ID cards, 4 per sheet to save paper
• Add your signature, a watermark, page numbers or a password
• Save or share straight to WhatsApp, Gmail, Drive and more

EXTRACT TEXT (OCR)
• Turn scans into editable text in English, Bengali, Hindi, Arabic, Urdu and more
• Copy it or save it as a .txt file

PRIVATE BY DESIGN
• Your scans never leave your device — no cloud uploads, no ads, no tracking
• Password, fingerprint / face unlock and auto-lock
• Optional Continue with Google
• Works offline · Night mode

**Category:** Productivity · **Tags:** Document scanner, PDF, Productivity

**Graphics** (in `store/`): `icon-512.png`, `feature-graphic.png` (1024×500), `phone-1.png` … `phone-6.png` (1080×1920).

**Release notes (1.0.0):** First release: scan to PDF, auto-crop, filters, folders, OCR, signature, password-protected PDFs and night mode.

## 6. App content answers

| Section | Answer |
|---|---|
| Privacy policy | https://zamiul-hasan.github.io/stackscan/privacy.html |
| Ads | No, the app does not contain ads |
| App access | All functionality is available. On first launch the reviewer creates a local account with any name and password (or uses Continue with Google). No credentials needed. |
| Content rating | Questionnaire category **Utility, productivity, communication or other**; answer **No** to all content questions → rated Everyone / PEGI 3 |
| Target audience | 13 and over (not designed for children) |
| News app | No |
| Data safety | **No data collected, no data shared.** All photos, documents, account details and signatures are processed and stored only on the device. (Google’s guidance: data processed only on the device is not “collected”.) Encryption in transit: not applicable. Users can delete data in the app (Delete account) or by uninstalling. |
| Government app / Financial features / Health | No |

## 7. Updating later

* **Website changes** (most updates): just push to `main`; installed apps pick them up automatically.
* **Android shell changes** (icon, name, package settings): bump `appVersionCode` in `android/twa-manifest.json`,
  regenerate with Bubblewrap and sign with the same upload key.
