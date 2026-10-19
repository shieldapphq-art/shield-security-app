# Welcome to Shield HQ 👋

This is your A-to-Z guide to taking over Shield HQ as CTO — from your first day with
the code, through owning every account, to getting the app live in the App Store and
Google Play.

Work through it in order. Each step has a ☐ so you can tick things off.

> **Two companion documents:**
> - `HANDOVER.md` — the detailed reference: every service, every setting, how to move each one.
> - `ShieldHQ-handover-secrets.md` — the current API keys and logins. You'll receive this
>   through a password manager, never by email. It is not in the code.

---

## What Shield HQ is

A UK marketplace connecting **venues** (bars, clubs, events) with **SIA-licensed security
professionals** and **security agencies**. Venues post shifts, verified guards claim them,
check-in is proven by GPS or selfie, and payments run through Stripe.

**What you're getting:**

| Part | Built with | Folder |
|---|---|---|
| Marketing website + web dashboards (venue, guard, agency, admin) | Next.js 15, React, TypeScript, Tailwind | `src/` |
| Mobile app for iOS and Android | Expo 54 / React Native | `mobile/` |
| Database, logins, file storage | Supabase (Postgres) — 130 migrations | `supabase/` |
| Background jobs (no-shows, auto-checkout, invoices, payouts) | Vercel Cron — 9 jobs | `vercel.json` |

**Where it stands:** feature-complete and release-ready in code. Not yet live: Stripe is in
test mode, and the mobile app hasn't been submitted to the stores. The remaining work is
accounts, legal, and store submission — all covered below.

---

## Step A — Set yourself up (day 1)

☐ **Password manager.** 1Password or Bitwarden (Business/Teams plan). Every login and key for
Shield HQ lives here from now on. Ask Amir to share the handover vault/secrets with you.

☐ **Your company email.** Get a `@shieldhq.co.uk` mailbox. Use it to sign up for everything
below — **never a personal email**, so accounts always stay with the company.

☐ **Two-factor authentication** on every account you create or take over (authenticator app,
not SMS).

☐ **Install on your Mac:**
- Node.js 20+ (`brew install node`) and Git
- Cursor or VS Code
- Xcode from the Mac App Store, then open it once and install the **iOS** platform (for the iPhone simulator)
- CocoaPods (`brew install cocoapods`)
- Optional, for Android: Android Studio + JDK 17 (`brew install openjdk@17` — newer Java versions break the Android build)
- EAS CLI for mobile builds: `npm i -g eas-cli`

---

## Step B — Get the code running (day 1–2)

☐ **Get the code.** Amir will transfer the GitHub repository to you (or send a zip). If it
arrives as a zip, create a private repo under a **company** GitHub organisation and push it
there straight away — it's your only backup.

☐ **Run the website:**
```bash
npm install
cp .env.local.example .env.local   # paste values from the secrets file
npm run dev                         # → http://localhost:3000
```

☐ **Run the mobile app in the iPhone simulator:**
```bash
cd mobile
npm install
cp .env.example .env                # paste values from the secrets file
npx expo run:ios                    # first build takes 10–20 minutes
```
If the build complains that Xcode isn't selected:
`sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`

☐ **Run the checks** — all of these should pass:
```bash
npm run test:run                     # 187 unit tests
npx tsc --noEmit                     # web types
cd mobile && npx tsc --noEmit        # mobile types
npm run build                        # production build
```

☐ **Have a look around.** Sign up as a venue and as a guard on `localhost`, post a shift,
claim it. You'll understand the product in an hour.

---

## Step C — Take over the core accounts (week 1)

These hold the database, hosting, and store listings, so they must be **transferred to you,
not recreated**. For each one: Amir invites you as Owner → you log in and check → billing moves
to the company card → Amir removes himself. Details per service are in `HANDOVER.md` §4.

