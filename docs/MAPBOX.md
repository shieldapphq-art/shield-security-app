# Mapbox in Shield HQ

**Pre-launch focus:** venue booking uses Mapbox **geocoding** so staff can set a check-in pin via postcode/address search. **Live GPS maps** (agency tracking page) are secondary until you need them.

Mapbox is used in **two separate ways** in this repo. Both can share the **same public token** (`pk.*`).

---

## 1. Map loads (interactive map UI)

**Where:** `src/components/maps/StaffTrackingMap.tsx`  
**Used on:** Agency dashboard — `src/app/d/agency/tracking/page.tsx` (dynamic import).

**How it works:**

- **Library:** `react-map-gl` wraps **Mapbox GL JS** (`mapbox-gl`).
- **Token:** `NEXT_PUBLIC_MAPBOX_TOKEN` (injected at build time; must be public for the browser).
- **Style:** `mapbox://styles/mapbox/dark-v11` — vector tiles from Mapbox servers.
- **Behaviour:** Shows staff markers, optional venue **geofence circles** (GeoJSON polygons drawn client-side — the math is yours; Mapbox only draws them), popups, fit-bounds to markers.

If the token is **missing**, the component shows a placeholder (“Map requires configuration”) instead of crashing.

**Billing note:** Mapbox bills **map loads** (each time the map initializes in a session, subject to their pricing docs). Tuning `reuseMaps` / not remounting unnecessarily helps.

---

## 2. Geocoding (address → coordinates)

**Where:** `src/app/api/geocode/{suggest,retrieve,forward}/route.ts`, backed by `src/lib/geocode/`.  
**Used on:** venue signup, venue settings, `SiteLocationPicker`, and the new-booking flows for both venues and agencies.

### Why Search Box, not Geocoding v5

The original implementation used Geocoding v5 (`mapbox.places`), which has almost no POI coverage. Since people identify a site by its name — "Alexander Stadium", "O2 Academy" — that was the common case and it failed outright: searching `alexander stadium` returned streets in Bermuda, and the closest usable result was a road with the wrong postcode. The [Search Box API](https://docs.mapbox.com/api/search/search-box/) resolves the venue itself.

### The three endpoints

| Endpoint | Mapbox call | Returns coordinates | Use for |
| --- | --- | --- | --- |
| `/api/geocode/suggest` | `searchbox/v1/suggest` | No — `mapbox_id` only | Typing in a dropdown |
| `/api/geocode/retrieve` | `searchbox/v1/retrieve` | Yes | Resolving the row the user picked |
| `/api/geocode/forward` | `searchbox/v1/forward` | Yes | One-shot "geocode this text" |

`suggest` deliberately returns no geometry: that is how the API works, and it is also how it is billed — keystrokes are free within a session and the `retrieve` is the billable event. Pass the same `session` token to both. `AddressAutocomplete` handles this, so prefer it over calling the routes directly. Anything reading `results[0].center` must use `forward`.

### UK specifics

- **Postcodes resolve via [postcodes.io](https://postcodes.io)** (ONS data, free, no key). Mapbox places postcodes loosely, and a postcode is how most sites are identified over the phone.
- **A postcode inside a longer query is extracted and used as a proximity bias.** Mapbox ignores the postcode when matching a street name, so `Walsall Road, Birmingham, B42 2LR` used to resolve to B42 2LU — the right road, the wrong end. If no result honours the postcode that was typed, the exact ONS point leads instead.
- **`country=gb` is enforced server-side.** Mapbox counts British Overseas Territories as `gb`, which is where the Bermuda results came from.

### Ranking

Mapbox's POI set includes holiday lets named after nearby landmarks ("Apartment close to Alexander Stadium"), which outranked the venues themselves. Real venues carry a `poi_category` and the listings do not, so `rankResults` sorts on that, then on whether a city or postcode from the query matches. Uncategorised places are demoted, never dropped.

**Billing note:** Geocoding has its own **request** quotas, separate from map loads. postcodes.io is unmetered.

---

## 3. Configuration

1. Create a token at [mapbox.com](https://account.mapbox.com/) (default **public** token is fine for both uses above).
2. In `.env.local`:

   ```bash
   NEXT_PUBLIC_MAPBOX_TOKEN=pk.your_token_here
   ```

3. Restart `next dev` after changes.

See `.env.local.example` for the commented line.

---

## 4. What Mapbox does *not* do here

- **Live guard GPS** is not sent to Mapbox continuously. Positions come from **your** backend/DB; the map only **displays** lat/lng you pass in.
- **Check-in geofence validation** uses **Haversine** math in the API (`src/lib/geo/distance.ts`) against booking/venue coordinates — not Mapbox.
- **Mobile** may use `react-native-maps` or device GPS separately; this doc is **web** Mapbox usage.

---

## 5. Later: AI agent layer

The [tracking / AI agent sketch](./TRACKING_AI_AGENT.md) sits **above** location events and notifications. Mapbox remains **maps + geocoding**; AI would handle summaries and tooling, not replace geofencing math.
