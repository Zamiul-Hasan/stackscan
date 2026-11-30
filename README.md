# Stackscan PDF

Scan documents with your camera and turn multiple images into one clean PDF. It's an installable web app (PWA) that works on Android, iPhone/iPad, Windows, Mac, Linux and ChromeOS, and it works offline. Everything is processed on the device, so no photos are uploaded.

## Features
- **Accounts:** Continue with Google, or create an account with a password, recovery code for forgotten passwords, optional fingerprint / face unlock, auto-lock, several accounts per device
- **Profile:** photo, name & email, stats, saved signature, default scan/PDF settings, light/dark theme, backup & restore, change password, delete account
- **Library:** folders with colors, grid or list view, many saved documents, search by name *and* by scanned text, starred, sort, rename, duplicate, delete
- **Extract text (OCR):** English, Bengali, Hindi, Arabic, Urdu and more; copy or save as .txt
- **PDF extras:** signature on last/every page, watermark, page numbers, password protection
- Scan with the camera or pick many photos at once (also drag & drop or paste on desktop)
- Automatic page edge detection + perspective correction, 4-corner manual crop with magnifier
- Filters: Original, Magic color (removes shadows, whitens paper), Grayscale, Black & white
- Drag to reorder, rotate, delete with undo
- PDF export: A4 / Letter / Legal / Fit, orientation, margins, 3 quality levels
- Save PDF or Share it straight to WhatsApp, Gmail, Drive… (on phones)
- Save pages as JPG images
- Everything is stored only on the device (accounts are device accounts, not cloud accounts)
- Android: share photos from the Gallery directly into Stackscan (after installing)

## Host it (free)
Any static host works; it needs HTTPS.
- **GitHub Pages:** push these files to a repo → Settings → Pages → Deploy from branch `main` / root.
- **Netlify Drop:** drag this folder onto https://app.netlify.com/drop.

## Install
- **Android (Chrome):** open the site → tap **Install** in the app (or ⋮ → *Install app*).
- **iPhone/iPad (Safari):** Share → **Add to Home Screen**.
- **Windows/Mac/Linux (Chrome or Edge):** click the install icon in the address bar.

## Turn on "Continue with Google"
1. Go to https://console.cloud.google.com/ → create a project (any name).
2. **APIs & Services → OAuth consent screen**: choose *External*, fill in the app name and your email, save. Under *Audience*, press **Publish app**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → type **Web application**.
4. Under **Authorized JavaScript origins** add `https://zamiul-hasan.github.io` (and `http://localhost:8765` for local testing). No redirect URI is needed.
5. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) into `js/config.js`.

Google accounts are still device accounts: Google confirms who you are, and your documents stay on the device.

## Google Play
See [docs/PLAY_STORE.md](docs/PLAY_STORE.md) for the Play Console checklist, store listing text and Digital Asset Links. Store graphics are in `store/`.

## Project structure
```
index.html            App screens (sign in, library, document, profile) and dialogs
css/app.css           Look & layout — night mode first, light theme second
css/motion.css        All animations (turned off by “Reduce animations”)
js/config.js          Settings such as the Google Client ID
js/imaging.js         Crop, perspective fix, scan filters, edge detection
js/app.js             Accounts, library & folders, editor, PDF export, text extraction, profile
privacy.html          Privacy policy (linked from the app and Play listing)
store/                Play Store screenshots, feature graphic, icon
android/              Bubblewrap TWA config for the Play Store app
docs/                 Publishing guide
sw.js                 Offline support and receiving shared photos
manifest.webmanifest  Install info (name, icons, colors)
vendor/               jsPDF and SortableJS
icons/                App icons
```
