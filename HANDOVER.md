# Shield HQ — Handover Guide

Everything needed to take over Shield HQ (web app, mobile app, backend, and every
third-party account). **This file contains no passwords or API keys.** The actual
key values live in a separate file, `ShieldHQ-handover-secrets.md`, which is kept
outside this project and must be shared only via a password manager.

---

## 1. What the product is made of

| Part | Tech | Where it lives |
|---|---|---|
| Website + web dashboards | Next.js 15 (React, TypeScript, Tailwind) | `src/` |
| Mobile app (iOS + Android) | Expo / React Native | `mobile/` |
| Database, logins, file storage | Supabase (Postgres + Auth + Storage) | `supabase/migrations/` |
| Scheduled jobs (cron) | Vercel Cron — 9 jobs | `vercel.json` |

Useful existing docs: `MOBILE.md` (running/building mobile), `docs/ANDROID.md`,
`docs/ESIGN.md`, `docs/MAPBOX.md`, `.env.local.example` (every web setting explained),
`mobile/.env.example`.

## 2. Running it locally

```bash
# Web (from project root)
npm install
cp .env.local.example .env.local   # then paste values from the secrets file
npm run dev                         # http://localhost:3000

# Mobile (from mobile/)
cd mobile && npm install
cp .env.example .env                # then paste values from the secrets file
npx expo run:ios                    # needs Xcode + iOS simulator runtime
```

Checks before shipping: `npx vitest run` (unit tests), `npx tsc --noEmit` (web and
`mobile/`), `npx next build`.

---

## 3. Account inventory

**Fill in the blank columns together before handover.** "Signed up as" is the email
the account is registered under. Any account under a *personal* email or paid on a
*personal* card does **not** transfer with the company and must be moved (see §4).

Known facts from the config are pre-filled. ⚠️ = likely personal account, verify first.

### Core platform

| Service | Used for | Log in at | Known identifier | Signed up as | Personal / Company | Billing card |
|---|---|---|---|---|---|---|
| Supabase | Database, user logins, ID/photo storage | supabase.com/dashboard | Project `ovnadjhpvduldoaxnwbn` | | | |
| Vercel | Website hosting + cron jobs | vercel.com | Not linked on this Mac — confirm project exists | | | |
| Expo / EAS | Mobile builds + app store submission | expo.dev | ⚠️ Owner `amirceo`, project `2318a213-e992-470d-8422-8bb47959b9a0` | | | |
| GitHub | Code hosting | github.com | No remote yet — code only on the Mac | | | |
| Domain registrar | `shieldhq.co.uk` | (which registrar?) | | | | |
| Email host | support@, hello@, privacy@, legal@, billing@, careers@ shieldhq.co.uk | (Google Workspace / Zoho / other?) | `support@shieldhq.co.uk` is the admin account | | | |

### App stores

| Service | Used for | Log in at | Known identifier | Signed up as | Personal / Company | Billing card |
|---|---|---|---|---|---|---|
| Apple Developer + App Store Connect | iOS app | developer.apple.com | Bundle ID `app.shield.mobile` | | | |
| Google Play Console | Android app | play.google.com/console | Package `app.shield.mobile` | | | |
| Google Cloud | Google Sign-In (not set up yet) | console.cloud.google.com | — | | | |

### Payments and services

| Service | Used for | Log in at | Known identifier | Signed up as | Personal / Company | Billing card |
|---|---|---|---|---|---|---|
| Stripe | Card/direct-debit payments, guard payouts (Connect) | dashboard.stripe.com | **Test mode only** — no live keys yet | | | |
| Mapbox | Maps, GPS trails, address search | account.mapbox.com | ⚠️ Username `amirceo` (both tokens) | | | |
| Mux | Guard intro videos | dashboard.mux.com | | | | |
| Agora | Voice calls | console.agora.io | App ID in secrets file | | | |
| Resend | Transactional email | resend.com | | | | |
| Anthropic | Shield AI assistant (primary) | console.anthropic.com | Model `claude-haiku-4-5` | | | |
| OpenAI | Shield AI assistant (fallback) | platform.openai.com | | | | |
| SIA Checker | Live SIA licence verification | siachecker.co.uk | | | | |
| Sentry | Error monitoring | sentry.io (EU: de.sentry.io) | Org `shield-hq-ltd` ✅ company | | | |
| Ideal Postcodes | Mobile postcode lookup | ideal-postcodes.co.uk | Not configured — app uses free test key | | | |

Not in use yet (code is ready, no account): DocuSign, Dropbox Sign, Upstash Redis.

---

## 4. Moving each account to the new owner

Do this **per account**, in this order, so nothing goes offline:

1. **Add the new owner** as Owner/Admin on the account (most services support team members).
2. **New owner logs in** and confirms they can see everything.
3. **Move billing** to the company card.
4. **Remove the old owner.**

If a service doesn't support teams (or the account is personal and can't be re-homed):
the new owner creates a fresh company account → generates new keys → updates them in
Vercel env vars, `mobile/eas.json`/EAS secrets, and local `.env` files → old account is closed.

Service-specific notes:

- **Supabase** — Organisation → Members → invite as Owner. Or transfer the project into
  the new owner's organisation (Project Settings → General → Transfer project). Data is kept.
