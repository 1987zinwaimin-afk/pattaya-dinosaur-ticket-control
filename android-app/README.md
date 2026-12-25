# Pattaya Dinosaur Kingdom — Native Android App

This is a native Android application shell built with Kotlin. It embeds the existing production website using Android System WebView. It does **not** launch the Chrome browser as the app container.

## Production connection

- Website: https://pattaya-dinosaur-ticket-control.vercel.app/
- Existing Owner and Staff sign-in, ticket workflows, reports and Supabase-backed data remain on the current production service.
- This Android app has its own WebView storage and login session, separate from Chrome's browser profile. Users may need to sign in once inside the app.

## Production safety

The Android project does not modify the production website, Vercel project, Supabase project, schema, accounts, or data. No production deployment or database migration is part of this Android build.

Proposed permanent application ID: `com.pattayadinosaurkingdom.ticketcontrol`. Confirm this before creating the permanent Play Console listing; changing it later creates a different Android app.

## Included native features

- Dedicated Android launcher icon and app name
- Dark launch/window theme matching the existing product
- Embedded production WebView with JavaScript and DOM storage
- Back navigation within the website
- Android document picker for website file uploads
- Native download manager for report/file downloads
- External telephone, email, map and external web links hand off to suitable Android apps
- Network/offline error screen with retry
- HTTPS-only loading, same-origin navigation inside the app, and Android WebView Safe Browsing

This is a native Android container around the existing web application, not a rewrite of every ticket screen into Kotlin. The app uses Android System WebView to render the existing web UI. Background push notifications are not added by this first version; existing in-page alerts work while the app is open. True background push requires a separate Firebase/FCM integration.

## Build locally

Requirements: Android Studio, JDK 17, Android SDK 36.

From this folder:

```bash
gradle :app:assembleDebug
```

Debug APK output:

`app/build/outputs/apk/debug/app-debug.apk`

## GitHub Actions build

The **Build Android App** workflow can create:

- `debug`: a debug APK for installing and testing on Android devices.
- `release`: a release-signed APK and Play Store AAB.

For release signing, create a persistent upload keystore in a secure environment and add these repository Actions secrets:

- `PDK_ANDROID_KEYSTORE_BASE64`
- `PDK_ANDROID_KEYSTORE_PASSWORD`
- `PDK_ANDROID_KEY_ALIAS` (use `pdk-upload` if you create the key with that alias)
- `PDK_ANDROID_KEY_PASSWORD`

Never commit the keystore or share its passwords in chat. Back up the keystore securely; future APK updates must use the same signing identity. Google Play App Signing can be enabled when creating the Play Console app.

## Release steps

1. Confirm the permanent application ID.
2. Configure the upload signing key and GitHub Actions secrets.
3. Build the debug APK and test Owner and Staff login, ticket save, Customer Visits, file/photo upload, report download and back navigation on real devices.
4. Build the signed release APK and AAB.
5. Upload the AAB to a Play Console internal testing track.
6. Complete store listing, privacy policy, data safety, app access instructions, screenshots and review.
7. Publish only after device testing and Play Console approval.

Google Play account ownership, app signing and review must be completed in Play Console by the account holder.