☐ **GitHub** — repository transferred to the company organisation.
☐ **Supabase** — invited as Owner of the organisation holding project `ovnadjhpvduldoaxnwbn`.
This is the most important account: all users, bookings, ID documents and photos live here.
☐ **Vercel** — invited to the team / project transferred. Confirm the domain is attached
and the 9 cron jobs appear under Settings → Cron Jobs.
☐ **Expo / EAS** — create a company organisation on expo.dev; Amir transfers the project
from `amirceo` to it. Then change `"owner"` in `mobile/app.json` to the new org name.
☐ **Domain `shieldhq.co.uk`** — made owner/admin at the registrar.
☐ **Email host** — made admin, so you control support@, hello@, privacy@ etc.
☐ **Stripe** — invited as Administrator (Settings → Team).
☐ **Sentry** — invited to the `shield-hq-ltd` organisation.
☐ **Apple Developer** — if registered under the company, you're made Admin/Account Holder.
If it's an individual account, register a new **Organisation** account (needs a D-U-N-S
number, free, takes ~1–2 weeks — start early).
☐ **Google Play Console** — same as Apple: Organisation account, which avoids Google's
mandatory 14-day/12-tester closed test for new personal accounts.

---

## Step D — Create your own service accounts (week 1)

These are simple API services. Rather than transferring them, **sign up fresh with your
company email and swap in new keys** — no code changes. Full table with exact setting names:
`HANDOVER.md` §4a.

☐ **Anthropic** (AI assistant) — new API key → `ANTHROPIC_API_KEY`
☐ **OpenAI** (AI fallback, optional) — new API key → `OPENAI_API_KEY`
☐ **SIA Checker** (licence verification) — request API key → `SIA_CHECKER_API_KEY`
☐ **Mapbox** (maps, GPS trails, address search) — public token + secret download token → 4 settings
☐ **Resend** (emails) — API key, **and verify `shieldhq.co.uk`** by adding its DNS records at the registrar
☐ **Mux** (guard intro videos) — access token + webhook to `https://shieldhq.co.uk/api/webhooks/mux`
☐ **Agora** (voice calls) — new project with App ID + certificate

**Where new keys go:**
1. Vercel → Project → Settings → Environment Variables → then redeploy
2. Your local `.env.local` and `mobile/.env`
3. `mobile/eas.json` (or EAS secrets) for anything starting `EXPO_PUBLIC_` — then make a new mobile build

Tell Amir after each one works, so he can close his old account.

---

## Step E — Make production solid (week 2)

☐ **Production settings in Vercel** (Production environment):
- `NEXT_PUBLIC_APP_URL=https://shieldhq.co.uk`
- `FROM_EMAIL=Shield HQ <noreply@shieldhq.co.uk>`
- `ADMIN_EMAILS` — only real company addresses. **Remove `lopasa8422@desiys.com`** (a throwaway
  email domain that currently has admin rights) unless you've confirmed who owns it.
- Generate fresh long random values for `CRON_SECRET`, `ADMIN_API_SECRET`, `INTERNAL_API_SECRET`
  (`openssl rand -hex 32`). Cron jobs and internal notifications refuse to run without them.

☐ **Webhooks** — each must point at the live site and have its secret set:
| Service | Endpoint | Secret setting |
|---|---|---|
| Stripe | `https://shieldhq.co.uk/api/webhooks/stripe` | `STRIPE_WEBHOOK_SECRET` |
| Mux | `https://shieldhq.co.uk/api/webhooks/mux` | `MUX_WEBHOOK_SECRET` |

☐ **Go live on Stripe** — complete the company verification in Stripe, switch to live keys
(`sk_live_…`, `pk_live_…`) in Vercel and `mobile/eas.json`, and create the live webhook.
Enable Stripe Connect (guards are paid through it).

☐ **Smoke test the live site:** sign up as venue and guard, post and claim a shift, check in,
check an email arrives, make a test payment. Watch Sentry for errors.

---

## Step F — Release the mobile app (weeks 2–4)

**Code tasks still to do** (needed for store approval):

☐ **In-app account deletion.** Both Apple and Google require users to be able to delete their
account inside the app. Currently it says "email support" — Apple rejects this. Also add a
simple web page for deletion requests (Google wants a URL).
☐ **Google Sign-In for iOS.** Create OAuth clients in Google Cloud, replace the placeholder
`REPLACE_WITH_REVERSED_IOS_CLIENT_ID` in `mobile/app.json`, fill the Google client ID
settings. Steps in `MOBILE.md` and `docs/OAUTH_SETUP.md`. (Optional — Apple and email sign-in work without it.)
☐ **Over-the-air updates (EAS Update).** Install `expo-updates` and configure it before the first
store release. This lets you push most fixes straight to users' phones without store review.

**Building and submitting:**
```bash
cd mobile
eas build --platform ios --profile production
eas submit --platform ios --profile production
eas build --platform android --profile production
eas submit --platform android --profile production
```

