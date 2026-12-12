# Verde phone apps (iPhone and Android)

A thin native shell (Capacitor) around the Verde web app at
https://verde-gardener-app.web.app, the same approach as Tadpool's apps. The
screens come from the website, so a website deploy updates the phone apps too,
with no store resubmission. Native pieces: push notifications (Firebase Cloud
Messaging, both platforms) and camera / photo access for visit photos.

The `android/` and `ios/` folders are generated, not committed.

## Android
GitHub Actions > "Build Android app (Verde)" builds it on every change here
(push is on: google-services.json is committed here).
Each run has an installable test APK. A signed Play Store bundle is built once
the upload key secrets are added (see the workflow file).

## iPhone (on a Mac with Xcode)
```
cd native-shell
npm ci
npm run add:ios        # generates ios/ and applies icon, permissions, push setup
npx cap open ios       # opens Xcode
```
In Xcode: pick the DayoLabs team under Signing & Capabilities, then
Product > Archive to upload to App Store Connect.

Push on iPhone also needs an APNs key uploaded once in the Firebase console
(Project settings > Cloud Messaging > Apple app configuration).
