# Admin Panel (CMS): Implementation Guide

How the owner-facing admin at `/admin` is built, how to set up its Cloudflare resources, and how to test it.

This guide describes the current code and links to the source files rather than copying them, so it stays accurate when the code changes. The original step-by-step build spec, with full code listings, is in git history: `git show b8b4f55:kayak-adventure-admin-implementation.md`.

## Design decisions

- **Storage:** Cloudflare **KV** holds content as JSON. **R2** holds uploaded images, videos and avatars.
- **Admin scope:** gallery, featured gallery (home page), testimonials, FAQs, and site settings (announcement bar, contact details, pricing notice). Page copy and layout still live in code.
- **Reads:** public pages are Server Components that call [lib/content.ts](../lib/content.ts) directly. They don't make HTTP requests to their own API.
- **Writes:** every change goes through a protected route under `/api/admin/*`.
- **Auth:** one admin password (`ADMIN_SECRET`) exchanged for a signed, HttpOnly session cookie (HMAC-SHA256 via Web Crypto, no extra dependencies). It's checked on the server in every protected route and on the admin page.
- **Watermark:** images are scaled down to at most 2560 px on the longest edge, watermarked in the browser (canvas) and converted to WebP before upload. Videos are uploaded as they are.
- **Runtime:** Next.js on Cloudflare Workers via `@opennextjs/cloudflare`. Bindings are accessed with `getCloudflareContext({ async: true })`, wrapped by `getEnv()` in [lib/cf.ts](../lib/cf.ts).

---

## Owner setup (one-time Cloudflare configuration)

These create real Cloudflare resources and secrets. They aren't in the code and must be done once per account. They're **already done for production**; repeat them only for a new account or environment.

### 1. KV namespace

```bash
npx wrangler kv namespace create kayak_CMS_KV
npx wrangler kv namespace create kayak_CMS_KV --preview
```

Put both IDs into the `kv_namespaces` entry in [wrangler.jsonc](../wrangler.jsonc). The code depends on the **binding** name `kayak_CMS_KV`; the namespace's display title can be anything.

### 2. R2 bucket

```bash
npx wrangler r2 bucket create kayak-adventure-gallery
```

It's bound as `kayak_adventure_gallery` in `wrangler.jsonc`.

### 3. Production secrets

```bash
npx wrangler secret put ADMIN_SECRET   # the password the owner types to log in
npx wrangler secret put AUTH_SECRET    # internal signing key; generate with: openssl rand -base64 32
```

- Secrets are stored in Cloudflare, not in the repo, and are separate from the CI deploy token (`CLOUDFLARE_API_TOKEN`).
- CI doesn't set them. They must exist on the deployed Worker before the admin works.
- Changing `AUTH_SECRET` logs everyone out. Changing `ADMIN_SECRET` changes the password.

### 4. Local secrets

Copy [.dev.vars.example](../.dev.vars.example) to `.dev.vars` (gitignored) and fill in local values for both secrets.

### Checking the setup

```bash
npm run check-config-local    # local KV + R2 round-trip
npm run check-config-remote   # production KV + R2 round-trip and secret names
```

---

## Bindings and types

| Binding | Type | Defined in |
|---|---|---|
| `kayak_CMS_KV` | KV namespace | `wrangler.jsonc` → `kv_namespaces` |
| `kayak_adventure_gallery` | R2 bucket (`kayak-adventure-gallery`) | `wrangler.jsonc` → `r2_buckets` |
| `LOGIN_RATE_LIMITER` | Rate limiter (5 requests / 60s) | `wrangler.jsonc` → `ratelimits` |
| `ADMIN_SECRET`, `AUTH_SECRET` | Secrets | `wrangler secret put` / `.dev.vars` |

The typed environment is `CloudflareEnv` in [lib/types.ts](../lib/types.ts). After changing bindings, run `npx wrangler types` to regenerate `worker-configuration.d.ts`, and update `CloudflareEnv` to match.

---

## Data model

Types are in [lib/types.ts](../lib/types.ts). Each collection is stored as **one JSON value under one KV key**:

