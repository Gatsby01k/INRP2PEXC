# ADR 0035 — The app on a phone: installable site, and Android in Google Play

Status: **Proposed** — owner's choice of 2026-11-28: an app, Android first. No migration; nothing of the escrow, the
ledger, settlement or pricing changes.

## 1. Context

Almost every client and trader in India is on an Android phone, and a P2P deal runs on timers: the person who misses
"the trader accepted, pay ₹" loses the deal. The site already had a service worker and web push (ADR 0033 §2.6), but no
web app manifest, so a phone could not install it, and Chrome never offered to. Google Play is also where people in India
look for an exchange, and an app there reads as a real business.

A native app would be a second and third product to build, review and release, while the site ships several times a
day. The site is already the app; what it lacked was the shell.

## 2. Decision

### 2.1 The client host is installable
`/manifest.webmanifest` on `APP_HOST` (proxy: answered without a session there, refused on the other hosts). Name
"INRP2P Exchange", short "INRP2P", `start_url` `/` (the proxy takes each person to their own first page: the Exchange, or
a trader's Traders/desk), `display: standalone`, the workspace's room `#faf8f5` behind the status bar and the mark's
orange `#f04e23` behind the launch screen. Icons are cut from `brand/inrp2p-mark.png` into `brand/app/` (192 and 512
rounded, 512 maskable) and served as the build's hashed files. The sign-in, "Open your exchange" and every workspace
page link it. Chrome on Android then offers to install on its own; the account menu keeps an "Install the app" row for
as long as Chrome holds that offer.

Notifications carry the app's icon, and in Android's status bar a white mark on transparency (`brand/app/badge-96.png`):
a coloured badge is drawn as a blank square.

### 2.2 The Android app is the site in a Trusted Web Activity
`apps/android` — package `com.inrp2p.app` (permanent in Google Play), `minSdk` 24, `targetSdk` 36, Google's
`androidbrowserhelper`. It opens `https://app.inrp2p.com/` in Chrome with no address bar, after an orange launch screen
with the mark. A link to `app.inrp2p.com` tapped anywhere on the phone (Telegram, email) opens in the app. The site's
web push is delegated to the app, so notifications arrive under its name. Long-press on the icon: Exchange, History.

There is no app code: a page changes for app and site together, with no store release. A store release is needed only
for the shell (icon, colours, Android version).

### 2.3 The host vouches for the app
Chrome removes the address bar only when `/.well-known/assetlinks.json` on the host names the app's signing certificate.
It is built from the deployment's `ANDROID_APP_CERTS` (SHA-256 fingerprints, comma-separated): Google Play's app-signing
key and the upload key. A value that is not a fingerprint is dropped, so a typo can only leave the bar visible; it can
never vouch for another app. With no value the file is `[]`.

`ANDROID_PLAY_LISTED=true`, once the app is public in Play, makes Chrome offer the Play app instead of installing the
site (`prefer_related_applications`).

### 2.4 Builds
`.github/workflows/android.yml` builds the debug APK and the release bundle on every change under `apps/android` or
`brand/app`, and keeps them as artifacts for 14 days. The upload key never enters the repository: locally in
`apps/android/keystore.properties` (git-ignored), in CI as four secrets. Without them the bundle is unsigned.

### 2.5 On the landing
Most visitors arrive at `inrp2p.com`, not the app host, so the site offers the app itself:
- **A section after the workspace** (`#app`): "Download for Android" — the signed APK, served from the public host at
  `/download/inrp2p.apk` (`apps/web/public/download/`) — and "Add to iPhone", a sheet with Safari's two taps that opens
  the workspace. On a computer, a QR code for `inrp2p.com/app`. The phone the page is on puts its own way first.
- **A banner on a phone's screen**, on every public page, once the visitor is past the first screen and while the section
  is not in view: the app's icon and a Get button. Put away, it stays away on that phone for a fortnight; it is never
  shown inside the app.
- **"App" in the masthead**, and "Get the app" in the footer.
- **`inrp2p.com/app`**, the address to print on adverts: it opens the home page at the section.

The APK on the site is a release build signed with INRP2P's own key (kept off the repository). Until Google Play, a new
app version is a new file there; `ANDROID_APP_CERTS` must carry that key's SHA-256 for the app to open without Chrome's
bar.

## 3. Not now
- **iPhone app.** Apple does not accept a wrapped site, so a real iOS app means a native build. Until then an iPhone
  installs the site from Safari (Share → Add to Home Screen), which is also what gives it web push.
- **Native screens** (a home-screen widget with the rate, biometrics in the shell). Possible inside `apps/android` later;
  passkeys already work in Chrome.

## 4. Owner steps
See `apps/android/README.md`: a Google Play developer account, the upload key, the first upload, then the two certificate
fingerprints into `ANDROID_APP_CERTS` on Vercel and a redeploy. Push needs `WEB_PUSH_*` switched on, as before.
