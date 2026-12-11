# Feature flags

Status: **built 2026-12-11** (two layers; booking only so far). Code: [lib/flags.ts](../lib/flags.ts) (registry), [lib/features.ts](../lib/features.ts) (server reads), [app/api/admin/feature-flags/route.ts](../app/api/admin/feature-flags/route.ts), [FeatureFlagsCard.tsx](../app/admin/_components/FeatureFlagsCard.tsx), [FeaturesProvider.tsx](../components/shared/FeaturesProvider.tsx).

## 1. Two layers, two people

| | Platform switch | Owner switch |
|---|---|---|
| **Who** | The developer | The business owner |
| **Where** | Cloudflare dashboard: Worker variables (`FEATURE_*`) | Admin → Settings → **Website Features** |
| **Stored** | The Worker's variables (per environment) | KV key `feature_flags` (per environment, since staging and production have separate KV) |
| **Decides** | Whether the feature **exists** on the site | Whether an existing feature is **in use right now** |
| **Reasons** | Not ready yet, unstable, being reworked, not included in the owner's plan (paid feature) | Season, holidays, fully booked, handling something by hand |
| **When off** | As if the feature was never built | Paused: visitors see a friendly message and WhatsApp |
| **Takes effect** | When the new Worker version deploys (seconds) | Within about a minute (KV is eventually consistent) |

A feature is in effect only when **both** are on. The owner's switch is shown **locked** ("Not available on your site; contact your developer") while the platform switch is off, and the API refuses to change it (`409`).

**Safe defaults:**
- A missing or unrecognised platform variable counts as **off**. A feature never appears by accident.
- An owner switch that was never saved, or can't be read from KV, counts as **on**, so a KV hiccup doesn't pause the business.

---

## 2. Flags

### Platform: `FEATURE_ONLINE_BOOKING` (`onlineBooking`)

Values: `on` / `off` (also `true`/`false`, `1`/`0`, any case). Default: **off**.

**When off, the whole booking feature is gone.** Nothing is deleted; turning it back on restores everything.
- **Public site:**
  - Book Now buttons hidden (Hero, CTA, Footer, navbar pill), "Book a Tour" removed from the menu, the Contact page's "Book Online" card hidden, `/book` left out of the sitemap. WhatsApp Contact Us stays.
  - `/book` and `/booking/<token>` return **404**.
- **APIs:** `POST /api/bookings`, `/api/bookings/manage`, `/api/admin/bookings*` and `/api/admin/booking-settings` return **404**.
- **Admin:** no Bookings tab (the admin opens on Gallery), no Booking settings card, and `?booking=` deep links are ignored.
- **Data:** D1 bookings and the `booking_settings` KV key are untouched.

### Owner: `onlineBooking` ("Accept online booking requests"), default on

