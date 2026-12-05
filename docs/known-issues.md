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

## Dependencies

- [ ] **Dependabot alerts.** On 2026-12-03 GitHub reported 52 vulnerabilities on the default branch (`prod`): 3 critical, 11 high, 30 moderate, 8 low. See the repo's Security → Dependabot tab. Triage which affect runtime code (vs dev/build tooling only), then upgrade or override.
  - [x] Batch 1, runtime: `next` + `eslint-config-next` 16.3.4 → 16.4.6, which fixes all `next` advisories (incl. RCE in `next/og` `ImageResponse`, used by `app/opengraph-image.tsx`) and brings `sharp` to 0.35.6.
  - [x] Batch 2, build/deploy: `@opennextjs/cloudflare` 1.20.2 → 1.20.19 (needs `next` ≥ 16.4.5 and `wrangler` ≥ 4.148), `wrangler` 4.136.2 → 4.170.0, and `worker-configuration.d.ts` regenerated.
  - [x] Batch 3, dev tooling: `typescript-eslint` 8.65 → 8.74, `shadcn` 4.13 → 4.24, then `npm audit fix` (no `--force`) for transitive packages (`source-map-js`, `cross-spawn`, `proxy-addr`, `brace-expansion`, `undici`, …). `npm audit --omit=dev` now reports 0.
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