☐ **Apple App Store Connect:**
- App privacy labels (location, photos, ID documents, contact info)
- Reviewer notes explaining background location (live shift tracking) — a short screen recording helps
- A working demo guard account and demo venue account for the reviewer
- Screenshots, description, support URL (`https://shieldhq.co.uk/help`), privacy URL (`/privacy`)

☐ **Google Play Console:**
- Data safety form
- **Background location declaration + demo video** — the most common rejection for apps like this, allow time
- Account deletion URL
- Store listing, screenshots, content rating

**Version numbers:** bump `version`, `ios.buildNumber` and `android.versionCode` in
`mobile/app.json` for every store upload. Currently `1.0.0`, build 1.

---

## Step G — Legal and company admin (start in week 1, runs alongside)

Get a solicitor who knows UK security / staffing. Brief: `docs/SOLICITOR_TOS_BRIEF.md`.

☐ **Companies House** — share transfer filed, directors and persons-with-significant-control updated.
☐ **Bank** — mandate updated to you.
☐ **ICO registration** — legally required (data protection fee, ~£40–60/year, ico.org.uk).
Update the contact details in `/privacy` to name you.
☐ **DPIA** (Data Protection Impact Assessment) — required because the app tracks workers' locations.
☐ **SIA position** — confirm with the solicitor that the marketplace model (venue contracts the guard,
Shield HQ introduces) is structured correctly under the Private Security Industry Act 2001.
This is the biggest legal risk; it shapes the contracts.
☐ **Guard and venue agreements** — fees (10% guard fee, free for venues), £15/hr minimum,
cancellations, no-shows, payment timing, self-employed status.
☐ **Insurance** — public liability, professional indemnity, cyber.

---

## Step H — Close out the handover (after everything works)

☐ Every key in the secrets file has been **replaced or rotated** by you.
☐ Passwords changed on any shared login (especially `support@shieldhq.co.uk` and the admin account).
☐ Amir removed from every service; all billing on the company card.
☐ `ShieldHQ-handover-secrets.md` deleted from every device (it's now in your password manager).

---

## Day to day — how shipping works

| Change | How it reaches users | Time |
|---|---|---|
| Website / web dashboards | Push to GitHub → Vercel deploys automatically | Minutes |
| Mobile screens, logic, fixes (JavaScript) | `eas update` (once EAS Update is set up) — users get it next app open | Minutes |
| Mobile native changes (new permissions, SDKs, `app.json` plugins) | New `eas build` + store review | Apple 1–2 days, Google hours–days |
| Database changes | New SQL file in `supabase/migrations/`, run in Supabase SQL editor | Minutes |

**Before shipping anything:** run the tests, both type checks, and a build (Step B).

---

## Where to find things

| Need | Look at |
|---|---|
| Every account and setting | `HANDOVER.md` |
| Every web setting explained | `.env.local.example` |
| Mobile running/building/release checklist | `MOBILE.md`, `docs/ANDROID.md` |
| Database setup | `supabase/README.md`, `supabase/migrations/` |
| Maps / e-signing / Google & Apple login | `docs/MAPBOX.md`, `docs/ESIGN.md`, `docs/OAUTH_SETUP.md` |
| Business: pitch deck, investor one-pager, competitor lessons | `docs/INVESTOR_*`, `docs/ORKA_POSTMORTEM_AND_SHIELD_PLAYBOOK.md` |
| Venue sales leads (Birmingham) | `docs/birmingham-venue-prospects.csv` |

---

## Quick checklist

- [ ] A — Password manager, company email, 2FA, Mac tools installed
- [ ] B — Code running locally, all checks pass
- [ ] C — Core accounts transferred (GitHub, Supabase, Vercel, Expo, domain, email, Stripe, Sentry, Apple, Google Play)
- [ ] D — Own accounts created, new keys swapped in (Anthropic, OpenAI, SIA Checker, Mapbox, Resend, Mux, Agora)
- [ ] E — Production settings, webhooks, Stripe live, live smoke test
- [ ] F — Account deletion + EAS Update built, apps submitted to both stores
- [ ] G — Companies House, bank, ICO, DPIA, solicitor, contracts, insurance
- [ ] H — All keys rotated, old owner removed, secrets file deleted

Welcome aboard — it's all yours. 🛡️
