# Known issues & backlog

Findings from a codebase review (2026-12-02). Tick items off or delete them as they're fixed.

## Data integrity

- [ ] **Lost writes on rapid edits.** All admin routes do read-whole-list → mutate → write-whole-list against KV, which is eventually consistent (reads can be up to ~60s stale). Back-to-back actions (multi-file upload queue, reorder right after upload) can overwrite each other. Options: serialise writes through a Durable Object, move list data to D1, or store one KV key per item plus an order index.
- [ ] **Deleting all FAQs restores defaults.** `getFAQs()` in `lib/content.ts` treats an empty array the same as "never saved". Distinguish `null` (unset → defaults) from `[]` (intentionally empty).
- [ ] **Orphaned R2 objects.** `DELETE` removes the R2 object before updating KV; if the KV write fails the item still points at a missing file. If the R2 delete fails, nothing is cleaned up. Consider deleting from KV first, then R2 best-effort.

## Security hardening

- [ ] **No login rate limiting** on `POST /api/admin/login`. Add Cloudflare rate limiting (WAF rule or Workers Rate Limiting binding) or a KV-backed attempt counter.
- [ ] **Untrusted upload content types.** Gallery, featured-gallery and avatar uploads store `file.type` as sent by the client and `/api/media` serves it from the site origin. Allowlist image/video MIME types and reject everything else.
- [ ] **Hidden media still public.** `/api/media/[...key]` serves any R2 key regardless of `hidden`. Acceptable if "hidden" just means "not listed"; otherwise check the key against visible items.
- [ ] **Settings accepts arbitrary fields.** `PUT /api/admin/settings` spreads the request body into stored settings. Whitelist fields and validate `announcement.linkUrl` (http/https or relative path only).
- [ ] **Client-supplied testimonial `id`** is used in the avatar R2 key. Validate it's a UUID.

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
