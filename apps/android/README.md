# INRP2P for Android

The app is `app.inrp2p.com` in a Trusted Web Activity: Chrome, full-screen, no address bar (ADR 0035). There is no app
code: every screen is the site, so a page change reaches the app with the site's own deploy. Build a new version only
when the shell changes: icon, colours, Android version.

- Package: `com.inrp2p.app` (Google Play keeps it forever)
- Icons: `app/src/main/res` (cut from `brand/inrp2p-mark.png`); Play listing icon: `store/icon-512.png`
- Every change here is built by `.github/workflows/android.yml`: debug APK + release bundle as artifacts.

## Build on this Mac

Java 21 (Temurin) and the Android command-line tools are in `~/Library/Java/JavaVirtualMachines` and
`~/Library/Android/sdk`. Google's SDK licence has to be accepted once by you:

```bash
JAVA_HOME=$(/usr/libexec/java_home -v 21) ~/Library/Android/sdk/cmdline-tools/latest/bin/sdkmanager --licenses
```

Then:

```bash
cd apps/android && JAVA_HOME=$(/usr/libexec/java_home -v 21) ANDROID_HOME=~/Library/Android/sdk ./gradlew assembleDebug bundleRelease
```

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
