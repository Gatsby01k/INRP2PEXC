# INRP2P for Android

The app is `app.inrp2p.com` in a Trusted Web Activity: Chrome, full-screen, no address bar (ADR 0035). Every screen is
the site, so a page change reaches the app with the site's own deploy. The app's own code is small and native: the bank
SMS check (ADR 0036: `SmsCheckActivity`, `SmsConsentReceiver`, `SmsWatch`), the rate widget on the home screen
(`RateWidget`, drawn by `RateScene`), the incoming call from Bhai (ADR 0047: `DelegationService`, `BhaiCall`,
`IncomingCallActivity`, `CallReceiver`), and the launcher that says the app's version to the site. Their look is the
site's window (ADR 0035 §2.9): `CounterLayout` is Bhai's window with its slip, `KeyButton` a key, `Led` the letters lit in
dots. Build a new version only when the shell changes: icon, colours, these parts, Android version.

- Package: `com.inrp2p.app` (Google Play keeps it forever)
- Icons: `app/src/main/res` (cut from `brand/inrp2p-mark.png`); Play listing icon: `store/icon-512.png`
- Pictures (`res/drawable-nodpi`): `counter.webp` and `window_off.webp` are the site's own files
  (`apps/web/src/components/window/img/hero.webp`, `window-off.webp`), `shop.webp` is cut from the traders' street,
  `launch.webp` is drawn by `pnpm --filter @inrp2p/web app:splash`, `widget_preview.webp` is `RateScene` at 344 × 164 dp.
- Letters: `res/font/anek.ttf` is the site's Anek (`packages/ui/fonts/AnekLatin-Variable.woff2`) unpacked.
- `apps/web/test/android-look.unit.test.ts` fails when the site's logo, lit letters, window pictures or orange change and
  the app's do not.
- Every change here is built by `.github/workflows/android.yml`: debug APK + release bundle as artifacts. The same run puts
  the site's own file (`apps/web/public/download/inrp2p.apk`) on two Android phones, emulators of 9 and 15 (`phone.sh`):
  over the file the site hands out today, opened, its call and bank SMS screens at three sizes, the widget at six. It fails
  when the app does not install or crashes; the pictures (`inrp2p-android-…-pictures-…`) are for a person to look at. The
  older phone's Chrome is from 2018 and cannot be renewed there, so its picture of the site is not how one in use shows it.

## Build on this Mac

Java 21 (Temurin) and the Android command-line tools are in `~/Library/Java/JavaVirtualMachines` and
`~/Library/Android/sdk`. Google's SDK licence has to be accepted once by you:

```bash
JAVA_HOME=$(/usr/libexec/java_home -v 21) ~/Library/Android/sdk/cmdline-tools/latest/bin/sdkmanager --licenses
```

Then:

```bash
cd apps/android && JAVA_HOME=$(/usr/libexec/java_home -v 21) ANDROID_HOME=~/Library/Android/sdk ./gradlew assembleDebug bundleRelease lintDebug
```

`lintDebug` is in the line because the workflow runs it, and a lint error stops the build there.

The debug APK is `app/build/outputs/apk/debug/app-debug.apk` (install on a phone by USB or by sending the file). The
Play bundle is `app/build/outputs/bundle/release/app-release.aab`.

## First release in Google Play (owner)

1. **Developer account**: play.google.com/console, one-time $25.
2. **Upload key** (once; keep the file and passwords safe, outside the repository):
   ```bash
   keytool -genkeypair -v -keystore ~/inrp2p-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
   ```
   Then `apps/android/keystore.properties` (git-ignored):
   ```properties
   store_file=/Users/<you>/inrp2p-upload.jks
   store_password=…
   key_alias=upload
   key_password=…
   ```
3. Build `bundleRelease`, create the app in Play Console (name "INRP2P Exchange", category Finance), upload the `.aab`
   to Internal testing first, with Play App Signing on.
4. **Unlock full screen**: Play Console → Test and release → App integrity → App signing — copy both SHA-256
   fingerprints (app signing key and upload key) into Vercel as
   `ANDROID_APP_CERTS=<app signing SHA-256>,<upload SHA-256>`, redeploy, then check
   `https://app.inrp2p.com/.well-known/assetlinks.json` shows them. Until then the app opens with Chrome's bar on top.
5. When the app is public: `ANDROID_PLAY_LISTED=true` on Vercel, so Chrome offers the Play app instead of the site.

For CI-signed bundles add four repository secrets: `ANDROID_UPLOAD_KEYSTORE_BASE64` (`base64 -i ~/inrp2p-upload.jks`),
`ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`.

## A new version

Raise `versionCode` (and `versionName`) in `app/build.gradle.kts`, build `bundleRelease`, upload.

The landing hands out the signed APK itself (ADR 0035 §2.5): after `assembleRelease`, copy
`app/build/outputs/apk/release/app-release.apk` to `apps/web/public/download/inrp2p.apk` and ship it with the site.
Phones that installed it update from the same file, so it must always be signed with the same key.

Then raise `ANDROID_APP_VERSION` in `apps/web/src/components/app-runtime.ts` to the new `versionCode` (a unit test holds
the two equal): every app older than it shows "A new version of the app is here" with the file one tap away (ADR 0035
§2.7).

Look at the run's pictures before the new file goes on the site: full-screen after the launch picture, every word on the
screens, the rate on the widget at every size. By hand, on a phone or an emulator, when that part changed: the bank SMS
check comes back after `adb shell am kill com.inrp2p.app` while it waits (send the SMS with
`adb emu sms send 9876543210 "Rs 10.00 credited …"`).

A call from Bhai (ADR 0047) is the site's own notification with `bhai-call:` in its tag. To see one without a deal: sign
in to the app, allow notifications, then from Chrome's DevTools on the app's page run
`(await navigator.serviceWorker.ready).showNotification('A seller took your price', { body: '…', tag: 'bhai-call:test', data: { url: '/exchange' } })`.
With the screen off it must light up with Bhai's call screen; in use it is a banner with Answer and Decline; Answer
opens the Exchange, Later leaves the note in the shade; the note itself makes no sound.
