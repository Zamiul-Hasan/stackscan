# Security

Stackscan has no server. Everything a user creates stays on their device, so the main risks are someone with access
to the device, a malicious web page, and lost signing credentials. These are the protections in place.

## Accounts
- Passwords and recovery codes are stored only as **PBKDF2-HMAC-SHA256 hashes, 600,000 rounds, 16-byte random salt**
  (OWASP recommendation). Older hashes are upgraded automatically at the next sign-in.
- Minimum password length **8 characters**.
- **Brute-force protection:** after 5 wrong passwords or recovery codes, sign-in is blocked for 30 s, then 1, 2, 4 … min (max 1 hour).
- Recovery code: 60 bits of randomness, shown once, stored hashed.
- New password accounts **auto-lock after 15 minutes** of inactivity (changeable in Profile → Security).
- Optional fingerprint / face unlock uses the device’s screen lock (WebAuthn platform authenticator).

## Google sign-in
- The ID token’s **RS256 signature is verified** against Google’s published keys (`www.googleapis.com/oauth2/v3/certs`).
- Checked: audience = our client ID, issuer = accounts.google.com, not expired, **per-session nonce** (blocks replayed tokens), verified email.

## Browser protections
- **Content Security Policy:** scripts only from this site (plus Google’s sign-in script when enabled), no plugins,
  no inline scripts, `base-uri` and `form-action` locked to this site.
- **No third-party code for OCR:** the text-recognition engine is self-hosted in `vendor/tesseract/`. Only language
  *data* files are downloaded.
- **Clickjacking:** the app refuses to run inside another site’s frame.
- All user-provided text is inserted as text, never as HTML.
- Backups and shared files are validated before use (image types only, size and count limits).

## Data at rest
- Documents live in the browser’s per-site storage, which other apps and sites cannot read. Android encrypts device storage.
- **Backups are encrypted with AES-256-GCM**; the key is derived from a backup password (PBKDF2-SHA256, 600,000 rounds).

## Limits (being honest)
- Anyone who has your **unlocked device and browser developer tools** can read app storage. Use a device screen lock and auto-lock.
- On-device sign-in protects access in the app; it is not the same as server-side accounts.

## Release signing credentials
- The upload keystore and its password are **never committed** (`.gitignore` blocks `*.keystore`, `*.jks`, `*.aab`, `*.apk`, `keystore-password.txt`).
- Use **Play App Signing** so Google holds the app signing key; the upload key can be reset by Google if lost.
- Store the keystore and password in a password manager and one offline backup.

## Reporting a vulnerability
Open a private security advisory: https://github.com/Zamiul-Hasan/stackscan/security/advisories/new