| KV key | Type | Notes |
|---|---|---|
| `gallery` | `GalleryItem[]` | `/gallery` page. Images and videos. |
| `featured_gallery` | `GalleryItem[]` | Home page preview. Only images are shown publicly. |
| `testimonials` | `Testimonial[]` | Rating 1–5 (default 5), platform (`google`, `facebook`, `instagram`, `whatsapp`, `tripadvisor`), optional avatar. |
| `faqs` | `FAQItem[]` | If never saved, `DEFAULT_FAQS` is used. A saved empty list stays empty. |
| `settings` | `SiteSettings` | Merged over `DEFAULT_SETTINGS`. |
| `booking_settings` | `BookingSettings` ([lib/bookings/types.ts](../lib/bookings/types.ts)) | **Admin-only**: suggested prices (adult/child + currency) and message/reason templates. Read by the strict `getBookingSettingsForWrite()` (never saved → `{}`; throws on a KV error) on the admin page and in `GET /api/admin/booking-settings`; never passed to public pages. `PUT` replaces the whole object, so after a failed read the admin card shows a warning and turns off Save. |

`GalleryItem`, `Testimonial` and `FAQItem` have a `hidden` flag. Hidden items stay in the admin but are filtered out of public pages. List order in KV is display order.

R2 object keys:

| Prefix | Contents |
|---|---|
| `gallery/<uuid>.<ext>` | Gallery uploads |
| `featured-gallery/<uuid>.<ext>` | Featured gallery uploads |
| `avatars/<uuid>.<ext>` | Testimonial avatars: a new random key for every upload. Older avatars may still use `avatars/<testimonial-id>.webp`. |

---

## Server code

### Content module: [lib/content.ts](../lib/content.ts)

- **Rendering reads** (`getGallery`, `getFeaturedGallery`, `getTestimonialsForSite`, `getFAQs`, `getSiteSettings`): never throw. On a KV error they log and fall back (`[]`, `null` meaning "use built-in content", `DEFAULT_FAQS`, `DEFAULT_SETTINGS`), so pages still render.
- **Strict reads for saving** (`getGalleryForWrite`, `getFeaturedGalleryForWrite`, `getTestimonialsForWrite`, `getFAQsForWrite`, `getSiteSettingsForWrite`): throw on a KV error. Every admin write route must use these, so a failed read makes the save fail instead of overwriting the stored list with an empty one.
- Stored `null` (key missing) means "never saved"; a stored `[]` is a deliberate empty list.
- `saveGallery`, `saveFeaturedGallery`, `saveTestimonials`, `saveFAQs`, `saveSiteSettings`: write the whole value and throw on failure.
- `getContactLinks(settings)`: builds WhatsApp, `tel:` and `mailto:` URLs. It's also imported by client components, so this file must not become server-only.

### Auth: [lib/auth.ts](../lib/auth.ts)

- Cookie `ka_session`, valid for 8 hours. The token is `base64url(payload).base64url(HMAC)`, and the payload contains the expiry time.
- `safeEqual()` compares the password in constant time using HMAC verify.
- `isAuthed()` must be the first call in every protected route and in [app/admin/page.tsx](../app/admin/page.tsx).
- The login route sets `httpOnly`, `sameSite: 'lax'`, and `secure` only over HTTPS (so it also works on `http://localhost`).
- Every state-changing admin handler (`POST`/`PUT`/`PATCH`/`DELETE`, including login and logout) also calls `isCrossSite(req)` from [lib/same-origin.ts](../lib/same-origin.ts) right after `isAuthed()` and returns `403` when the browser marks the request as coming from another site (`Origin` host differs, or `Sec-Fetch-Site` is not `same-origin`/`none`). Requests with neither header are allowed. `GET`s and the `/admin` page aren't checked, so email deep links keep working. Add the check to every new mutating handler.
- Login is rate limited per IP (`cf-connecting-ip`) through `LOGIN_RATE_LIMITER`: 5 attempts per minute, successful or not; after that it returns `429` with `Retry-After: 60`, and the login page shows the message. If the limiter call errors, the attempt is allowed and the error is logged (fail open). Limits are counted per Cloudflare location and are approximate.

### API routes