**When off, booking is paused:**
- The Book Now buttons **stay** and lead to `/book`, which shows "Online booking is paused" with a WhatsApp button (owner's decision, 2026-12-10).
- `POST /api/bookings` returns **503**.
- Existing bookings, manage links and the admin Bookings tab keep working.

### Owner: `customerCancel` ("Customers can cancel online"), default on

**When off, customers can't cancel online:**
- Manage links still show the status and details, plus "Need to cancel? Please message us on WhatsApp".
- The cancel API returns **403**.
- The 24-hour cutoff is unchanged; it's a value, not a flag.

### Planned (added when each feature is built)

| Feature | Platform variable | Owner switch(es) | Notes |
|---|---|---|---|
| Booking emails (step 5) | `FEATURE_BOOKING_EMAILS` | possibly customer / owner emails separately (open question) | Needs a paid plan; a kill switch if sending fails |
| WhatsApp Business messages (Phase 2) | `FEATURE_WHATSAPP` | probably none (cost control stays with the developer) | Meta charges per message |
| Admin push notifications (E4) | `FEATURE_ADMIN_PUSH` | maybe "Notify me" | |

What is **not** a flag:
- **Security controls:** Turnstile, rate limits, login, `noindex`.
- **Things content already controls:** the announcement bar and `hidden` items.
- **Values:** the cancel cutoff and rate-limit numbers.

---

## 3. Developer: switching a platform feature

**Production:**
1. Cloudflare dashboard → **Workers & Pages** → **`kayak-adventure`** → **Settings** → **Variables and Secrets** → **Add**.
2. Type **Text**, name `FEATURE_ONLINE_BOOKING`, value `on` (or `off`).
3. **Deploy**.

**Staging:** do the same on **`kayak-adventure-staging`**.

**Local dev:** set it in `.dev.vars` (see `.dev.vars.example`), then restart `npm run dev`.

**Why it survives CI deploys:** `wrangler.jsonc` has `"keep_vars": true`, so `wrangler deploy` keeps variables added in the dashboard.
- **Never add `FEATURE_*` to `vars` in `wrangler.jsonc`.** A value there overrides the dashboard on every deploy.

**PR previews:**
- PR previews are uploaded with `wrangler versions upload`. They **keep dashboard variables** (verified on staging, 2026-12-11).
- A preview keeps the variables it was uploaded with. After changing a staging variable, re-run the PR preview workflow so the preview picks it up.
- The dashboard's "Update your Wrangler configuration with these changes" message can be ignored for `FEATURE_*`: `keep_vars` handles it.

**First production launch (decided 2026-12-11):**
1. Merge with booking **off**. The developer adds `FEATURE_ONLINE_BOOKING=false` to production up front; a missing value would also mean off.
2. Set the production `TURNSTILE_SECRET_KEY` ([booking-setup.md B3](booking-setup.md)).
3. Set `FEATURE_ONLINE_BOOKING=on`.
4. Make a test booking.

---

## 4. Adding a new feature flag

1. **Platform feature:** add an entry to `PLATFORM_FEATURES` in [lib/flags.ts](../lib/flags.ts) with `envVar`, `default: false` and `label`. Then:
   - add the variable to `CloudflareEnv` in [lib/types.ts](../lib/types.ts) as an optional string;
   - add it to `.dev.vars.example`.
2. **Owner switch** (if the owner should be able to pause it): add an entry to `OWNER_FLAGS` with the `feature` it belongs to, its `default`, `label`, `onText` and `offText`. The admin card picks it up automatically.
3. **Enforce on the server**, in the page or route that does the work: `getPlatformFeatures()` / `getFeatureState()` and `ownerFlagOn()` from [lib/features.ts](../lib/features.ts). Hiding a button is only cosmetic.
4. **Client components:** use `useFeatures()` (platform booleans only). Pass owner switches down from the server where a page needs them.
5. **Document** the off behaviour here and in the feature's own doc.
6. **Removing a flag:** once a feature is permanent for every site, remove the checks, deploy, then delete the variable or KV entry.

---

## 5. Decisions

| Date | Decision |
|---|---|
| 2026-12-10 | Book Now buttons stay when the owner pauses booking; `/book` shows a paused card. |
| 2026-12-11 | Two layers. The developer's platform switches are **Worker variables** (Cloudflare dashboard), chosen over a KV entry edited by hand and over Cloudflare Flagship (no pricing information found). The owner's switches are the admin Features card (KV). |
| 2026-12-11 | Platform off = **as if the feature doesn't exist** (entry points hidden, pages and APIs 404, admin tab hidden). Owner off = **paused**. |
| 2026-12-11 | The owner sees platform-off features **locked**, with "contact your developer". |
| 2026-12-11 | Booking launches in production **off**, and the developer switches it on after the Turnstile secret is set and tested. |
| Open | Split booking emails into customer and owner switches (decide with step 5). |

---

## 6. Change log

| Date | Change |
|---|---|
| 2026-12-10 | Proposal: one layer of owner switches in KV (not built). |
| 2026-12-11 | Redesigned with two layers (developer platform variables + owner switches) and **built** for booking: `FEATURE_ONLINE_BOOKING`, owner switches `onlineBooking` and `customerCancel`, `keep_vars` in `wrangler.jsonc`. |
| 2026-12-11 | Verified on staging: PR preview uploads keep dashboard variables; booking shows on the preview with `FEATURE_ONLINE_BOOKING=on` set only in the dashboard. |
