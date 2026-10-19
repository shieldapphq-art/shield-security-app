# Android — first build runbook

Shield mobile is Expo/React Native. iOS and Android share one codebase.
There is **no local Android SDK** on the Mac used for iOS sim work yet, so the
fastest path is **EAS cloud builds** (no Android Studio required).

## 0. Prerequisites

```bash
cd mobile
npm install
npx eas-cli@latest login
```

Confirm Expo project (already set in `app.json` → `extra.eas.projectId`):

```bash
npx eas-cli@latest whoami
npx eas-cli@latest project:info
```

## 1. Secrets for cloud builds

EAS does **not** upload `mobile/.env`. Set these as EAS secrets (or put
non-secret `EXPO_PUBLIC_*` values into the profile `env` in `eas.json`):

```bash
cd mobile
npx eas-cli@latest secret:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://….supabase.co" --scope project
npx eas-cli@latest secret:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "…" --scope project
npx eas-cli@latest secret:create --name EXPO_PUBLIC_MAPBOX_TOKEN --value "pk.…" --scope project
npx eas-cli@latest secret:create --name RNMAPBOX_MAPS_DOWNLOAD_TOKEN --value "sk.…" --scope project
npx eas-cli@latest secret:create --name EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY --value "pk_…" --scope project
npx eas-cli@latest secret:create --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value "….apps.googleusercontent.com" --scope project
```

Optional later: `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (iOS only).

For **production** source-map uploads, also set `SENTRY_AUTH_TOKEN`. Preview/dev builds skip upload via `SENTRY_DISABLE_AUTO_UPLOAD=true` in `eas.json`.

## 2. First installable Android APK (recommended)

Internal APK you can sideload on a phone — no Play Store needed:

```bash
cd mobile
npx eas-cli@latest build --platform android --profile preview
```

When the build finishes, open the Expo dashboard link → download the APK →
install on a physical Android device (enable “Install unknown apps”).

## 3. Dev client (hot reload against Metro)

```bash
npx eas-cli@latest build --platform android --profile development
```

Install that APK, then on your Mac:

```bash
npx expo start --dev-client
```

Phone and laptop must share a network (or use a tunnel).

## 4. Google Sign-In on Android

1. Google Cloud Console → OAuth client type **Web** (already used by Supabase).
2. Create an OAuth client type **Android**:
   - Package: `app.shield.mobile`
   - SHA-1: from EAS credentials after the first build:
     ```bash
     npx eas-cli@latest credentials -p android
     ```
3. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (Web client) in EAS secrets / `.env`.
4. Rebuild after changing Google config.

Email/password login works without Google while you finish OAuth.

## 5. What will *not* work on Android (by design)

| Feature | Android behaviour |
|---------|-------------------|
| Live Activities / Dynamic Island | No-op (already gated) |
| Sign in with Apple | Hidden / unavailable |
| iOS home-screen shortcuts | N/A |

## 6. Local Android Studio (optional, later)

Only needed for emulators / offline native debugging:

1. Install Android Studio + JDK 17.
2. SDK Platform 35 + Platform-Tools + an emulator image.
3. Then:

```bash
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH=$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator
cd mobile
npx expo prebuild --platform android
npx expo run:android
```

## 7. Smoke-test checklist (after first APK)

- [ ] Cold launch → welcome / login
- [ ] Email signup as guard, venue, agency
- [ ] Pending review gate + Documents (role-correct categories)
- [ ] Push permission prompt
- [ ] Location when-in-use (and Always for guards)
- [ ] Map renders (Mapbox token present)
- [ ] Claim / book / agency post (if approved test accounts)
- [ ] Voice call (Agora) on a second device if possible

## Package IDs

- Android applicationId: `app.shield.mobile`
- iOS bundle: `app.shield.mobile`
