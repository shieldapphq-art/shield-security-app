# Shield HQ waitlist demo videos

Product walkthroughs recorded from the live local web app (`localhost:3000`) for waitlist pages.

## Videos

| File | Audience | Length | Size | Story |
|------|----------|--------|------|-------|
| `guard-demo.mp4` | Guards / personnel | ~64s | ~1.6 MB | Find shifts → claim → check in → get paid |
| `venue-demo.mp4` | Venues | ~63s | ~1.5 MB | Book cover → bookings → live on-site → mission control |
| `agency-demo.mp4` | Agencies | ~69s | ~1.5 MB | Mission control → tracking → cover gaps → quotes |
| `business-demo.mp4` | Business waitlist (venue + agency) | ~82s | ~1.9 MB | Agency-led ops cut (+ invoices) |

Absolute paths (this machine):

- `/Users/aliparsi99/security app/docs/waitlist-demos/guard-demo.mp4`
- `/Users/aliparsi99/security app/docs/waitlist-demos/venue-demo.mp4`
- `/Users/aliparsi99/security app/docs/waitlist-demos/agency-demo.mp4`
- `/Users/aliparsi99/security app/docs/waitlist-demos/business-demo.mp4`

## How these were made

```bash
# Next.js must be running on :3000
node scripts/record-waitlist-demos.mjs
```

Uses Playwright Chromium screen recording (1280×720) with guest dashboard cookies (`shield_guest_role`), then ffmpeg (`libx264` / `yuv420p`) for MP4 export and soft fades. Title card + captions are burned in during recording.

## Upload to YouTube (unlisted)

1. Go to [YouTube Studio](https://studio.youtube.com) → **Create** → **Upload videos**.
2. Upload `guard-demo.mp4` and `business-demo.mp4` (the two waitlist embeds).
3. Visibility: **Unlisted** (not Public, not Private).
4. Title examples: `Shield HQ — Guard demo`, `Shield HQ — Business ops demo`.
5. Copy each video’s watch URL (`https://www.youtube.com/watch?v=...`).

Optional: also upload venue/agency cuts for sales decks.

## Wire into waitlist pages (agency-site / Vercel)

Set these env vars on the Vercel project that serves the waitlist:

```bash
NEXT_PUBLIC_WAITLIST_GUARD_VIDEO_URL=https://www.youtube.com/watch?v=YOUR_GUARD_ID
NEXT_PUBLIC_WAITLIST_BUSINESS_VIDEO_URL=https://www.youtube.com/watch?v=YOUR_BUSINESS_ID
```

They are read by:

- `src/app/waitlist/guard/page.tsx` → `WaitlistForm` (`kind="guard"`)
- `src/app/waitlist/business/page.tsx` → `WaitlistForm` (`kind="business"`)

YouTube links are embedded automatically; a direct `.mp4` URL also works.

Redeploy after setting env vars.

## Notes

- Guest dashboards only work when `NODE_ENV !== "production"` or `ALLOW_GUEST_DASHBOARDS=true`.
- Empty lists under RLS are expected in guest mode; captions carry the product story.
- Raw Playwright webms live under `.raw/` (safe to delete).
- Re-run the script anytime the UI changes before a launch.
