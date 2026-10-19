# Booking e-sign (DocuSign + Dropbox Sign)

Compliance-heavy agencies and venues can attach **their own premade PDFs** to a
booking and send them to placed guards for signature. Check-in is **never**
blocked — Shield only tracks status.

## Flow

1. Open a booking (web agency or venue detail).
2. **Compliance paperwork** → upload PDF (stored in private `booking-paperwork` bucket).
3. Pick a placed guard + provider (Dropbox Sign or DocuSign) → **Send**.
4. Guard signs in that provider’s email / app flow.
5. Webhook updates Shield: `sent` → `viewed` → `signed` (or declined/voided).

## Setup

1. Run migration `supabase/migrations/0106_booking_esign.sql` in Supabase SQL.
2. Add keys to `.env.local` (see `.env.local.example`).
3. Point provider webhooks at:
   - `https://YOUR-APP/api/webhooks/dropbox-sign`
   - `https://YOUR-APP/api/webhooks/docusign`

### Dropbox Sign

- Create an API key in the Dropbox Sign / HelloSign dashboard.
- `DROPBOX_SIGN_API_KEY=...`
- `DROPBOX_SIGN_TEST_MODE=true` while testing.
- Register the callback URL above.

### DocuSign

- Create an integration key + RSA keypair; grant JWT consent once.
- Set `DOCUSIGN_INTEGRATION_KEY`, `DOCUSIGN_USER_ID`, `DOCUSIGN_ACCOUNT_ID`,
  `DOCUSIGN_PRIVATE_KEY` (PEM, `\n` escaped OK).
- Demo: `DOCUSIGN_OAUTH_BASE=https://account-d.docusign.com`,
  `DOCUSIGN_BASE_PATH=https://demo.docusign.net/restapi`.
- Production: use `account.docusign.com` / `www.docusign.net`.
- Configure Connect to POST JSON to `/api/webhooks/docusign`.

## API

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/bookings/[id]/paperwork` | Docs, signature requests, placed guards, provider readiness |
| POST | `/api/bookings/[id]/paperwork` | Register uploaded file (`title`, `fileName`, `filePath`) |
| POST | `/api/bookings/[id]/paperwork/send` | Send (`documentId`, `personnelId`, `provider`) |

## UI

- Web: `BookingPaperwork` on `BookingDetail` (agency + venue dashboards).
- Mobile: use the web dashboard for v1; mobile attach can follow.

## Not in v1

- Check-in gating
- Native in-app signing
- “Bring your own” DocuSign org OAuth (platform keys only for now)
