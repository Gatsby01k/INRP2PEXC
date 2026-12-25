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
"INRP2P Exchange", short "INRP2P", `start_url` `/` (the proxy takes each person to their own first page: the Exchange,
or a trader's Traders/desk), `display: standalone`, the window's orange `#f04e23` behind the status bar and the launch
screen (DECISIONS D-47; until then the bar was the old workspace's `#faf8f5`). Icons are cut from
`brand/inrp2p-mark.png` into `brand/app/` (192 and 512 rounded, 512 maskable) and served as the build's hashed files.
The sign-in, "Open your exchange" and every workspace page link it. Chrome on Android then offers to install on its own;
the account menu keeps an "Install the app" row for as long as Chrome holds that offer.

Notifications carry the app's icon, and in Android's status bar a white mark on transparency (`brand/app/badge-96.png`):
a coloured badge is drawn as a blank square.

### 2.2 The Android app is the site in a Trusted Web Activity
`apps/android` — package `com.inrp2p.app` (permanent in Google Play), `minSdk` 24, `targetSdk` 36, Google's
`androidbrowserhelper`. It opens `https://app.inrp2p.com/` in Chrome with no address bar, after a launch screen of its
own (§2.9). A link to `app.inrp2p.com` tapped anywhere on the phone (Telegram, email) opens in the app. The site's web
push is delegated to the app, so notifications arrive under its name. Long-press on the icon: Sell and buy, Passbook,
Ask Bhai.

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
`apps/android/keystore.properties` (git-ignored), in CI as four secrets. Without them the bundle is unsigned. The same run
puts the signed file the site hands out on two Android phones, emulators of 9 and 15 (`apps/android/phone.sh`): it must install over
the one before it and open without a crash, and leaves pictures of the app's own screens and of the widget.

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

> 2026-12-22 (DECISIONS D-47): the home page is Bhai's window now. Its `#app` is two keys, Android and iPhone, without a
> QR code; the offer at the foot of a phone's screen is a slip of paper there, and it and the iPhone's steps are told in
> the page's language. The guides and the traders' pages keep the banner above. When it shows and how it is put away is
> one behaviour for both (`_landing/app/useAppReach.ts`).

> 2026-12-25 (DECISIONS D-52): where a page keeps the visitor's deal at the foot of a phone's screen, the app is offered
> there only from the end of the page's paper on. The deal is what they came for; the app is for whoever stays.

The APK on the site is a release build signed with INRP2P's own key (kept off the repository). Until Google Play, a new
app version is a new file there; `ANDROID_APP_CERTS` must carry that key's SHA-256 for the app to open without Chrome's
bar.

### 2.6 The Android shell, 1.2 (2026-12-02)
- **The rate on the home screen.** A widget (`RateWidget`, 4×2, resizable): USDT in rupees at the market's middle, its
  change and last day as a line, Buy and Sell, and the time it was read — from the public `/api/market-rate`, the
  app's only network use of its own (no redirects, 64 KB at most, six seconds). It refreshes every half hour, on a tap of
  its refresh mark, and whenever the app opens; with no connection it keeps the last reading and says "Offline · time".
  A tap opens the Exchange. *(Since 1.4 it is Bhai's shop with what one USDT brings on its board: §2.9.)*
- **Faster to open.** Chrome starts while the launch screen is still coming up; a deal link tapped while the app is open
  goes to the app already open (`navigate-existing`), not a second copy; the app keeps to portrait on a phone.
- **Notifications drop down** over whatever is on screen (high-priority), and the icon's long-press adds "Ask Bhai".
- **Locked down.** No backup of the app's data (`allowBackup=false`, no cloud or device-to-device transfer), no plain
  HTTP and only the system's certificate authorities (`network_security_config`), back gestures on Android's own
  terms, and no debug logging in the release build (R8 removes it — the TWA library otherwise logs the address it opens,
  which for the bank SMS check carries the message).
- **Its version.** Every page of the app host the app opens — from its icon, a deal link, the bank SMS check — gets
  `?app-version=<versionCode>` (not `/api/` addresses). Android names the app as the referrer of that first request
  only (`android-app://com.inrp2p.app/`), and the host's `no-referrer` drops it at the first redirect, so the proxy is
  the one place that can tell: on that request it keeps the version in a cookie of the app host
  (`inrp2p-app-version`, 400 days, readable by the page), `0` for an app from before 1.2, which says nothing. The
  parameter is taken out of where the app lands, out of the sign-in's way back, and out of the page's address (§2.7).

### 2.7 Never a dead screen, and never an old app
- **Offline.** The client host's service worker (`/sw.js`, `server/service-worker.ts`) is registered for everyone on
  the host, once the page has loaded and the phone is idle — not only for whoever turned notifications on. A page asked
  for with no connection is answered with the app's own page (`server/offline-page.ts`) which comes back by itself when
  the connection does: on the phone's `online` event, or when `/api/health/live` answers, asked less often each time.
  It is the window with its shutter down, OFFLINE in its lights (D-47), and says in the language the person chose that
  a deal's USDT stays locked meanwhile. The worker holds it whole, drawn in lines, 4 KB of the script; the letters are
  the site's where the phone still has them, the phone's own where it does not. Status 200: Chrome holds a Trusted Web
  Activity to a page that works offline. Nothing is cached, ever: every page is the server's, through navigation
  preload, so the worker costs no time; everything that is not a page load is routed past the worker by the browser
  itself (Chrome's static routes). To take the worker away, serve `/sw.js` as a 404 (browsers then drop it) or as a
  script that unregisters.
- **The update.** The app from the site has no store to update it. In the Android app's own window — Android and
  full-screen; Chrome's tabs share its cookie but never run full-screen — where the version the proxy kept (§2.6) is
  older than the site's file (`ANDROID_APP_VERSION`, kept equal to `versionCode` by a test), a card shows under the bar:
  "A new version of the app is here", Update (the APK) and Not now (three days). Never in a browser tab, and never on a
  phone where the app has not opened a page.
- **The count on the icon.** Where the home screen shows one (an iPhone with notifications on, a desktop), the app's
  icon carries the person's unread count.

### 2.8 The iPhone: the site on the home screen
Apple does not accept a wrapped site, so on an iPhone the app is the site added from Safari — and only there does an
iPhone send a site's notifications. So:
- **Its own launch screen**: Bhai at his window, as on Android (§2.9), instead of a white flash — one picture per iPhone
  screen size (`brand/app/splash/`, `pnpm --filter @inrp2p/web app:splash`, 13 sizes from the SE to the 17 Pro Max),
  matched by iOS on the exact screen. An iPhone keeps the picture it took when the app was added.
- **The whole screen**: the pages ask for it (`viewport-fit=cover`) and keep their work inside the safe area — clear of
  the home indicator, and of the notch and rounded corners with the phone turned sideways.
- **The way in**: on an iPhone in Safari the account menu has "Add to Home Screen", three steps with Safari's own
  glyphs; where notifications would be offered, the card says that an iPhone sends them only to an app on the home
  screen, and shows how to add it.
- In the installed app the sign-in has no way back to the public site.

### 2.9 The shell wears the window, 1.4 (2026-12-24)
The site became Bhai's window (DECISIONS D-47) and the app's own few screens stayed what they were: a person walked from
one product into another. They are the same window now, drawn from the same pictures, letters and colours.
- **The launch picture**: the wall, INRP2P's logo, Bhai at his window under the lit sign, his hello on the slip. The
  pages that follow are the same window, nearer. One script draws it for Android and for every iPhone
  (`scripts/app-splash.ts`). Android 12+ still shows its own screen first, the mark on the orange.
- **The rate on the home screen** (`RateScene`): Bhai's shop with an LED board. The board says **what one USDT brings**,
  the number over the window on the home page, not the market's middle, which is nobody's price; under it what a USDT
  costs, the day's line, the time it was read. Tall, it adds what 1,000 USDT come to. It is one picture, drawn at the
  size the launcher gives: a launcher shows no typeface of an app's own, nor anything lit in dots. Whoever hears the
  screen is told the same in words. Down to two cells by two.
- **Bhai's call** and **the bank SMS check** (`CounterLayout`, `KeyButton`): his window with BHAI CALLING on its sign, or
  Bhai close to with the time left on his visor, as while a deal waits; what it is about is on the slip, and the keys are
  the site's raised keys. On a short screen the window gives way, never the words.
- **The bars** over and under the pages are the wall's orange, and the icon's long press shows what each leads to, under
  the sections' own names.

What the app and the site both have — the logo's shapes, the letters lit in dots, the window's pictures, the orange, the
long press — a test holds alike (`apps/web/test/android-look.unit.test.ts`): a change to the site's fails until the app
has it. No new permission, no new network use, and nothing of the SMS check's or the call's rules changes.

## 3. Not now
- **iPhone app.** Apple does not accept a wrapped site, so a real iOS app means a native build. Until then an iPhone
  installs the site from Safari (§2.8), which is also what gives it web push.
- **Biometrics in the shell** (a fingerprint before the app opens). Possible inside `apps/android` later; passkeys already
  work in Chrome.

## 4. Owner steps
See `apps/android/README.md`: a Google Play developer account, the upload key, the first upload, then the two certificate
fingerprints into `ANDROID_APP_CERTS` on Vercel and a redeploy. Push needs `WEB_PUSH_*` switched on, as before.