- **Vercel** — Team → Members, or Project Settings → Transfer.
- **Expo** — if `amirceo` is a personal account, create a company organisation on expo.dev
  and transfer the project to it (Project → Settings → Transfer), then update `"owner"`
  in `mobile/app.json`.
- **Mapbox** — tokens are tied to the account (`amirceo`). If personal: new owner creates a
  company Mapbox account, makes new public token + secret download token, replaces
  `NEXT_PUBLIC_MAPBOX_TOKEN`, `MAPBOX_ACCESS_TOKEN`, `EXPO_PUBLIC_MAPBOX_TOKEN`,
  `RNMAPBOX_MAPS_DOWNLOAD_TOKEN`.
- **Mux, Resend, Anthropic, OpenAI, Agora, SIA Checker** — invite as team member/owner
  if supported; otherwise new account + new keys (env var names are in the secrets file).
- **Stripe** — already the company's (test mode). Add new owner under Settings → Team as
  Administrator. Going live requires the company's verified details.
- **Apple / Google Play** — if registered as the company (organisation), add the new owner
  as Admin/Account Holder. If registered as an individual, app transfer is only possible
  after release — easiest is to re-register as an organisation before first submission.
- **Domain + email** — change the registrar account contact/ownership; make the new owner
  admin of the email host.

### 4a. New owner: replacing third-party accounts with your own

For these services, it's simpler to open fresh company accounts and swap in new keys
than to transfer the old ones. No code changes needed — only setting values.

**Where keys go:** Vercel → Project → Settings → Environment Variables (production),
your local `.env.local` / `mobile/.env`, and for mobile builds `mobile/eas.json` or EAS
secrets. After changing Vercel vars, redeploy. After changing any `EXPO_PUBLIC_*` value or
the Mapbox download token, make a **new mobile build** — those are baked into the app.

| Service | Create account, then… | Settings to replace | Extra step |
|---|---|---|---|
| Anthropic | API Keys → create key | `ANTHROPIC_API_KEY` | None |
| OpenAI | API keys → create key | `OPENAI_API_KEY` | None (fallback only, optional) |
| SIA Checker | Request API key | `SIA_CHECKER_API_KEY` | None |
| Mapbox | Tokens → default public token + a secret token with `DOWNLOADS:READ` | `NEXT_PUBLIC_MAPBOX_TOKEN`, `MAPBOX_ACCESS_TOKEN`, `EXPO_PUBLIC_MAPBOX_TOKEN`, `RNMAPBOX_MAPS_DOWNLOAD_TOKEN` | New mobile build |
| Resend | API Keys → create key | `RESEND_API_KEY`, `FROM_EMAIL` | Add & verify `shieldhq.co.uk` under Domains (DNS records at the registrar) or emails won't send |
| Mux | Settings → Access Tokens (Video read/write) | `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_WEBHOOK_SECRET` | Add webhook → `https://shieldhq.co.uk/api/webhooks/mux`, copy its signing secret. Videos uploaded to the old account won't play — guards re-upload (fine pre-launch) |
| Agora | Create project (App ID + certificate, "secured" mode) | `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `EXPO_PUBLIC_AGORA_APP_ID` (also in `mobile/eas.json`) | New mobile build |
| Sentry | Already company-owned (`shield-hq-ltd`) — just get invited | — | — |

**Order matters:** swap and confirm each one works *before* the old account is closed,
otherwise that feature goes down in between. Once everything is swapped, the old owner
deletes their accounts — no transfer needed.

---

## 5. Things to fix found during handover prep

1. **Unknown admin email** — local `ADMIN_EMAILS` includes `lopasa8422@desiys.com`, which is
   a disposable/temporary email domain. Anyone who controls that inbox gets admin access.
   Remove it from `.env.local` **and from Vercel** unless you know exactly who it is.
2. **`FROM_EMAIL` is a placeholder** (`noreply@yourdomain.com`) — set to
   `Shield HQ <noreply@shieldhq.co.uk>` and verify the domain in Resend.
3. **`NEXT_PUBLIC_APP_URL` is `localhost`** locally — production must be `https://shieldhq.co.uk`.
4. **Stripe is test mode** — live keys needed before real payments.
5. **Code has no off-site backup** — push to a company GitHub account.

## 6. Open to-dos before App Store / Play release

- In-app account deletion (Apple + Google requirement; currently "email support").
- Google Sign-In iOS client ID (placeholder in `mobile/app.json`; see `MOBILE.md`).
- EAS Update (over-the-air updates) — not installed yet.
- Google Play background-location declaration + video.
- ICO registration, DPIA for location tracking, guard/venue contracts, SIA legal review.

## 7. After handover — security clean-up

Once the new owner has confirmed access to everything:

- **Rotate every key and secret** listed in the secrets file (generate new → update Vercel/EAS
  → revoke old), plus reset `CRON_SECRET`, `ADMIN_API_SECRET`, `INTERNAL_API_SECRET`.
- Change passwords on any shared logins (especially `support@shieldhq.co.uk`).
- Remove the old owner from every service and cancel personal billing.
- Delete `ShieldHQ-handover-secrets.md` from every device once imported into the password manager.
