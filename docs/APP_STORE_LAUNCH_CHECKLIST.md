# Shield HQ — App Store launch checklist

Use this before the first iOS submission. Code changes in this branch cover the in-app blockers; items marked **Manual** need human / Apple Developer account work.

## Done in repo (this branch)

- [x] Real **Delete Account** flow in Settings (Guideline 5.1.1(v)) via `POST /api/account/delete`
- [x] In-app **Privacy Policy** + **Terms of Service** links
- [x] Signup **legal acceptance** gate before Create Account
- [x] Auth session tokens stored in **Keychain/Keystore** (`expo-secure-store`), not plain AsyncStorage
- [x] Production builds **refuse cleartext / localhost** API URLs
- [x] Removed committed Agora App ID + placeholder production URL from `eas.json`
- [x] App icons / splash generated at **1024×1024** (was 1×1 placeholders)
- [x] iOS **Privacy Manifest** data types declared (`app.json` + `PrivacyInfo.xcprivacy`)
- [x] `ITSAppUsesNonExemptEncryption: false` already set for export compliance questionnaire

## Blockers before `eas build --platform ios --profile production`

### Secrets & config (**Manual**)

Set these as [EAS Secrets / Environment variables](https://docs.expo.dev/eas/environment-variables/) for the production environment:

| Variable | Notes |
|----------|--------|
| `EXPO_PUBLIC_API_URL` | **https://** production API (never localhost) |
| `EXPO_PUBLIC_WEB_URL` | Public site hosting `/privacy` and `/terms` |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Anon key only (never service role in the app) |
| `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` | `pk_live_…` for production |
| `EXPO_PUBLIC_AGORA_APP_ID` | From Agora console |
| `EXPO_PUBLIC_SENTRY_DSN` | Optional; leave unset to disable |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google Cloud iOS OAuth client |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Web client used with Supabase Google provider |
| `SENTRY_AUTH_TOKEN` / org / project | Only if uploading source maps |

Also replace in `mobile/app.json`:

- Google `iosUrlScheme`: `com.googleusercontent.apps.REPLACE_WITH_REVERSED_IOS_CLIENT_ID`
- Stripe Apple Pay merchant ID must exist in Apple Developer + Stripe Dashboard (`merchant.app.shield.mobile`)
- `eas.json` → `submit.production.ios.ascAppId` once the App Store Connect app exists

### Apple Developer / App Store Connect (**Manual**)

- [ ] Apple Developer Program membership active
- [ ] App record created with bundle ID `app.shield.mobile`
- [ ] App Privacy questionnaire filled to match real collection (location, contact info, photos, audio, identifiers, purchase history)
- [ ] Privacy Policy URL: `https://<your-domain>/privacy` (must be publicly reachable over HTTPS)
- [ ] Support URL + marketing URL set
- [ ] Age rating questionnaire completed (security marketplace + location + user content)
- [ ] Sign in with Apple capability enabled on the App ID
- [ ] Push Notifications capability + APNs key uploaded to EAS / Expo
- [ ] Background Modes justified in review notes: **location** (shift check-in / ETA), **audio/voip** (Agora calls)
- [ ] Demo account for App Review (venue + personnel) with sample shifts
- [ ] Review notes explaining always-location: only during scheduled shift windows; not for advertising
- [ ] Screenshots for 6.7" and 6.1" iPhones (and iPad if `supportsTablet` stays true)
- [ ] App Store listing copy, keywords, category (Business / Lifestyle — pick one primary)

### Product / compliance review notes Apple will scrutinize

- [ ] **Background location**: purpose strings already explain shift verification; be ready to demo check-in
- [ ] **Account deletion** path: Settings → Danger Zone → Delete Account (two confirms)
- [ ] **Payments**: Stripe; if digital goods vs physical services, confirm reader classification (security staffing is typically a real-world service)
- [ ] **User-generated content**: chat / incidents — moderation + report/block story for Guideline 1.2 if UGC is visible broadly
- [ ] **SIA / identity docs**: explain KYC is for workforce compliance, stored securely, not sold
- [ ] Deploy web `/privacy` and `/terms` on the same domain you put in App Store Connect

## Security posture (client)

| Area | Status | Notes |
|------|--------|--------|
| TLS to API | Hardened | Release builds require `https://` API URL; ATS does not allow arbitrary loads |
| Auth token storage | Hardened | SecureStore / Keychain |
| Anon vs service keys | OK if followed | Never ship `SUPABASE_SERVICE_ROLE_KEY` in the mobile app |
| MITM / interception | Baseline | HTTPS + ATS; certificate pinning not implemented (optional follow-up for high threat) |
| Secrets in git | Improved | Removed Agora ID from `eas.json`; rotate that ID if it was ever production-real |
| Crash reporting PII | Scrubbed | `mobile/lib/monitoring.ts` redacts tokens, coords, licence fields |
| Session logout on delete | Done | Client signs out after successful delete API |

### Recommended follow-ups (not blocking first TestFlight)

1. Certificate pinning for Supabase + API hosts (reduces MITM on compromised networks)
2. Jailbreak / debugger detection (limited value; don’t rely on it alone)
3. Rotate any keys that were ever committed (Agora App ID in old `eas.json`)
4. Sign in with Apple token revocation on account delete (required if SIWA is offered)
5. Replace tablet support with phone-only if you lack iPad screenshots/UI

## Build & submit commands

```bash
cd mobile
npm install
eas login
# Configure secrets in Expo dashboard first
eas build --platform ios --profile production
eas submit --platform ios --profile production
```

TestFlight first; only submit for App Review after privacy URLs, demo login, and location demo are ready.

## Cybersecurity smoke checks before review

- [ ] Proxy a TestFlight build through Charles/Proxyman: confirm no cleartext http (except intentional OS map links)
- [ ] Confirm response bodies never include service-role keys or Stripe secret keys
- [ ] Confirm delete-account removes ability to sign in with same credentials
- [ ] Confirm location permission prompts match Info.plist strings
- [ ] Confirm Sentry (if enabled) shows redacted user context only (`id`, not email)
