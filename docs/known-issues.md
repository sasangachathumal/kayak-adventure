# Known issues & backlog

Findings from a codebase review (2026-12-02). Tick items off or delete them as they're fixed.

## Data integrity

- [ ] **Lost writes on rapid edits.** All admin routes do read-whole-list → mutate → write-whole-list against KV, which is eventually consistent (reads can be up to ~60s stale). Back-to-back actions (multi-file upload queue, reorder right after upload) can overwrite each other. Options: serialise writes through a Durable Object, move list data to D1, or store one KV key per item plus an order index. **Decision (2026-12-02): deferred; choose storage together with the booking-integration design.** **Update (2026-12-03):** bookings will use D1 with guarded updates ([booking-feature.md](booking-feature.md)), and CMS content stays in KV, so this risk only affects CMS edits. Moving the CMS to D1 is a possible later phase.
- [x] **Deleting all FAQs restored the defaults.** (Done: a saved `[]` now stays empty; defaults are used only when nothing was ever saved or KV can't be read. When no FAQ is visible, the home page leaves the FAQ section out.)
- [x] **Testimonials showed built-in reviews when the saved list was empty.** (Done: same rule as FAQs. The featured gallery is deliberately different: it's never hidden and shows only its built-in photos when no owner photos are visible.)
- [x] **Delete order.** `DELETE` removed the R2 file before updating KV, so a failed KV write left an item pointing at a missing file. (Done: KV list is updated first, then the file is deleted best-effort via `lib/r2.ts`; a failed file delete only leaves an unused file in R2.)
- [x] **KV read errors could wipe data.** Reads swallowed errors and returned `[]`/defaults, and admin writes used them, so a transient KV failure during a save overwrote the whole stored list. (Done: admin routes use strict `*ForWrite()` reads that throw, so the save fails instead.)
- [ ] **Unused R2 files can accumulate** (failed best-effort deletes, or an upload whose KV save failed). Harmless; could add a cleanup script that removes R2 objects not referenced in KV.

## Security hardening

- [x] **No login rate limiting** on `POST /api/admin/login`. (Done: Workers Rate Limiting binding `LOGIN_RATE_LIMITER`, 5 attempts per IP per minute → `429`. If the limiter errors, the attempt is allowed and logged. Limits are per Cloudflare location and approximate.)
- [x] **Untrusted upload content types.** Gallery, featured-gallery and avatar uploads stored `file.type` as sent by the client, and `/api/media` served it from the site origin. (Done: allowlists in `lib/media-types.ts`, with gallery images WebP/JPEG/PNG/AVIF, videos MP4/WebM/MOV, avatars JPEG/PNG/WebP; other types get `400`. `/api/media` sends `nosniff` and serves any non-allowlisted stored type as a download.)
- [x] **Hidden media still public.** `/api/media/[...key]` serves any R2 key regardless of `hidden`. (Decided 2026-12-03: "hidden" means "not listed". Keys are unguessable UUIDs, so no per-request KV check. Documented in the admin guide, and the edit modals show a note when "Hidden" is selected.)
- [x] **Settings accepts arbitrary fields.** `PUT /api/admin/settings` spread the request body into stored settings. (Done: `lib/settings-input.ts` keeps only known fields, which must be strings of at most 500 characters. `announcement.linkUrl` must be a site path or an http/https/tel/mailto link (`lib/safe-url.ts`), otherwise the save gets a `400`. `AnnouncementBar` also skips unsafe stored links.)
- [x] **Client-supplied testimonial `id`** was used in the avatar R2 key. (Done: `POST` ignores any client id and generates one. `PUT` checks that the testimonial exists before uploading. Avatars go to `avatars/<random uuid>.<ext>`, and the old file is deleted best-effort after save, which also fixes replaced avatars sticking in the year-long media cache.)

## Audit 2026-12-10 (before the booking feature goes to production)

Read-only review: security, unused code, memory leaks and bugs, plus `npm audit`. Nothing high severity: every admin handler checks `isAuthed()` first, all D1 SQL is bound, the manage token is 256-bit and stored hashed, and `npm audit --omit=dev` reports 0.

**Fixed in the same branch**
- [x] Navbar: quickly closing and reopening the menu could leave the page unable to scroll (close timer never cancelled).
- [x] Admin upload card: every queue change revoked all preview URLs (previews went blank); "Clear all" didn't revoke them.
- [x] Watermark: the bitmap and canvas weren't released (large phone batches hit Safari's canvas memory limit); photos were stored at full camera resolution (now at most 2560 px on the long edge); old Safari's PNG fallback was labelled WebP.
- [x] Admin toast timer, carousel `reInit` listener, `/gallery` lightbox overriding the Preloader's scroll lock.
- [x] Booking email check accepted `?`, `&`, `=`, `%`, so `a@b.com?bcc=…` became a mailto injection in the admin.
- [x] No security headers: now `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` site-wide (`next.config.ts`).
- [x] Login and admin routes returned internal error text; the session cookie's `Secure` flag depended on the request URL.
- [x] No upload size limits, and each upload was held in memory twice (Worker limit 128 MB); unbounded gallery width/height; testimonial `platform` not checked against the allowlist; no length caps on testimonial/FAQ text.
- [x] Customer cancel only re-checked the status, so a reschedule between the read and the update could let a cancel through inside the 24 h cutoff (now guarded on `updated_at`).

**Fixed 2026-12-11 (branch `fix/audit-items`)**
- [x] `/gallery` videos played and looped offscreen and downloaded in full: now `preload="metadata"`, play only while on screen, paused behind the lightbox.
- [x] Gallery reorder: a failed move restored the order captured at click time, and a reorder during an upload left the new item out of `orderedIds`. Saves now run in click order with the latest list; a failure undoes only that move.
- [x] Admin Bookings "Load more" used OFFSET paging (duplicate or skipped rows): now keyset paging with an opaque cursor.
- [x] Turnstile: no siteverify timeout, `action`/`hostname` not checked, and the form's script loader never retried after a failed load.
- [x] Admin routes relied on `SameSite=Lax` only: state-changing requests now get an `Origin` / `Sec-Fetch-Site` check (`lib/same-origin.ts`, `403`).

**Still open (security hardening)**
- [ ] No Content-Security-Policy beyond `frame-ancestors` (needs testing with Turnstile, the Maps embed, inline styles and JSON-LD; start with report-only).
- [ ] HSTS: turn on in the Cloudflare dashboard (SSL/TLS → Edge Certificates); owner.
- [ ] Sessions are stateless (8 h): logout only clears the cookie, and changing `ADMIN_SECRET` doesn't end sessions (rotating `AUTH_SECRET` does). The login limiter fails open and is per IP and per location, so a strong `ADMIN_SECRET` matters (production and staging, which is public on workers.dev).
- [ ] `/api/media/*` is `immutable` for a year, so a deleted photo can still be served from caches; any R2 key is public if known (by design, see above).
- [ ] The manage page itself has no rate limit (the API does). It shares `BOOKING_RATE_LIMITER` (3/min) with the form, so quick retries can hit `429`.
- [ ] When step 5 sends emails, build the manage link from a fixed `SITE_URL`, not the request origin.

**Still open (bugs and performance)**
- [ ] `/gallery` has no thumbnails or video posters, so the grid loads full images (at most 2560 px) and a video tile is blank until it starts.
- [ ] Hydration: `new Date().getFullYear()` in the client `Footer`, and the calendar's "today" can differ between server (UTC) and Sri Lanka between 00:00 and 05:30.
- [ ] Booking settings can be wiped (found 2026-12-15): `getBookingSettings()` (`lib/content.ts`) returns `{}` when the KV read fails, so `/admin` shows an empty Booking settings card, and saving it (`PUT` replaces the whole object) overwrites the stored prices and templates. Same class as the fixed "KV read errors could wipe data" item.
- [ ] Minor (found 2026-12-15): with the owner's `customerCancel` switch off, `POST /api/bookings/manage` answers `403` "online cancelling is turned off" even for a booking that is already declined, cancelled or finished (should be `409`). The manage page hides Cancel in that case, so only direct API calls see it.
- [ ] Minor: `BookingForm` "Copied" timer not cleared; `GalleryPreview` image swap keeps running offscreen; switching gallery section mid-upload unmounts the queue (uploads continue, no progress shown).

**Cleanup backlog (no behaviour change)**
- [ ] Unused: `components/ui/pagination.tsx`; `buildTourJsonLd` (`lib/seo.ts`) and the commented `tourRoutes` stub in `app/sitemap.ts`; `addEvent` / `TERMINAL_STATUSES` (keep `addEvent` for step 5); images in `public/` (`gallery-image-3/5/6/7.png`, `kayak-logo.png`, `kayak-logo.svg`, `mobile-about-image.png`, `google-maps.svg`); `assets/`, `css/`, `js/`, `gallery-images/` (only `.DS_Store`).
- [ ] Dev dependencies that look unused: `@eslint/js`, `globals`, `typescript-eslint`, `eslint-plugin-react`, `jiti` (check before removing).
- [ ] Unused props: `BookPageHero` `eyebrow`/`title`/`text`, `Navbar` `announcement`, `Reveal` `as`/`threshold`/`once`/`staggerDelay` and several variants, `ConfirmDeleteModal` `title`/`itemPreview` (passed but ignored), `PlatformIcons` `showLabel`, `DateCalendar`/`SegmentedControl` `className`.
- [ ] Duplicates: WhatsApp/Facebook icons in `Footer`, `ContactDetails` and `NavbarIcons`; the Facebook URL (with tracking parameters) hard-coded in `Footer`, `Navbar`, `NavbarOverlay`, `ContactDetails` instead of `FACEBOOK_URL`; the Maps link and pin SVG in `Footer`/`ContactDetails` instead of `GOOGLE_MAPS_URL` / `public/google-maps.svg`; four near-identical page heroes; the gradient underline SVG (~14 copies); `PLATFORM_LIST` twice; the logo block in several headers.
- [ ] Many exports only used in their own file (e.g. `verifySession`, `generateRef`, `canApply`); drop the `export` when touching those files.

## Dependencies

- [ ] **Dependabot alerts.** On 2026-12-03 GitHub reported 52 vulnerabilities on the default branch (`prod`): 3 critical, 11 high, 30 moderate, 8 low. See the repo's Security → Dependabot tab. Triage which affect runtime code (vs dev/build tooling only), then upgrade or override.
  - [x] Batch 1, runtime: `next` + `eslint-config-next` 16.3.4 → 16.4.6, which fixes all `next` advisories (incl. RCE in `next/og` `ImageResponse`, used by `app/opengraph-image.tsx`) and brings `sharp` to 0.35.6.
  - [x] Batch 2, build/deploy: `@opennextjs/cloudflare` 1.20.2 → 1.20.19 (needs `next` ≥ 16.4.5 and `wrangler` ≥ 4.148), `wrangler` 4.136.2 → 4.170.0, and `worker-configuration.d.ts` regenerated.
  - [x] Batch 3, dev tooling: `typescript-eslint` 8.65 → 8.74, `shadcn` 4.13 → 4.24, then `npm audit fix` (no `--force`) for transitive packages (`source-map-js`, `cross-spawn`, `proxy-addr`, `brace-expansion`, `undici`, …). `npm audit --omit=dev` now reports 0.
  - [x] 2026-12-11: `npm audit fix` (no `--force`): `wrangler` 4.170 → 4.173.1, `@opennextjs/cloudflare` 1.20.19 → 1.20.20, `miniflare` → `ws` 8.23.1, which clears the 3 high findings. Lock file regenerated with npm 10 for CI.
  - [ ] Remaining (2026-12-11): 4 moderate, all the `terser` 5.46 chain via `@opennextjs/cloudflare` → `@opennextjs/aws` → `@node-minify/terser` (build step only). `npm audit fix --force` would downgrade OpenNext, so don't. Wait for an upstream release, or add an npm `overrides` entry for `terser` ≥ 5.51.3.
  - [ ] Remaining (2026-12-03): 7 findings (4 high, 3 moderate), dev/build tooling only, in two chains pinned by the latest releases: `ws` 8.21 via `wrangler` → `miniflare` (local dev server), and `terser` 5.46 via `@opennextjs/cloudflare` → `@opennextjs/aws` → `@node-minify/terser` (build step). `npm audit fix --force` "fixes" them by *downgrading* to wrangler 3 / OpenNext 0.2, so don't run it. Wait for upstream releases, or add npm `overrides` (`ws` ≥ 8.23, `terser` ≥ 5.51.3).

## Bugs

- [x] **Suffix range requests.** `bytes=-500` was parsed as offset 0 / length 501 instead of "last 500 bytes", and invalid ranges never returned 416. (Done: `lib/http-range.ts` `parseRange()`, used by `/api/media`.)
- [x] **Inconsistent contact fallbacks.** `DEFAULT_SETTINGS` had placeholders (+94771234567, `info@kayakadventuresrilanka.com`) while `getContactLinks` used other hard-coded values. (Done: `DEFAULT_SETTINGS` now holds the real details, +94 76 112 2261 / `hello@kayakadventure.lk`, and is the only fallback.)

## SEO / content placeholders

- [x] `lib/seo.ts`: `verification.google` was a placeholder. (Done: removed. To do by owner: verify the domain in Google Search Console, preferably via a DNS TXT record in Cloudflare.)
- [x] JSON-LD had placeholder `telephone`, `email` and `sameAs`. (Done: `buildLocalBusinessJsonLd(settings)` uses live site settings, the real Facebook page and `hasMap`; closing time corrected to 18:30.)
- [x] JSON-LD image and `openGraph`/`twitter` images pointed at non-existent `/og-image.png` / `/opengraph-image.png`. (Done: all use `/opengraph-image`.)
- [x] `app/sitemap.ts` listed `/tours`, which doesn't exist. (Done: removed.)
- [x] `app/robots.ts` didn't block private routes. (Done: disallows `/admin` and `/api/admin/`; `/api/media/` stays crawlable.)
- [ ] Add Instagram / TripAdvisor to JSON-LD `sameAs` once those profiles exist.

## Cleanup

- [x] `app/api/admin/gallery` and `featured-gallery` routes are near-identical; extract a shared handler factory parameterised by KV key + R2 prefix. (Done: `lib/gallery-handlers.ts`)
- [x] Unused `Geist` (sans) font loaded in `app/layout.tsx`. (Done: removed. `Geist_Mono` is kept; it backs Tailwind's `font-mono` via `globals.css`.)
- [x] `kayak-adventure-admin-implementation.md` used old binding names (`CMS_KV`, `GALLERY_BUCKET`). (Done: rewritten for the current code as `docs/admin-implementation.md`.)