| Route | Methods | Source |
|---|---|---|
| `/api/admin/login` | `POST { password }` | [login/route.ts](../app/api/admin/login/route.ts) |
| `/api/admin/logout` | `POST` | [logout/route.ts](../app/api/admin/logout/route.ts) |
| `/api/admin/gallery` | `POST` (multipart upload) · `PUT` · `DELETE` · `PATCH` | [gallery/route.ts](../app/api/admin/gallery/route.ts) → [lib/gallery-handlers.ts](../lib/gallery-handlers.ts) |
| `/api/admin/featured-gallery` | same as gallery | [featured-gallery/route.ts](../app/api/admin/featured-gallery/route.ts) → [lib/gallery-handlers.ts](../lib/gallery-handlers.ts) |
| `/api/admin/testimonials` | `POST` (multipart) · `PUT` (multipart or JSON) · `DELETE` · `PATCH` | [testimonials/route.ts](../app/api/admin/testimonials/route.ts) |
| `/api/admin/faqs` | `POST` · `PUT` · `DELETE` · `PATCH` (JSON) | [faqs/route.ts](../app/api/admin/faqs/route.ts) |
| `/api/admin/settings` | `GET` · `PUT` | [settings/route.ts](../app/api/admin/settings/route.ts) |
| `/api/admin/booking-settings` | `GET` · `PUT` (whole object) | [booking-settings/route.ts](../app/api/admin/booking-settings/route.ts), validated by [lib/bookings/settings-input.ts](../lib/bookings/settings-input.ts) |
| `/api/admin/bookings` | `GET ?filter=&q=&cursor=` | [bookings/route.ts](../app/api/admin/bookings/route.ts) (D1, see [booking-feature.md §6](booking-feature.md#6-api-contracts)) |
| `/api/admin/bookings/<id>` | `GET` · `PATCH { action, expectedStatus, … }` · `DELETE` | [bookings/[id]/route.ts](../app/api/admin/bookings/[id]/route.ts) |
| `/api/admin/bookings/<id>/manage-link` | `POST` (new customer link; the old one stops working) | [manage-link/route.ts](../app/api/admin/bookings/[id]/manage-link/route.ts) |
| `/api/media/<r2-key>` | `GET` (public) | [media/[...key]/route.ts](../app/api/media/[...key]/route.ts) |

Shared conventions for the CMS routes (the bookings routes use D1 and their own contract, documented in [booking-feature.md](booking-feature.md)):

- `POST` creates, `PUT` updates the item with the given `id` (only the fields sent), `DELETE` takes `{ id }`, and `PATCH` reorders using `{ orderedIds }` (IDs not listed keep their order at the end).
- Every change reads the whole list from KV (strict read), modifies it, and writes the whole list back.
- `DELETE` updates the KV list first, then deletes the R2 file best-effort ([lib/r2.ts](../lib/r2.ts)). If the file delete fails, an unused file is left in R2 (logged), but the site never shows an item whose file is missing.
- Responses are `{ ok: true, ... }` on success, or `{ error }` with status 400, 401, 404, 413 or 500. A `500` gives a generic "… failed. Please try again." message; the details are only logged (`console.error`).
- Gallery upload form fields: `file`, `alt`, `span` (`normal` | `tall`), `width`, `height`. The client also sends `type`, but the server ignores it and decides image or video from the file's MIME type.
- Upload types are allowlisted in [lib/media-types.ts](../lib/media-types.ts); anything else gets a `400`:
  - Gallery and featured gallery: `image/webp`, `image/jpeg`, `image/png`, `image/avif`, `video/mp4`, `video/webm`, `video/quicktime`. (The admin page only sends WebP images and MP4/WebM/MOV videos; its picker uses the same video list. MOV playback depends on the browser and codec: H.264 MOV plays in most browsers, HEVC often doesn't.)
  - Testimonial avatars: `image/jpeg`, `image/png`, `image/webp`. The avatar file pickers use the same list. SVG is never accepted, because it can carry scripts.
- Upload sizes (also in `lib/media-types.ts`, `413` when over): images 15 MB (checked after watermarking), videos 80 MB, avatars 5 MB. The upload card checks the same limits before sending. The file is passed straight to R2 (not copied into an ArrayBuffer), because the Worker has 128 MB of memory. Gallery `width`/`height` must be 1–20,000, otherwise the defaults are used.
- Text limits: testimonial name and location 120 characters, quote 3,000; FAQ question 500, answer 5,000 (`400` when over). A testimonial `platform` must be one of `google`, `facebook`, `instagram`, `whatsapp`, `tripadvisor`.
- Testimonials: `POST` always generates the `id` on the server (a client-sent `id` is ignored). On `PUT`, the testimonial is looked up first (`404` if it's missing), and a new avatar is stored under a fresh random key. After the list is saved, the old avatar file is deleted best-effort. Avatar keys are never built from client input, and the new key per upload means a replaced avatar can't be served from the year-long media cache.
- `PUT /api/admin/settings` is validated by [lib/settings-input.ts](../lib/settings-input.ts):
  - Only known fields are kept: `whatsappNumber`, `phoneNumber`, `email`, `operatingHours`, `tourPricingNotice`, and `announcement` (`enabled`, `text`, `linkText`, `linkUrl`). Unknown fields, in the request or already stored, are dropped on save.
  - Text fields must be strings of at most 500 characters. Values are stored as sent; there are no phone or email format rules.
  - `announcement.linkUrl` (when not empty) must be a site path (`/contact`) or an `https:`, `http:`, `tel:` or `mailto:` link ([lib/safe-url.ts](../lib/safe-url.ts)). Anything else, such as `javascript:`, `data:` or `//host`, gets a `400` and nothing is saved. The public `AnnouncementBar` runs the same check and doesn't render a link that fails it.

### Media route

Streams files from R2 with the stored content type, supports partial downloads (`206`) so videos can seek, and sends `cache-control: public, max-age=31536000, immutable` (keys are unique per upload). Public pages use `src="/api/media/<key>"`.

Every response has `X-Content-Type-Options: nosniff`. A stored type outside the upload allowlists (for example, a file uploaded before validation existed) is served as `application/octet-stream` with `Content-Disposition: attachment`, so it downloads instead of rendering on the site's origin.

---

## Admin UI

- [app/admin/login/page.tsx](../app/admin/login/page.tsx): password form. On success it goes to `?next=` when that is an `/admin` path (e.g. `/admin?booking=<id>`), otherwise to `/admin`.
- [app/admin/page.tsx](../app/admin/page.tsx): Server Component and auth gate (`force-dynamic`). It redirects to the login page when the session is invalid (keeping a `?booking=<id>` deep link as `?next=`), reads the feature switches, loads all five collections in parallel, and counts pending bookings for the tab badge. When online booking isn't enabled on the site (the developer's `FEATURE_ONLINE_BOOKING` variable, [feature-flags.md](feature-flags.md)), the Bookings tab and Booking settings are left out, the admin opens on Gallery, and `?booking=` is ignored.
- [app/admin/AdminDashboard.tsx](../app/admin/AdminDashboard.tsx): client component that holds all list state and the success/error toast. Changes appear immediately and are saved in the background.
- Tabs in [app/admin/_components/](../app/admin/_components/):
  - **Bookings** (`BookingsTab`, `BookingCard`, `BookingDetailModal`): the first tab and the one `/admin` opens on, with a pending-count badge. Filters Pending / Upcoming / Past / All, search, load more; the detail modal has contact buttons, a **Customer link** section (pending/confirmed: creates a new link to copy, after a warning that the customer's current link stops working), the actions allowed now (confirm, decline, reschedule, cancel, completed, no-show), history and delete. Unlike the CMS tabs it loads its own data from D1 and isn't optimistic: it reloads after each action. See [booking-feature.md §7](booking-feature.md#7-ui-flows).
  - **Gallery** (`GalleryTab`): switch between main and featured galleries, search and filter, edit alt/span/hidden, delete, reorder (each move saves right away; saves run one at a time in click order and send the current list, and a failed save undoes only that move). Uploads go through `GalleryUploadCard`, which queues several files and uploads them **one at a time**, watermarking images first.
  - **Testimonials** (`TestimonialsTab`, `TestimonialForm`, `EditTestimonialModal`): add or edit with rating, platform and avatar; hide; reorder; delete. Shows an amber "hidden on the website" notice (`SiteHiddenNotice`) when a saved list has no visible reviews.
  - **FAQs** (`FAQsTab`, `EditFAQModal`): add, edit, hide, reorder, delete. Shows the same notice when no FAQ is visible.
  - **Settings** (`SettingsTab`): announcement bar, WhatsApp/phone/email, opening hours, pricing notice. Below it, a **Website Features** card (`FeatureFlagsCard`): the owner's switches (accept online booking requests; customers can cancel online), each saved on its own through `PUT /api/admin/feature-flags`. A switch is locked, with "contact your developer", while its feature isn't enabled on the site. Then a separate **Booking settings** card (`BookingSettingsCard`, own Save button, only when booking is enabled): suggested price per adult/child and message/reason templates for the booking action forms. If they couldn't be loaded, the card shows a warning and Save is turned off.

### Watermark: [lib/watermark.ts](../lib/watermark.ts)

`watermarkImage(file)` returns `{ blob, width, height }`. It first scales the photo so its longest edge is at most `MAX_IMAGE_EDGE` (2560 px, owner's choice 2026-12-10; full camera resolution made `/gallery` slow and could crash phones), then draws a round white badge with `/logo-with-no-text.svg` plus a "KAYAK / A D V E N T U R E" wordmark, centred along the bottom and scaled to the image size, and exports WebP at quality 0.92 (old Safari can't encode WebP and gives PNG; the upload card labels the file by `blob.type`). The bitmap and canvas are released straight after, so large batches don't run out of canvas memory. It waits for web fonts to load so the Permanent Marker font renders. Only the watermarked file is uploaded; the original never leaves the browser.

---

## Public pages

| Page | Reads | Notes |
|---|---|---|
| `/` ([app/page.tsx](../app/page.tsx)) | featured gallery, testimonials, FAQs, settings | See "Home-page section rules" below. |
| `/gallery` ([app/gallery/page.tsx](../app/gallery/page.tsx)) | gallery, settings | Visible items, images and videos, in the admin's order. [GalleryGrid](../components/gallery/GalleryGrid.tsx) is a masonry of 2 / 3 / 4 columns (phone / `md` / `lg`): each item goes, in order, into the currently shortest column (heights from its width/height), so the order reads roughly row by row and **Load More** (10 on phones, 15 otherwise) only adds below; photos already shown never move. Videos are muted loops with `preload="metadata"` that play only while on screen and pause behind the lightbox. |
| `/about`, `/contact` | settings | Contact details from settings. |

All of these use `export const dynamic = 'force-dynamic'`, because they read KV at request time and can't be prerendered at build time.

### Home-page section rules

"Visible" is defined once in [lib/visibility.ts](../lib/visibility.ts) and shared by the home page and the admin notices.

| Section | Never saved, or KV error | Saved, nothing visible | Saved, items visible |
|---|---|---|---|
| Testimonials | Built-in `defaultTestimonials` (`components/landing/Testimonials.tsx`) | **Section left off the page** | Visible testimonials |
| FAQs | `DEFAULT_FAQS` (`lib/content.ts`) | **Section left off the page** | Visible FAQs |
| Featured gallery | Built-in photos only (`public/featured-images/`) | Built-in photos only (never hidden) | Owner's visible **images** first, padded with built-in photos (videos are skipped) |

---

## Local development and testing

```bash
npm run dev       # fastest: Next dev server with emulated KV/R2 and .dev.vars secrets
npm run preview   # closest to production: OpenNext build running in the local Workers runtime
```

Manual test checklist:

1. Go to `/admin` while logged out → redirected to `/admin/login`. A wrong password shows an error.
2. Log in → the dashboard loads.
3. Gallery: upload several images → each is watermarked → they appear on `/gallery`. Upload a small MP4 → it plays and seeks.
4. Featured gallery: upload an image → it appears in the home page preview.
5. Edit alt text, toggle tall/normal, hide an item → `/gallery` updates. Reorder → the order changes (row by row on `/gallery`). Delete → it's gone. With more than 15 items, **Load More** on `/gallery` adds items below without moving the ones already shown (check phone, tablet and desktop widths); videos play only while on screen.
6. Testimonials: add one with an avatar, rating and platform → it shows on `/`. Edit, hide, reorder, delete. Hide or delete all → the admin shows the "hidden on the website" notice and the section is gone from `/`.
7. FAQs: add, edit, hide, reorder, delete → `/` updates. Delete all → the defaults do **not** come back; the notice shows and the FAQ section is gone from `/`.
8. Settings: turn on the announcement bar and change the contact details → every public page reflects them.
9. Log out → `/admin` redirects to the login page.

Deployment uses the GitHub Actions flow (push to `prod` → OpenNext build → `wrangler deploy`). See the [README](../README.md#deployment).

---

## Flags and constraints

1. **Bookings and enquiries must not go in KV.** They need ordering, status filters and read-after-write consistency. Use **D1** (or a Durable Object, or a form service). This applies directly to the `feature/booking-integration` work.
2. **Rapid edits can be lost.** KV is eventually consistent and every change rewrites the whole list, so back-to-back changes can overwrite each other. This is tracked in [known-issues.md](known-issues.md).
3. **Videos aren't watermarked.** Canvas can only watermark still images; watermarking video needs re-encoding, which Workers can't do.
4. **Keep videos small.** Uploads pass through the Worker, so the Worker request-body limit applies (about 100 MB on the free plan).
5. **One shared password.** Login is rate limited (5 attempts / minute per IP). To revoke access, rotate `AUTH_SECRET` and/or `ADMIN_SECRET`. For stronger protection, put Cloudflare Access in front of `/admin`.
6. **Originals aren't kept.** Only the watermarked WebP is stored, so changing the watermark later means re-uploading.
7. **"Hidden" means "not listed", not "private".** This was decided on 2026-12-03. Hidden items are removed from public pages, but their files are still served by `/api/media/<key>` to anyone who has the link. Keys are random UUIDs, so they can't be guessed. Media is also cached for a year, so blocking would not reliably take effect anyway. The gallery and testimonial edit modals say this when "Hidden" is selected. To remove a file completely, delete the item.
8. **Possible optimisation after go-live:** serve media from a public R2 custom domain (e.g. `img.kayakadventure.lk`) for CDN caching instead of going through the Worker.
