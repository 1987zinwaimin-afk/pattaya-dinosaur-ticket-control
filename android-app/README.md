# Pattaya Dinosaur Kingdom — Android App

This Android package wraps the **existing production PWA** at:

- https://pattaya-dinosaur-ticket-control.vercel.app/
- PWA manifest: https://pattaya-dinosaur-ticket-control.vercel.app/manifest.json

It uses a Trusted Web Activity (TWA), so the Android app opens the same production web application in an app window. Owner/Staff authentication, current website features, and the existing production Supabase project remain the source of truth.

## Safety boundary

This Android project does **not** change the production website, Vercel configuration, Supabase project, schema, or data. The package ID is currently a proposed value and must be confirmed before creating the permanent Play Console listing:

`com.pattayadinosaurkingdom.ticketcontrol`

## Build

The GitHub Actions workflow **Build Android App** is manually triggered from the Actions tab. Choose:

- `debug`: builds an installable, debug-signed APK for device testing. Its debug certificate is not a Play Store upload key.
- `release`: builds a release-signed APK and AAB. This requires the signing secrets below.

The build uses Bubblewrap CLI 1.28.1, Java 17, and Android SDK 36.

## Release signing secrets

Create one upload keystore and keep a secure backup. Do not commit it to Git and do not send it in chat.

Example command (run locally in a secure terminal):

```bash
keytool -genkeypair -v -keystore pdk-upload-key.keystore -alias pdk-upload -keyalg RSA -keysize 2048 -validity 10000
```

Add these GitHub Actions repository secrets:

- `PDK_ANDROID_KEYSTORE_BASE64` — the keystore file encoded as one Base64 string
- `PDK_ANDROID_KEYSTORE_PASSWORD` — keystore password
- `PDK_ANDROID_KEY_PASSWORD` — key password

Base64 encode the file without line breaks:

- macOS/Linux: `base64 < pdk-upload-key.keystore | tr -d '\n'`
- Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("pdk-upload-key.keystore"))`

Keep the same keystore for future APK/AAB updates. If Google Play App Signing is enabled, the Play app-signing certificate fingerprint must also be added to Digital Asset Links.

## Digital Asset Links — intentionally pending

The production origin currently does not serve `/.well-known/assetlinks.json`. TWA domain verification therefore cannot complete yet. Until the correct SHA-256 signing fingerprint(s) are known, the app must not publish a guessed asset-links file or change production routing.

After the final package ID and signing arrangement are confirmed, add the verified certificate fingerprint(s) to:

`https://pattaya-dinosaur-ticket-control.vercel.app/.well-known/assetlinks.json`

That is a separate, explicitly reviewed production website change. Without a valid Digital Asset Links association, Android may fall back to a browser Custom Tab rather than a fully verified TWA.

## Google Play release checklist

1. Confirm the permanent package ID.
2. Create/verify the Google Play Developer account and create the app listing.
3. Decide Play App Signing and securely configure the upload key.
4. Build and test the signed APK on Owner and Staff devices.
5. Configure Digital Asset Links using the exact certificate fingerprints.
6. Upload the signed AAB to an internal testing track first.
7. Complete Play Console app content, privacy, data safety, screenshots, and review requirements.
8. Publish only after testing and approval.

Google Play requires Android App Bundles for new app publishing and currently requires new apps/updates to target the applicable recent Android API level. Verify the live Play Console policy when submitting.
