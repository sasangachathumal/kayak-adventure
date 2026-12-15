# Booking feature: design

The source of truth for the booking feature. Read this before working on bookings, and **update it whenever the implementation differs from it**; use the change log at the bottom.

- **Status:** designed on 2026-12-03. Built: steps 1–4 (staging, D1 groundwork, `/book` form, admin Bookings tab), step 6 (customer manage link), step 7a (entry points: Book Now buttons, navbar, footer, Contact page, sitemap) and step 7 (final docs, 2026-12-15); E1–E3 (booking settings used by the admin action forms; inline calendar date picker); the feature switches (2026-12-11, [feature-flags.md](feature-flags.md)); and the pre-launch audit fixes (2026-12-10/11). Booking is merged to production but **switched off** there (`FEATURE_ONLINE_BOOKING`) until the owner completes [booking-setup.md B5](booking-setup.md#b5-switch-online-booking-on-production). **Not built:** step 5 (emails), which waits for the Workers Paid plan. The admin app + push notifications (§16) and Phase 2 (WhatsApp, §13) are later, separate features.
- **Owner setup steps:** [booking-setup.md](booking-setup.md).

---

## 1. Goals and scope

Before this feature, every "Contact Us" button opened WhatsApp, and there was no booking system. The goal is to let customers request a tour online, let the owner accept or decline it, keep every booking and its status in a database, and keep both sides informed.

| Phase | Scope |
|---|---|
| **Phase 1** (this design) | Public `/book` request form. Bookings in **Cloudflare D1**. Admin **Bookings** tab to manage requests. **Email** to customer and owner via Cloudflare Email Sending. WhatsApp handoff button after submitting. Customer **manage link** (view and cancel). A separate **staging** environment. |
| **Phase 2** (separate plan later) | **WhatsApp Business Platform**: system WhatsApp alerts to the owner with Accept/Decline buttons, and WhatsApp status updates to customers. See [§13](#13-phase-2-whatsapp-business-platform-outline). |

Out of scope: online payment, live availability and time slots, multiple tour packages, automatic data deletion.

---

## 2. Decisions (2026-12-03)

| # | Decision | Why |
|---|---|---|
| D1 | **Request + owner confirms.** No instant booking or slots. | The real start time and tour length depend on weather, tide and guides, so the owner decides by hand. Simplest to build and run. |
| D2 | **No online payment.** Customers pay on arrival. | Avoids a gateway (Stripe doesn't onboard Sri Lankan businesses; PayHere etc. needs a merchant account) and refund handling. Can be added later. |
| D3 | **Bookings in D1; CMS content stays in KV.** | Bookings are transactional. KV is eventually consistent and admin writes are read-modify-write, so it can lose writes. D1 gives atomic, guarded updates. Moving the CMS to D1 is a possible later phase. |
| D4 | **Form fields:** date, preferred time window (Sunrise / Morning / Afternoon / Sunset / Flexible), adults, children, name, working email, WhatsApp number, phone (if no WhatsApp), country, notes. | The customer **cannot** choose an exact time or tour length; those vary with conditions, and the owner sets them. At least one of WhatsApp or phone is required. |
| D5 | **When the owner accepts, they enter:** confirmed start time, tour length, total price, and a message to the customer. | So the confirmation is complete: when, how long, how much, and where to meet. |
| D6 | **Statuses:** Pending, Confirmed, Declined, Cancelled, Completed, No-show, plus **Reschedule**. | A full record of how each booking ended. See D-A1 for how Reschedule is modelled. |
| D7 | **Notifications in Phase 1:** emails to the customer and to the owner via **Cloudflare Email Sending**, plus a **WhatsApp handoff** (a prefilled `wa.me` link) after submitting. | Email needs no Meta approval and works now. WhatsApp chat stays the main channel through the handoff. |
| D8 | **System WhatsApp messages are Phase 2**, sent from the **existing business number** (+94 76 112 2261). | The Meta setup (verification, templates, number) has lead time and must not block Phase 1. |
| D9 | **New `/book` page** with **Book Now** buttons. WhatsApp "Contact Us" stays as a secondary option. | A clear booking path without losing direct chat. |
| D10 | **Cloudflare Turnstile** on the form, plus a **per-IP rate limit**. | It's a public form that sends emails, so it needs protection from bots and spam. |
| D11 | **Customer manage link:** view status and cancel. | Customers can withdraw without messaging, and the owner is notified. |
| D12 | **Privacy:** a short note under the form; the owner can delete a booking. No automatic deletion. | Personal data is stored (name, email, phone, country). |
| D13 | **Separate staging environment** for PR previews (own Worker, D1, KV, R2). | PR previews used to use **production** bindings, so testing a preview edited live CMS data and would have created real bookings and sent real emails. Done in step 1. |
| D14 | **The owner creates all Cloudflare resources**, following the steps in [booking-setup.md](booking-setup.md). | The developer never touches production. |
| D15 | **Delivery is phased:** docs, then staging, D1, form, admin, emails, manage link, entry points. One commit per step, each tested by the owner. | Small, verifiable steps. |

### Defaults (confirmed by the owner, 2026-12-05)

| # | Default | Notes |
|---|---|---|
| D-A1 | **Reschedule is an action, not a status.** A rescheduled booking stays *Confirmed*, gets a "Rescheduled" badge and a history entry, and the customer is emailed. | It is still a confirmed tour. A separate status would hide that. |
| D-A2 | **Price** = amount + currency. The confirm form defaults to **LKR**; the owner can switch to **USD**, **AUD** or **RUB**. | The customer sees no price on the form, only the owner's quote in emails. Stored as `price_amount_cents` (minor units) + `price_currency`. Changed from "USD default" on 2026-12-05. |
| D-A3 | **Group size:** 1–40 people in total, at least 1 adult. Above 12, the form shows "we'll arrange extra guides". | The FAQ says the standard group is 1–12. The limit is a constant in `lib/bookings/validation.ts`. |
| D-A4 | **Date range:** from today to **6 months** ahead, in **Asia/Colombo** time. | Sri Lanka is UTC+5:30 with no daylight saving. Changed from 12 months on 2026-12-05. A constant in `lib/bookings/validation.ts`. |
| D-A5 | **Customer cancellation:** allowed while Pending, or while Confirmed until **24 h** before the confirmed start. After that, the page says "please contact us on WhatsApp". | |
| D-A6 | Sent **from `bookings@kayakadventure.lk`** (no mailbox needed). **Reply-To** is `hello@kayakadventure.lk`, which Cloudflare Email Routing forwards to the owner's inbox. Owner alerts (`BOOKING_NOTIFY_TO`) go to `hello@kayakadventure.lk` in production and to a test address in staging. | The sending domain is onboarded to Email Sending (done 2026-12-05). Forwarding setup: [booking-setup.md A7](booking-setup.md#a7-forward-hellokayakadventurelk-to-your-inbox-email-routing). |
| D-A7 | **No email links that act without login.** The owner email links to `/admin?booking=<id>`, which opens that booking after login, plus a "Chat on WhatsApp" link to the customer. | Accepting needs input (time, price) anyway. Login-free action links are dangerous if an email gets forwarded. |

**Privacy note (approved by the owner, 2026-12-06):**
> We only use your details to arrange your tour and contact you about this booking. We don't share them with anyone. To have them deleted, message us on WhatsApp or email hello@kayakadventure.lk.

**Default confirmation / meeting-point message:** written by the owner in **Settings → Booking settings** as a message template marked "default" (E1, replaces the planned `bookingDefaultMessage`). It can be edited at any time.

### Enhancements before emails (owner's decisions, 2026-12-08)

Email (step 5) waits for a paid plan, so these mobile-experience improvements come first. Each is its own step (§11).

| # | Decision | Why / notes |
|---|---|---|
| E-D1 | **Suggested price:** Settings hold a price per adult and per child plus a currency. On confirm, the price is pre-filled with `adults × adult + children × child`; the owner can still type any amount. | Saves typing; the owner keeps control for special tours. |
| E-D2 | **Templates** for the confirm/reschedule message **and** the decline/cancel reason, with placeholders `{name}` (first name), `{date}`, `{time}`, `{guests}`, `{ref}`, filled in when picked; the text stays editable. One message template can be the **default**, pre-filled on confirm. | Same messages every day; consistent wording. |
| E-D3 | Prices and templates live in a **separate, admin-only KV key `booking_settings`**, managed in a **Booking settings** card in the Settings tab (own Save button). | `settings` is passed to public pages; prices/templates must not be. |
| E-D4 | **Date picker:** the official shadcn **Calendar** (Base UI version, `react-day-picker`), shown **inline** on `/book` and in the admin Reschedule form. | The native date input is awkward on phones. |
| E-D5 | **Realtime + notifications** (installable admin app, Web Push, live refresh, app badge, "Keep me signed in" 30 days) is a **separate feature built after the booking feature** (after step 7). Design: §16. | Keeps the booking feature focused; no paid services needed. |

---

## 3. Architecture

```text
/book (form + Turnstile)  ──POST──▶  /api/bookings  ──▶  D1: bookings + booking_events
                                          └─ ctx.waitUntil ─▶ EMAIL: customer "received" + owner "new request"   (step 5, not built)

/booking/<token> (manage)  ──▶  /api/bookings/manage  (view / cancel)  ──▶ D1 (+ emails, step 5)

Admin "Bookings" tab  ──▶  /api/admin/bookings[/<id>]  (list, detail, actions, delete)  ──▶ D1 (+ emails, step 5)
```

- D1 is accessed only through `lib/bookings/repo.ts`, via `getEnv()` ([lib/cf.ts](../lib/cf.ts)), like every other binding.
- **Guarded updates:** each status change runs as **one D1 batch**: `UPDATE bookings SET … WHERE id = ? AND status IN (<allowed from-statuses>)` (the customer cancel also adds `AND updated_at = ?`), then `INSERT INTO booking_events … SELECT … WHERE changes() = 1`, so a stale update writes no event. If no row changed, the API returns **409** ("This booking was already updated…") or **404** if the booking is gone. This replaces the lost-write risk of KV.
- **Emails never block a booking** (step 5, not built yet). The booking is saved first, then emails are sent inside `ctx.waitUntil`. Each send records an `email_sent` or `email_failed` event, and the admin can resend.
- **Feature switches** ([feature-flags.md](feature-flags.md)): every booking page and route first checks the developer's `FEATURE_ONLINE_BOOKING` (off → `404`) and, where relevant, the owner's switches (§7).

### Environments

| | Production | Staging |
|---|---|---|
| Worker | `kayak-adventure` | `kayak-adventure-staging` (`wrangler.jsonc` → `env.staging`) |
| Used by | `deploy.yml` (push to `prod`) | `pr-preview.yml` (`versions upload --env staging --preview-alias …`) |
| D1 (`kayak_adventure_db`) | `kayak-adventure-db` (`dfb890c4-…`) | `kayak-adventure-db-staging` (`7f8f94c6-…`) |
| KV (`kayak_CMS_KV`) | `3d2b3fce…` | `d99f6cfd…` |
| R2 (`kayak_adventure_gallery`) | `kayak-adventure-gallery` | `kayak-adventure-gallery-staging` |
| Login rate limit (`LOGIN_RATE_LIMITER`) | namespace `1001` | namespace `2001` |
| Booking rate limit (`BOOKING_RATE_LIMITER`) | namespace `1002` | namespace `2002` |
| Turnstile site key | `0x4AAAAAAGgAafhYBgAjACzd` | `0x4AAAAAAGgAmYljT9yg2cbK` |
| `FEATURE_ONLINE_BOOKING` (dashboard variable, not in `wrangler.jsonc`) | off until [booking-setup.md B5](booking-setup.md#b5-switch-online-booking-on-production) | on (2026-12-11) |
| `BOOKING_NOTIFY_TO` (step 5, not set yet) | owner's address | a test address |

- Bindings are **not inherited** by wrangler environments, so every binding is repeated in `env.staging` **with the same binding name**, pointing at the staging resource. The code never knows which environment it runs in.
- **Migrations** (`migrations/*.sql`, `wrangler d1 migrations`) are applied in CI **before** the code deploys: `pr-preview.yml` runs `wrangler d1 migrations apply kayak_adventure_db --remote --env staging`, and `deploy.yml` runs `wrangler d1 migrations apply kayak_adventure_db --remote`. So migrations must be **additive and backward compatible**: never drop or rename a column the running code still uses.
- **Local:** `npm run dev` uses local D1 (`npx wrangler d1 migrations apply kayak_adventure_db --local`), and `.dev.vars` holds the Turnstile test keys and `FEATURE_ONLINE_BOOKING=on` (see `.dev.vars.example`). Local email simulation comes with step 5.

---

## 4. Status machine

Statuses: `pending`, `confirmed`, `declined`, `cancelled`, `completed`, `no_show`. Terminal statuses are `declined`, `cancelled`, `completed` and `no_show`.

| Action | From | By | Required input | To | Email |
|---|---|---|---|---|---|
| create | (none) | customer | form fields + Turnstile | `pending` | customer: *Request received* (with manage link); owner: *New booking request* |
| confirm | `pending` | owner | start time (HH:MM), length (minutes), price + currency; optional message (prefilled from Settings) | `confirmed` | customer: *Booking confirmed* |
| decline | `pending` | owner | optional reason | `declined` | customer: *Booking declined* |
| reschedule | `confirmed` | owner | new date, start time, length, price + currency (prefilled with the current values); optional message | `confirmed` (+ "Rescheduled" badge) | customer: *Booking rescheduled* |
| cancel (owner) | `pending`, `confirmed` | owner | optional reason (e.g. weather) | `cancelled` | customer: *Booking cancelled* |
| cancel (customer) | `pending`; or `confirmed` until 24 h before start; only while the owner's `customerCancel` switch is on | customer (manage link) | none | `cancelled` | customer: *Cancellation received*; owner: *Customer cancelled* |
| complete | `confirmed`, from the tour date on | owner | none | `completed` | none |
| no_show | `confirmed`, from the tour date on | owner | none | `no_show` | none |
| resend_email (step 5, not built) | any | owner | none | unchanged | resends the email for the current status |
| delete | any | owner | confirmation | row removed (events cascade) | none |

The **Email** column is the step 5 design: no emails are sent yet (§8).

Implemented as pure logic in `lib/bookings/transitions.ts` (allowed actions per status, the tour-date rule for complete / no_show, and the 24 h cutoff) and used by the API, the repo's guarded updates and the admin UI.

---

## 5. Data model

D1 database, binding **`kayak_adventure_db`**. First migration: `migrations/0001_bookings.sql`.

### `bookings`

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | UUID |
| `ref` | TEXT UNIQUE NOT NULL | Short human reference, e.g. `KA-7F3K9Q`, shown to the customer and owner |
| `status` | TEXT NOT NULL | `CHECK (status IN ('pending','confirmed','declined','cancelled','completed','no_show'))` |
| `tour_date` | TEXT NOT NULL | `YYYY-MM-DD` (Asia/Colombo) |
| `time_window` | TEXT NOT NULL | `CHECK (time_window IN ('sunrise','morning','afternoon','sunset','flexible'))` |
| `adults` | INTEGER NOT NULL | ≥ 1 |
| `children` | INTEGER NOT NULL DEFAULT 0 | ≥ 0 |
| `name` | TEXT NOT NULL | |
| `email` | TEXT NOT NULL | |
| `whatsapp` | TEXT | At least one of `whatsapp` / `phone` is required (checked in validation). Stored in E.164 form (`+447700900123`); the form requires the country code. |
| `phone` | TEXT | Same format as `whatsapp` |
| `country` | TEXT NOT NULL | ISO 3166-1 alpha-2 code from the static list in `lib/countries.ts` (`countryName()` shows it) |
| `notes` | TEXT | ≤ 1000 characters |
| `confirmed_time` | TEXT | `HH:MM`, set on confirm or reschedule |
| `duration_minutes` | INTEGER | Set on confirm |
| `price_amount_cents` | INTEGER | Set on confirm |
| `price_currency` | TEXT | `CHECK (price_currency IN ('LKR','USD','AUD','RUB'))`; the confirm form defaults to `LKR` |
| `owner_message` | TEXT | Message to the customer |
| `rescheduled` | INTEGER NOT NULL DEFAULT 0 | 1 after any reschedule (shown as a badge) |
| `manage_token_hash` | TEXT UNIQUE NOT NULL | SHA-256 (base64url) of the random manage token. **The raw token is never stored**; it exists only in the customer's link. |
| `created_at` / `updated_at` | INTEGER NOT NULL | ms since epoch |

Indexes: `(status, tour_date)` and `(tour_date)`.

### `booking_events` (history)

| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK AUTOINCREMENT | |
| `booking_id` | TEXT NOT NULL | FK → `bookings(id)` ON DELETE CASCADE |
| `type` | TEXT NOT NULL | `created`, `confirmed`, `declined`, `cancelled`, `rescheduled`, `completed`, `no_show`, `email_sent`, `email_failed`, `link_reissued` (the owner created a new customer link). Checked in code (`lib/bookings/types.ts`), not with a `CHECK`, so new types (e.g. Phase 2 WhatsApp) need no table rebuild. |
| `actor` | TEXT NOT NULL | `customer`, `owner` or `system` (checked in code, like `type`) |
| `data` | TEXT | JSON, e.g. `{ "reason": "…" }` (decline / owner cancel), `{ time, durationMinutes, priceAmountCents, priceCurrency }` (confirm), `{ "from": {date,time}, "to": {date,time} }` (reschedule); planned for email events (step 5): `{ "template": "confirmed", "to": "…" }` |
| `created_at` | INTEGER NOT NULL | |

Index: `(booking_id, created_at)`.

---

## 6. API contracts

All responses are `{ ok: true, ... }` or `{ error: string }` with a status code, the same as the existing admin API.

### Public

**`POST /api/bookings`**: create a request.
- **Order of checks:**
  1. feature switches (`lib/features.ts`): `FEATURE_ONLINE_BOOKING` off → `404`; owner's `onlineBooking` switch off → `503`;
  2. rate limit (`BOOKING_RATE_LIMITER`, per IP) → `429`;
  3. body that isn't a JSON object → `400`;
  4. Turnstile token (`turnstileToken`) verified server-side → `400`;
  5. validation (`lib/bookings/validation.ts`) → `400` with a message;
  6. insert the booking and a `created` event;
  7. send emails in the background (step 5, not built yet).
- **Body:**
  ```json
  {
    "tourDate": "YYYY-MM-DD",
    "timeWindow": "sunrise|morning|afternoon|sunset|flexible",
    "adults": 2,
    "children": 0,
    "name": "...",
    "email": "...",
    "whatsapp": "...",
    "phone": "...",
    "country": "...",
    "notes": "...",
    "turnstileToken": "..."
  }
  ```
- **Response:** `{ ok: true, ref, manageUrl }` (step 6), so the success screen can show the manage link (owner's choice, 2026-12-08); from step 5 the link is also emailed. Trade-off accepted: anyone who sees that screen or response gets the link. `manageUrl` is built from the **request's origin** (`<origin>/booking/<token>`), so staging and previews link to themselves; the response is `Cache-Control: no-store`.
- **Errors:** `404` (online booking not enabled on the site); `503` (paused by the owner); `429` (rate limit, `Retry-After: 60`); `400` `{ error }` (body not valid); `400` `{ error, fields: { turnstile: true } }` (security check failed, including a missing `TURNSTILE_SECRET_KEY`); `400` `{ error, fields }` with a message per field (validation, same messages as the form); `500` (bindings unavailable or save failed).
- **Rate limit:** 3 requests per IP per 60 s (`BOOKING_RATE_LIMITER`, namespaces `1002` production / `2002` staging). Fails open, like the login limiter; Turnstile still applies.

**`GET /api/bookings/manage?token=…`** returns `{ ok, booking }`: a safe subset of the booking (`ManageView` in `lib/bookings/types.ts`: ref, status, date, window, adults, children, confirmed time, length, price, owner message, `rescheduled`, `canCancel`; **no** name, contact details, notes or ids). The manage page itself reads D1 server-side, so it doesn't call this; it's kept for the design's contract.

**`POST /api/bookings/manage`** with `{ token, action: "cancel" }` returns `{ ok, booking }`, or:

- `400` (body or action not valid);
- `403` with the current `booking` when the booking is pending or confirmed but the owner has turned off online cancelling (`customerCancel` switch), or when it is confirmed and less than 24 h from the start;
- `404` (malformed or unknown token: same answer for both);
- `409` with the current `booking` when the status doesn't allow a cancel (already declined / cancelled / finished; checked before the switch, so this wins over the `403`), or when the guarded update (status and `updated_at`) finds the booking changed meanwhile;
- `500` (D1 error).

The event is `cancelled` with actor `customer` (no reason). Both methods answer `404` while `FEATURE_ONLINE_BOOKING` is off, are rate limited on `BOOKING_RATE_LIMITER` under the key `manage:<ip>` (separate from `booking:<ip>`, same 3 per minute; `429` with `Retry-After: 60`; fails open) and answer with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. Owner notification of a customer cancel: email in step 5, push in §16.

### Admin (every handler calls `isAuthed()` first → `401`; `PATCH`/`PUT`/`DELETE` then refuse cross-site requests → `403` (`lib/same-origin.ts`, see [admin-implementation.md](admin-implementation.md)); then every handler answers `404` while `FEATURE_ONLINE_BOOKING` is off)

- **`GET /api/admin/bookings?filter=pending|upcoming|past|all&q=&cursor=`** returns `{ ok, items, nextCursor, counts: { pending } }`. The filter defaults to `pending`; an unknown one gives `400`. Pages of 20, keyset-paged: `cursor` is the opaque `nextCursor` of the previous page (the last row's sort values, base64url JSON; `null` = no more; a malformed one gives `400`). Every order ends with the booking id, so a booking arriving or changing status between pages doesn't duplicate or skip rows; the admin also drops any id it already shows (a booking rescheduled later can reappear). `q` matches name, email or ref (case-insensitive; `%`/`_` are literal). Filters and order:
  - `pending`: status pending, soonest tour date first;
  - `upcoming`: confirmed with tour date ≥ today, soonest first;
  - `past`: tour date < today (any status), or marked completed / no-show (which can be today), latest first;
  - `all`: newest request first.
- **`GET /api/admin/bookings/<id>`** returns `{ ok, booking, events }`.
- **`PATCH /api/admin/bookings/<id>`** takes `{ action, expectedStatus, ...fields }`, where `action` is `confirm | decline | reschedule | cancel | complete | no_show` (`resend_email` comes with emails in step 5). `expectedStatus` is the status the admin was showing; if it differs from the stored one, the answer is `409`. Fields:
  - `confirm`: `confirmedTime` (HH:MM), `durationMinutes` (30–360 in steps of 30), `priceAmount` (major units, up to 2 decimals, e.g. `15000` or `45.50`), `priceCurrency`, optional `ownerMessage` (≤ 1000);
  - `reschedule`: `tourDate` (today to 6 months ahead) plus the same fields as confirm (the form prefills the current values); sets `rescheduled`;
  - `decline` / `cancel`: optional `reason` (≤ 500), stored in the event;
  - `complete` / `no_show`: only from the tour date on (Sri Lanka time).

  It returns `{ ok, booking }`, or `400` (validation, or action not available now), `404`, or `409` (stale status, from `expectedStatus` or the guarded update).
- **`DELETE /api/admin/bookings/<id>`** returns `{ ok }`, or `404` if the booking doesn't exist.
- **`POST /api/admin/bookings/<id>/manage-link`** (no body) returns `{ ok, manageUrl }` (`Cache-Control: no-store`): a **new** customer link for a pending or confirmed booking, for the owner to send when the customer has lost theirs. Only the token's hash is stored, so the old link can't be shown again: this replaces the hash, the old link stops working at once, and a `link_reissued` event (actor `owner`) is recorded in the same batch. `manageUrl` uses the request's origin, like `POST /api/bookings`. `404` if the booking doesn't exist; `409` for any other status.
- **`GET /api/admin/booking-settings`** returns `{ ok, bookingSettings }` (E1); `{}` when never saved; `500` when KV can't be read (never an empty object that could be saved back).
- **`PUT /api/admin/booking-settings`** replaces the whole object and returns `{ ok, bookingSettings }`, or `400` with a message. Body:
  ```json
  {
    "pricing": { "currency": "LKR", "adult": "5000", "child": "2500" },
    "messageTemplates": [{ "id": "…", "title": "…", "body": "…" }],
    "reasonTemplates": [{ "id": "…", "title": "…", "body": "…" }],
    "defaultMessageTemplateId": "…"
  }
  ```
  Prices are amounts in major units; empty = not set (stored as `adultCents` / `childCents`, `null` when not set). Up to 10 templates per list; title ≤ 60; body ≤ 1000 (messages) / ≤ 500 (reasons). Ids are kept when valid, otherwise generated. A default that isn't in the message list is dropped. Validation: `lib/bookings/settings-input.ts`.

---

## 7. UI flows

### `/book` (public)
- Server component page with `buildMetadata` (`lib/seo.ts`). It reads `TURNSTILE_SITE_KEY` from env **at request time** and passes it to the client form, so nothing is baked into the build.
- **Form**, built with `components/book/BookingForm.tsx`, `Section`, `Reveal`, `components/ui/*` and brand styles:
  - an inline month calendar (`components/shared/DateCalendar.tsx`, E3; out-of-range days disabled);
  - time-window choice;
  - adults and children steppers;
  - name, email, WhatsApp, phone, country select, notes;
  - privacy note;
  - Turnstile widget.
- The same validation runs on the client as on the server.
- **Success screen** shows:
  - the booking reference;
  - "We'll confirm your start time and price on WhatsApp or by email" (until step 5 the owner replies by hand; the same wording is on the /book hero, the "How it works" steps and the manage page's pending text);
  - a **WhatsApp handoff** button: `getContactLinks(settings)` with a prefilled message containing the ref, date, window and number of people;
  - "Save this link to check or cancel your booking" with the manage link in a read-only field, a **Copy link** button (selects the text if the clipboard isn't available) and "Keep it private: anyone with this link can see and cancel your booking" (step 6). The WhatsApp handoff message doesn't include the link.

### `/booking/<token>` (customer manage page)
- `app/booking/[token]/page.tsx` (server, force-dynamic) + `components/booking/ManageBooking.tsx` (client). No site navbar, hero or full footer (owner's choice, 2026-12-10): the page defines its own slim header (logo linking home, WhatsApp and Facebook icons; not sticky) and footer (phone, email, copyright).
- Privacy: `noindex, nofollow` metadata and `X-Robots-Tag` header, `<meta name="referrer" content="no-referrer">` and a `Referrer-Policy: no-referrer` header (`next.config.ts` `headers()`), disallowed in `robots.ts`, no canonical link. The page-transition preloader shows only the first path segment ("Booking"), never the token.
- Shows the ref, a status badge and a line per status, a "your tour has been moved" note when rescheduled, then date, start time (Sri Lanka time) or preferred window, length, guests, price ("pay on arrival") and the owner's message.
- **Get directions** button below the details while the booking is pending or confirmed: `GOOGLE_MAPS_DIRECTIONS_URL` in `lib/seo.ts` (`google.com/maps/dir/?api=1&destination=<lat,lng>` from `BUSINESS_GEO`, the same coordinates as the JSON-LD), which opens the Google Maps app on phones.
- **Cancel** button when `canCancel` is true, with a confirm step ("Cancel this booking? This can't be undone." → **Yes, cancel it** / **Keep my booking**); for confirmed bookings a note says online cancelling closes 24 h before the start. After cancelling, the page shows the cancelled status in place.
- Confirmed within 24 h: "can no longer be cancelled online… message us on WhatsApp". Every state has a **Message us on WhatsApp** button (prefilled "Hi! About my booking KA-…"); final statuses also link to `/book`.
- Unknown or malformed link: "Booking not found" with WhatsApp; a D1 error: "Something went wrong… refresh".

### Feature switches ([feature-flags.md](feature-flags.md), 2026-12-11)
- **Developer's platform switch** `FEATURE_ONLINE_BOOKING` (Worker variable, default off): when off, booking behaves as if it wasn't built. Entry points are hidden (client components read it with `useFeatures()`), `/book` is left out of the sitemap, `/book` and `/booking/<token>` are 404, booking APIs are 404, and the admin has no Bookings tab or Booking settings and ignores `?booking=`. Data is untouched.
- **Owner's switches** (Admin → Settings → Website Features, `FeatureFlagsCard.tsx`; locked while the platform switch is off): **Accept online booking requests** off → `/book` shows a paused card (`components/book/BookingPaused.tsx`, WhatsApp button) and `POST /api/bookings` returns `503`, while the Book Now buttons stay. **Customers can cancel online** off → manage links ask the customer to cancel on WhatsApp, and the cancel API returns `403` (`ManageView.cancelOff`).

### Admin: **Bookings** tab
- **First tab, and the one `/admin` opens on** (owner's choice, 2026-12-08). The tab shows a badge with the pending count (desktop and mobile).
- **Filters:** chips for **Pending** (default), **Upcoming**, **Past** and **All** (see the API above), plus search by name, email or ref, a Refresh button and **Load more**.
- **Cards:** ref, status badge, date and window (or confirmed time), number of people, name, and country.
- **Detail modal:**
  - all fields;
  - contact buttons: WhatsApp (`wa.me`), call (`tel:`), email (`mailto:`);
  - **Customer link** (pending and confirmed only, added 2026-12-15): **Get a link for the customer** first shows a warning that the customer's current link will stop working (**Create new link** / **Keep current link**); after confirming, the new link is shown once in a read-only field with a **Copy** button (selects the text if the clipboard isn't available), and the history shows *New customer link created*;
  - **action forms** for the actions allowed in the current status; from E2 the confirm form pre-fills the suggested price and the default message template, and the message/reason fields offer the templates (Settings → Booking settings);
  - a **history timeline** from `booking_events` (event, actor, time and details such as the reason or the reschedule); email sent/failed events and a **Resend** button come with step 5;
  - **Delete**, with confirmation.
- **Deep link:** `/admin?booking=<id>` (a UUID; anything else is ignored) opens that booking's modal, after login if needed (the login page's `?next=` only accepts `/admin` paths). Owner emails will use this link (step 5).
- **Tour length** is a dropdown in 30-minute steps (30 min – 6 h). **Mark completed / no-show** appear only from the tour date on.
- Unlike the CMS tabs, the tab fetches its own data, because bookings are paged and queried rather than loaded as one list. `app/admin/page.tsx` only loads the pending count for the badge.

### Admin: **Settings → Booking settings** (E1)
- A separate card below the site settings and the Website Features card, with its own Save button (`app/admin/_components/BookingSettingsCard.tsx`); shown only while `FEATURE_ONLINE_BOOKING` is on. Loaded by `app/admin/page.tsx` with the strict `getBookingSettingsForWrite()`, held in `AdminDashboard` state. If the read fails, the card shows a warning and Save is turned off (a save replaces the whole object, so saving an empty form would wipe the stored settings); the action forms then get no suggestions.
- **Suggested price:** price per adult, price per child, currency. Empty = no suggestion.
- **Placeholder legend**, then two lists: **Message templates** (one can be ticked "Fill in by default when confirming") and **Reason templates**. Each template has a title and text; add, delete, move up/down; up to 10 per list.

---

## 8. Emails (Cloudflare Email Sending, binding `EMAIL`)

**Not built yet** (step 5, waits for the Workers Paid plan). This section is the design; until then the owner replies to customers by hand, and customers get their manage link on the `/book` success screen.

From `BOOKING_FROM` (`bookings@kayakadventure.lk`). Reply-To is the Settings email (currently `hello@kayakadventure.lk`, forwarded by Email Routing). Every email has HTML and plain-text versions, with all values HTML-escaped. Absolute links use `SITE_URL`.

| Trigger | To | Contents |
|---|---|---|
| Request created | customer | Ref, summary, "we'll confirm soon", **manage link**, WhatsApp contact |
| Request created | owner (`BOOKING_NOTIFY_TO`) | Full details, **"Open in admin"** (`/admin?booking=<id>`), **"Chat on WhatsApp"** (`wa.me` to the customer), call and email links |
| Confirmed | customer | Date, **start time, length, price (pay on arrival)**, owner message or meeting point, manage link, WhatsApp contact |
| Declined | customer | Polite note, optional reason, invitation to choose another date or WhatsApp |
| Rescheduled | customer | Old date/time → new date/time, message, manage link |
| Cancelled by owner | customer | Reason (e.g. weather), invitation to rebook |
| Cancelled by customer | customer + owner | Confirmation to the customer; alert to the owner |

Templates live in `lib/bookings/emails.ts` (pure functions returning `{ subject, html, text }`). Sending is in `lib/bookings/notify.ts`.

---

## 9. Security and privacy

- **Turnstile** is verified **server-side** (`lib/turnstile.ts`, using `TURNSTILE_SECRET_KEY`, 10 s timeout, fails closed). The client token alone is never trusted. The token must carry the widget's action `booking` (`TURNSTILE_BOOKING_ACTION`) and the request's own hostname, so a token solved on another site or widget is refused; both checks are skipped on localhost (the test keys report `example.com`). If the widget script fails to load, the next visit to `/book` downloads it again.
- **Rate limits:** a `BOOKING_RATE_LIMITER` binding for create (`booking:<ip>`) and the manage API (`manage:<ip>`), per IP (`cf-connecting-ip`). `isRateLimited()` in `lib/rate-limit.ts` is shared with the login route and fails open.
- **Manage token:** 32 random bytes, base64url, in the link only. D1 stores its SHA-256 hash. Lookup is by hash (`getBookingByManageToken()`); anything that isn't 43 base64url characters is rejected before the query. The owner can replace a booking's token from the admin (`POST /api/admin/bookings/<id>/manage-link`); the old link then stops working, since only one hash is stored. The page and API never send a referrer and are never cached or indexed (§7).
- **Admin:** `isAuthed()` first in every `/api/admin/bookings` and `/api/admin/booking-settings` handler; state-changing ones also refuse cross-site requests (`isCrossSite()`, `lib/same-origin.ts` → `403`). There are no action links that work without login.
- **Input:** shared validation with length limits. Emails may not contain `?`, `&` or `%` before the `@`, and the domain is letters, digits and hyphens only, so an address can't add `mailto:` parameters (e.g. `?bcc=`) in the admin. Countries come from a fixed list. Notes are stored as plain text and escaped wherever they're shown or emailed.
- **Indexing:** `/booking/` is disallowed in `robots.ts` and has `noindex`. `/book` is in the sitemap while `FEATURE_ONLINE_BOOKING` is on.
- **Personal data:** a privacy note under the form says the data is used only to arrange the tour and contact the customer. The owner can delete a booking. There is no automatic deletion yet.

---

## 10. Files

Shared modules are **pure** and safe to use on the client; server modules carry the server-only comment, like [lib/gallery-handlers.ts](../lib/gallery-handlers.ts).

**Booking modules** (`lib/bookings/`)
- `types.ts` (pure): `Booking`, `BookingStatus`, `TimeWindow`, `BookingEvent`, `BookingAction`, `BookingChanges`, `ManageView`, `BookingSettings`, `MessageTemplate`, currencies, `TURNSTILE_BOOKING_ACTION`.
- `validation.ts` (pure): request and owner-action validation (`validateBookingRequest()`, `validateOwnerAction()`), limits and `bookingDateRange()`, in the same style as [lib/settings-input.ts](../lib/settings-input.ts).
- `transitions.ts` (pure): the status machine, the tour-date rule for complete / no_show, the 24 h cutoff, and `toManageView()`.
- `dates.ts` (pure): Sri Lanka date helpers (`colomboToday()`, `addMonths()`, `tourStartMs()`).
- `format.ts` (pure): display helpers (date, guests, length, price, status labels, `waDigits()`).
- `tokens.ts`: manage token generation, format check (`isManageTokenFormat()`) and hashing.
- `repo.ts` (server): D1 queries, the keyset-paged `listBookings()`, the guarded `transition()` batch, `getBookingByManageToken()`, and `addEvent()` (unused until step 5).
- `settings-input.ts` (pure, E1): booking settings validation. `suggest.ts` (pure, E2): `suggestPrice()`, `fillTemplate()` and the placeholder list.
- `migrations/0001_bookings.sql`.

**Shared helpers used by bookings**
- `lib/turnstile.ts` (server), `lib/rate-limit.ts` (server; shared with the login route), `lib/countries.ts`, `lib/encoding.ts` (`b64url` / `unb64url`, also used by [lib/auth.ts](../lib/auth.ts)), `lib/same-origin.ts` (server; cross-site check for admin writes).
- Feature switches ([feature-flags.md](feature-flags.md)): `lib/flags.ts` (pure registry), `lib/features.ts` (server reads), `lib/flags-input.ts`, `app/api/admin/feature-flags/route.ts`, `components/shared/FeaturesProvider.tsx` (`useFeatures()`), `app/admin/_components/FeatureFlagsCard.tsx`.

**Pages, routes and components**
- `app/book/page.tsx`, `components/book/{BookPageHero,BookingForm,BookingPaused}.tsx`, `components/shared/DateCalendar.tsx`, `components/ui/calendar.tsx` (shadcn).
- `app/booking/[token]/page.tsx`, `components/booking/ManageBooking.tsx`.
- `app/api/bookings/route.ts`, `app/api/bookings/manage/route.ts`.
- `app/api/admin/bookings/route.ts`, `app/api/admin/bookings/[id]/route.ts`, `app/api/admin/bookings/[id]/manage-link/route.ts`, `app/api/admin/booking-settings/route.ts`.
- `app/admin/_components/{BookingsTab,BookingCard,BookingDetailModal,BookingSettingsCard}.tsx`.

**Existing files with booking parts**
- `wrangler.jsonc`: `keep_vars: true` (keeps the dashboard's `FEATURE_*` variables); `d1_databases` (`kayak_adventure_db`); a second `ratelimits` entry (`BOOKING_RATE_LIMITER`); `vars.TURNSTILE_SITE_KEY`; and the **`env.staging`** block that repeats all bindings with the staging resources. Run `npx wrangler types` after changing it.
- `lib/types.ts`: `CloudflareEnv` has `kayak_adventure_db`, `BOOKING_RATE_LIMITER`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` and `FEATURE_ONLINE_BOOKING`.
- `lib/content.ts`: the admin-only `booking_settings` KV key (`getBookingSettingsForWrite()` / `saveBookingSettings()`, replacing the planned `SiteSettings.bookingDefaultMessage`), the owner's `feature_flags` key, and `waDigits` from `getContactLinks()`.
- `app/layout.tsx` (wraps the site in `FeaturesProvider`), `app/admin/AdminDashboard.tsx`, `AdminTabs` (Bookings tab and badge), `app/admin/page.tsx` (pending count, deep link, feature state), `SettingsTab` (Website Features and Booking settings cards), `app/admin/login/page.tsx` (`?next=`).
- `components/landing/Hero.tsx` and `components/shared/CTA.tsx`: **Book Now** goes to `/book` as the main button, with a secondary WhatsApp **Contact Us** button beside it. In the Hero, Contact Us is a solid dark button.
- `components/shared/Navbar.tsx`: a **Book Now** pill in the header bar, styled as the main action (brand colour, white text, calendar icon from `md`); desktop and mobile, next to the menu button; shows "Book" below 400 px wide, hidden below 360 px and on `/book` itself; and **Book a Tour** in the full-screen menu. `/book` is a dark-hero page, so the logo starts white there.
- `components/shared/Footer.tsx` (Book Now button in the contact column) and `components/contact/ContactDetails.tsx` (**Book Online** card first in the channels list).
- All of these entry points show only while `FEATURE_ONLINE_BOOKING` is on (`useFeatures()`).
- `app/sitemap.ts` (`/book` while `FEATURE_ONLINE_BOOKING` is on), `app/robots.ts` (disallow `/booking/`).
- `next.config.ts` (`Referrer-Policy: no-referrer` / `X-Robots-Tag` headers on `/booking/*`), `components/shared/Preloader.tsx` (first path segment only). `BookPageHero` takes optional eyebrow/title/text, currently unused.
- `app/api/admin/login/route.ts`: uses `lib/rate-limit.ts`.
- `.github/workflows/pr-preview.yml`: staging migrations, `--env staging` upload, and the staging preview URL pattern. `.github/workflows/deploy.yml`: production migrations before deploy.
- `.dev.vars.example`: Turnstile test keys and `FEATURE_ONLINE_BOOKING=on`.
- Docs: `CLAUDE.md`, `README.md`, [admin-implementation.md](admin-implementation.md), [known-issues.md](known-issues.md), [booking-setup.md](booking-setup.md), [feature-flags.md](feature-flags.md), and this file.

**Not built yet (step 5, emails)**
- `lib/bookings/emails.ts` (pure templates returning `{ subject, html, text }`) and `lib/bookings/notify.ts` (server: sends with `waitUntil`, records `email_sent` / `email_failed` events).
- `wrangler.jsonc` in both environments: a `send_email` binding (`EMAIL`) and the vars `SITE_URL`, `BOOKING_FROM` and `BOOKING_NOTIFY_TO` (or a staging secret for the test address, Q5); then `CloudflareEnv` and `npx wrangler types`.
- The `resend_email` action in `PATCH /api/admin/bookings/<id>` and the admin **Resend** button.
- Probably a `FEATURE_BOOKING_EMAILS` platform switch ([feature-flags.md](feature-flags.md)).

Reuse what exists rather than rewriting: `getEnv()`, `isAuthed()`, `isCrossSite()`, the b64url helpers in `lib/encoding.ts`, `getContactLinks()`, `buildMetadata()`, `getFeatureState()` / `useFeatures()`, the admin `showFeedback` pattern, and `SiteHiddenNotice`-style banners.

---

## 11. Delivery order

One commit per step. Each step runs typecheck and lint, plus `npx -y npm@10 ci --dry-run --ignore-scripts` when dependencies change and a build where needed. Then it's pushed, and the owner tests it before the next step.

| Step | Content | Owner test |
|---|---|---|
| 0 | **This documentation** | Review the docs; confirm or change the defaults (§2) |
| 1 (built 2026-12-05) | Staging environment: `env.staging` (KV, R2, D1, rate limit) and the `pr-preview.yml` change. The D1 binding is declared in both environments; no code uses it yet. | The preview runs on the staging Worker; admin edits don't touch production |
| 2 (built 2026-12-07) | D1 groundwork: binding, migration, `types.ts`, `repo.ts`, `transitions.ts`, CI migration steps | Migrations applied on staging; the site still works |
| 3 (built 2026-12-08) | `/book` form, API, Turnstile, rate limit, success screen with WhatsApp handoff (no emails yet) | Submit valid and invalid requests; rate limit; the row appears in staging D1 |
| 4 (built 2026-12-08) | Admin Bookings tab: list, detail, all actions, delete | Every action, including `409` on a stale status |
| E1 (built 2026-12-08) | Booking settings: suggested prices (adult/child + currency) and message/reason templates in Settings → Booking settings; `booking_settings` KV key; `GET`/`PUT /api/admin/booking-settings` | Save, reload, validation errors; prices/templates not in public page source |
| E2 (built 2026-12-08) | Action form uses them: suggested price pre-filled on confirm (with a "Use" hint), template pickers with placeholders, default message pre-filled | Confirm with and without prices; pick and edit templates |
| E3 (built 2026-12-08) | Inline calendar (shadcn Calendar / `react-day-picker`) on `/book` and in admin Reschedule | Pick dates on a phone; out-of-range days disabled |
| 5 (pending) | Emails: customer and owner templates, resend (waits for the Workers Paid plan) | Real emails to a test address on staging |
| 6 (built 2026-12-10) | Customer manage link: page and cancel; shown on the `/book` success screen (with copy button); to be added to the emails in step 5 | Cancel before and after the 24 h cutoff |
| 7a (built 2026-12-08, brought forward) | Entry points: Book Now buttons (Hero, CTA, Footer), navbar pill and menu link, Contact page card, sitemap | Every entry point opens `/book`; layout on mobile and desktop |
| 7 (built 2026-12-15) | Final docs: this file, [booking-setup.md](booking-setup.md) and `README.md` checked against the code (robots `/booking/` was done in step 6; the default message is covered by E1/E2) | Full end-to-end flow on staging (run by the owner); production checked by the owner after [booking-setup.md B5](booking-setup.md#b5-switch-online-booking-on-production) |
| Later | Separate feature: admin app, push notifications, live updates (§16) | See §16 |

---

## 12. Verification plan

- **Local** (`npm run dev`, local D1, Turnstile test keys, `FEATURE_ONLINE_BOOKING=on`; local email simulation from step 5):
  - form validation (client and server);
  - rate limit;
  - D1 rows and events;
  - all admin actions, including stale-status `409`;
  - manage-link cancel before and after the cutoff;
  - admin **Customer link**: the warning shows first; the new link opens the booking; the old link now gives "not found"; the history shows *New customer link created*;
  - feature switches: platform off (404s, no entry points, no admin tab) and each owner switch off;
  - XSS check: HTML in notes or name shows up escaped in the admin (and in emails, from step 5).
- **Staging preview:** real Turnstile, the full flow end to end, and production KV/R2/D1 left untouched; real emails to the owner's test address from step 5.
- **Production** (after the owner switches booking on, [booking-setup.md B5](booking-setup.md#b5-switch-online-booking-on-production)): the owner makes one real booking, checks the admin (and the emails, from step 5), and cancels it with its manage link. The developer doesn't access production.

---

## 13. Phase 2: WhatsApp Business Platform (outline)

To be planned in detail later. Prerequisites, all done by the owner (see [booking-setup.md](booking-setup.md#phase-2-preparation-whatsapp)):
- A **Meta Business** account (business verification may be required).
- A **Meta developer app** with the WhatsApp product.
- The **existing business number** +94 76 112 2261, either through **coexistence** (keep using the WhatsApp Business app; availability depends on country and account) or by **migrating** it to the platform.
- **Message templates** approved by Meta for business-initiated messages; a **payment method** for message charges; display name approval.

Planned design:
- **Owner alert template:** booking details, **Accept** / **Decline** quick-reply buttons, and a **"Chat with customer"** URL button. Accept needs time and price, so it either opens the admin deep link or asks follow-up questions (to be decided).
- **Customer templates:** received, confirmed, declined, rescheduled, cancelled. Sent only if the customer opts in on the form.
- **Webhook** `app/api/whatsapp/webhook/route.ts`: GET checks the verify token; POST checks the `X-Hub-Signature-256` HMAC (app secret). Button taps go through the same `transition()` logic as the admin.
- `notify()` becomes **channel-based** (email + WhatsApp), so status changes notify through every enabled channel.

---

## 14. Open questions

| # | Question | Needed by |
|---|---|---|
| Q1 | ~~Production URL~~ **Answered 2026-12-05:** `SITE_URL` = `https://kayakadventure.lk` in production; staging uses `https://kayak-adventure-staging.sasanga-dev.workers.dev`. | Step 1 |
| Q2 | ~~Domain DNS in Cloudflare?~~ **Answered 2026-12-05:** yes, and Email Sending is enabled. | Step 5 |
| Q3 | ~~Confirm the defaults~~ **Answered 2026-12-05** (see §2; D-A2 and D-A4 changed). | Step 2 |
| Q4 | ~~Privacy note wording~~ **Answered 2026-12-06:** approved as drafted (§2). The default meeting-point message will be written by the owner in Settings. | Step 3 |
| Q5 | ~~Staging test address~~ **Answered 2026-12-06:** the owner's personal address (not written here, to keep it out of the repo). Step 5 decides whether it goes in `wrangler.jsonc` vars or a staging secret. | Step 5 |

---

## 16. Later: admin app, push notifications and live updates (planned, not built)

Owner's decisions, 2026-12-08. A separate feature, built only after the booking feature (steps 5–7) is finished and only when the owner asks. Four sub-steps, a commit each.

**How push works:** standard **Web Push**, built into browsers. The Worker signs a message with our own **VAPID** keys and sends it, encrypted (`aes128gcm`), to the push service of the owner's browser (Google for Chrome/Android, Apple for Safari/iPhone, Mozilla for Firefox), which delivers it even when the app is closed. Free: no third-party account (Firebase, OneSignal, Pusher), no paid plan, no Durable Objects. iPhone needs the admin installed on the home screen (iOS 16.4+).

1. **"Keep me signed in"**: a login checkbox; ticked = 30-day session, unticked = 8 h as now. `createSession(secret, ttlMs)`; the cookie `maxAge` matches. Sessions are stateless, so logging out doesn't revoke other devices; rotating `AUTH_SECRET` signs out everywhere.
2. **Installable admin app (PWA)**: an admin-only manifest (`start_url`/`scope` `/admin`, standalone, brand colour, icons generated with `next/og`), linked only from `/admin` and `/admin/login`; `public/admin-sw.js` (scope `/admin`) handles push and notification clicks only, **no offline caching**.
3. **Web Push on new bookings** (and customer cancellations):
   - a Workers-compatible library (`@pushforge/builder`, or `web-push-neo`);
   - `VAPID_PUBLIC_KEY` + `VAPID_SUBJECT` vars and a `VAPID_PRIVATE_KEY` secret, in both environments with separate keys (the owner generates and sets them);
   - `migrations/0002_push_subscriptions.sql` (`endpoint` UNIQUE, `p256dh`, `auth`, `label`, `created_at`, `last_success_at`, `failures`), accessed only through `lib/push/repo.ts`;
   - `app/api/admin/push` (list, subscribe, remove, test);
   - `lib/push/send.ts` `notifyOwner()`, called from `POST /api/bookings` via `ctx.waitUntil` so it never delays or fails a booking; expired subscriptions (404/410) are removed;
   - notification: "New booking KA-XXXXXX — Anna · Fri 12 Dec · Sunrise · 2 adults, 1 child", opening `/admin?booking=<id>`;
   - a "Notifications on this device" panel in Settings: enable (on a tap), status, test, device list.
4. **Live updates**: the service worker tells open admin windows when a push arrives and the Bookings tab refetches; fallbacks are refetch on focus/visibility and 60 s polling while visible. The pending count also goes to the page title and the app icon badge.

---

## 15. Change log

| Date | Change |
|---|---|
| 2026-12-15 | Admin **Customer link** (owner's request: send the link to a customer who asks for it): `POST /api/admin/bookings/<id>/manage-link` and `replaceManageToken()` in the repo give a pending or confirmed booking a new token and record a `link_reissued` event; the detail modal warns that the current link stops working before creating it, then shows the new link with a Copy button. Owner's choices: a new link rather than storing links encrypted (nothing secret is stored); Copy only (no WhatsApp share button); a warning before replacing. |
| 2026-12-15 | Booking settings are read strictly (`getBookingSettingsForWrite()`, replacing `getBookingSettings()`): a KV error makes `/admin` show a warning on the Booking settings card with Save off, and `GET /api/admin/booking-settings` returns `500`, so a failed read can't be saved back as empty. The customer cancel API checks the status before the `customerCancel` switch, so finished bookings get `409` instead of `403`. |
| 2026-12-15 | **Step 7: final docs.** Audited this file against the code. Status line updated (booking merged to production but off until [booking-setup.md B5](booking-setup.md#b5-switch-online-booking-on-production); step 5 still pending). Corrected: §3 (emails, `BOOKING_NOTIFY_TO` and local email simulation marked step 5; guarded update uses `INSERT … SELECT … WHERE changes() = 1`; `BOOKING_RATE_LIMITER` and `FEATURE_ONLINE_BOOKING` rows in the environments table); §4 (reschedule requires length and price; complete / no_show only from the tour date; customer cancel needs the `customerCancel` switch; `resend_email` and the email column marked step 5); §5 event `data` examples; §6 (feature-switch `404`/`503` and the body check in the order of checks; the Turnstile field is `turnstileToken`; manage `403` when online cancelling is off, `429`/`500`; admin `404` while booking is off, unknown filter `400`, `DELETE` `404`); §7 (no Resend button or email events yet; `BookingPaused`; Booking settings card only while booking is on); §8 marked not built; §9 (rate-limit keys, cross-site check, `/book` in the sitemap only while booking is on); §10 renamed **Files** and listed as built, with the step 5 files and config under "Not built yet"; §11 step 7 built; §12 step 5 parts marked. |
| 2026-12-11 | State-changing admin requests (including the booking `PATCH`/`DELETE` and booking settings `PUT`) are refused with `403` when `Origin` / `Sec-Fetch-Site` show another site (`lib/same-origin.ts`). |
| 2026-12-11 | Turnstile hardening (§9): siteverify has a 10 s timeout; the token's `action` (`booking`) and `hostname` (the request's host) are checked, except on localhost; the form's script loader retries after a failed load instead of waiting forever. |
| 2026-12-11 | Admin list paging is keyset-based instead of offset (§6): `listBookings({ after })` with `decodeBookingCursor()`; `nextCursor` is now an opaque string. Fixes duplicate or skipped rows on Load more. |
| 2026-12-11 | Feature switches built ([feature-flags.md](feature-flags.md)): booking is gated by the developer's `FEATURE_ONLINE_BOOKING` Worker variable (default off; production launches off and is switched on after the Turnstile secret, [booking-setup.md B5](booking-setup.md)) and by the owner's switches `onlineBooking` (pause) and `customerCancel`. `toManageView()` takes `{ cancelOff, now }`; `ManageView` gains `cancelOff`. |
| 2026-12-10 | Pre-production audit fixes: tighter email check (§9); the customer cancel is also guarded on `updated_at` (`transition(…, expectedUpdatedAt)`), so an owner reschedule between the read and the update gives a `409` instead of cancelling inside the 24 h cutoff. Site-wide security headers in `next.config.ts` (`/booking/*` keeps `no-referrer`). |
| 2026-12-10 | Going to production without emails (owner's decision): customer text no longer promises email only. The /book description and hero, the success screen, the "How it works" step ("We confirm with you") and the manage page's pending text now say WhatsApp or email. |
| 2026-12-10 | Manage page layout (owner's request): the site navbar, hero and full footer are replaced by a slim page-only header (logo, WhatsApp, Facebook; static) and footer (phone, email, copyright); the booking ref is now the page's `<h1>`. Added **Get directions** (pending and confirmed only) to the meeting-point coordinates, now shared as `BUSINESS_GEO` in `lib/seo.ts`. The navbar's `/booking/` dark-hero case was removed; `BookPageHero`'s optional props stay (unused). |
| 2026-12-10 | **Step 6 built** (before step 5, which waits for a paid plan; the emails will carry the same link). `POST /api/bookings` returns `manageUrl` (from the request origin); the `/book` success screen shows it with a copy button. New `/booking/<token>` page and `GET`/`POST /api/bookings/manage` (§6, §7). Decided in implementation, following the design: the page reads D1 server-side (the GET API is kept but unused); the safe subset is the `ManageView` type (no name or contact details); the customer gives no cancel reason; `403` (past cutoff) and `409` also return the current booking; a final status gives `409`; the manage endpoints share `BOOKING_RATE_LIMITER` under `manage:<ip>`. Also: `Referrer-Policy` / `X-Robots-Tag` headers in `next.config.ts`, the preloader no longer prints the full path (it would have shown the token), and `BookPageHero` takes optional text so the manage page reuses it. Bookings made before this step have no retrievable link (only the hash is stored). |
| 2026-12-09 | UI fixes from the owner's review (same branch; the last two aren't booking-specific): the Hero's **Contact Us** is now a solid dark button (the translucent style looked disabled); the navbar **Book Now** pill is styled as the main action (brand colour, white text, calendar icon from `md`); the **Insured Tours (SLIC)** card on the home and About pages has an info badge in its top-right corner and a pointer cursor, so the details popup is discoverable (hover on desktop, tap on phones); the home page's **"Everything you need, included"** amenities are a 2-column grid on phones instead of a sideways-scrolling strip. |
| 2026-12-08 | E3 testing fixes (owner's report): on desktop the calendar left empty space beside it; owner chose a **full-width calendar** (over putting fields next to it). `DateCalendar` now spans the form width: square cells on phones, fixed 48 px tall cells from `sm` up. Admin Bookings tab on phones: the filter chips and Refresh didn't fit on one line ("All" cut off, Refresh off-screen); below `sm` the filter icons are hidden (`SegmentedControl` `hideIconsOnMobile`) and Refresh is icon-only. |
| 2026-12-08 | **E3 built:** `npx shadcn add calendar` (Base UI style) added `components/ui/calendar.tsx` and the `react-day-picker` dependency (v10; it brings `date-fns` itself, so that isn't a direct dependency). Fixed in the generated file: it imported `cn` from a package named `cn` instead of `@/lib/utils`. `button.tsx` was kept (not overwritten). New `components/shared/DateCalendar.tsx`: `YYYY-MM-DD` value ↔ local-noon `Date`, days before/after the booking range disabled, month navigation limited to the range, cells fill the width (min 32 px, ~37 px on a 375 px phone), selected day in brand colour, "Selected: Friday, 12 December 2026" line. Used on `/book` (the form card's padding is a little smaller below 400 px) and in the admin Reschedule form. The group keeps the `book-tourDate` id, so focus-on-error still lands on it. Lock file regenerated with npm 10 (see CI note in CLAUDE.md). |
| 2026-12-08 | **E2 built:** `suggestPrice()` and `fillTemplate()` in `lib/bookings/suggest.ts`; `ActionForm` (`BookingDetailModal.tsx`) gets `bookingSettings` (Dashboard → BookingsTab → modal). Confirm on a booking without a price pre-fills the suggested price and currency; a "Suggested: 2 adults × 5,000 + 1 child × 2,500 = LKR 12,500" line shows under the price with **Use** when the typed amount differs (no suggestion if a needed price isn't set, e.g. children booked but no child price). Confirm on a booking without a message pre-fills the default template. "Use a template…" selects above the message and the reason. Placeholders are filled when picked; an empty value (e.g. no start time yet) leaves its placeholder visible; if the text is untouched since it was filled, changing the time or the reschedule date re-fills it. No server changes. |
| 2026-12-08 | Enhancements before emails (owner's decisions E-D1–E-D5, §2): email waits for a paid plan. Planned E1 (booking settings), E2 (action form uses them), E3 (inline calendar); realtime/push/admin app recorded as a later separate feature (§16). **E1 built:** `BookingSettings` / `MessageTemplate` types in `lib/bookings/types.ts` (not `lib/types.ts`, next to `Currency`), KV key `booking_settings` with `getBookingSettings()` / `saveBookingSettings()` in `lib/content.ts`, `lib/bookings/settings-input.ts`, `GET`/`PUT /api/admin/booking-settings`, `BookingSettingsCard` in the Settings tab, placeholder list in `lib/bookings/suggest.ts`. PUT replaces the whole object, so no strict read-for-write is needed. Replaces the planned Settings `bookingDefaultMessage`. |
| 2026-12-08 | Entry points brought forward from step 7 (owner's request: `/book` could only be reached by typing the URL). Built as step 7a: Book Now + secondary WhatsApp Contact Us in the Hero and CTA; a Book Now pill in the navbar header (desktop and mobile) and Book a Tour in the menu; a Book Now button in the footer; a Book Online card on the Contact page; `/book` in the sitemap. Also fixed: the navbar logo was dark on `/book`'s dark hero. Once merged to prod, `/book` is public before emails (step 5) exist, so the owner checks the admin tab for new requests. |
| 2026-12-08 | Step 4 testing fixes: the **Past** filter now also includes completed / no-show bookings (a tour completed today was missing until the next day); the admin tab highlight re-measures when the pending badge appears or disappears. Owner's choice for step 6: the manage link is also shown on the `/book` success screen (`POST /api/bookings` will return `manageUrl`), not only emailed. |
| 2026-12-08 | Step 4: admin Bookings tab (`app/admin/_components/{BookingsTab,BookingCard,BookingDetailModal}.tsx`), `GET /api/admin/bookings`, `GET`/`PATCH`/`DELETE /api/admin/bookings/[id]`, `listBookings()` in the repo, `validateOwnerAction()`, `lib/bookings/{dates,format}.ts` (shared helpers; date maths moved out of `validation.ts`/`transitions.ts`), `BookingChanges` moved to `types.ts`. Owner's choices: Bookings is the first and default admin tab; filters Pending / Upcoming / Past / All; Completed / No-show only from the tour date; tour length dropdown in 30-minute steps. Differences from the design: the list takes `filter=` instead of `status=&from=&to=` (no date-range filter); paging is offset-based; PATCH takes `expectedStatus` for a clear `409`; reschedule requires time, length and price (prefilled); `resend_email` waits for step 5; the confirm message is not yet prefilled (Settings `bookingDefaultMessage` is step 7). The login page honours `?next=` (admin paths only) so the deep link survives login. |
| 2026-12-08 | Step 3 tested on the staging preview by the owner (valid request saved to staging D1, validation messages, rate limit, WhatsApp handoff). Found while testing: staging secrets must be set with `wrangler versions secret put … --env staging`, followed by a preview re-run ([booking-setup.md B2](booking-setup.md#b2-staging-secrets)). |
| 2026-12-08 | Step 3: `/book` page (`app/book/page.tsx`, `components/book/{BookPageHero,BookingForm}.tsx`), `POST /api/bookings`, `lib/bookings/{validation,tokens}.ts`, `lib/{turnstile,rate-limit,encoding,countries}.ts`. `BOOKING_RATE_LIMITER` (3 per IP per minute, owner's choice) and the `TURNSTILE_SITE_KEY` var added to both environments; `.dev.vars.example` has the Turnstile test keys. Owner's choices: phone/WhatsApp must include the country code (stored as E.164); time windows show names only. Decided in implementation: country is stored as the ISO code; a manage token is generated and hashed for every booking now, but only reaches the customer once emails exist (steps 5–6); `getContactLinks()` now also returns `waDigits` for the prefilled WhatsApp handoff. The login route uses the shared `lib/rate-limit.ts`, and `lib/auth.ts` uses `lib/encoding.ts`. |
| 2026-12-07 | Step 2: `migrations/0001_bookings.sql`, `lib/bookings/{types,transitions,repo}.ts`, `kayak_adventure_db` in `CloudflareEnv`, and migration steps in `pr-preview.yml` (staging) and `deploy.yml` (production), both before the upload/deploy. Differences from the design: event `type`/`actor` are validated in code rather than with `CHECK` (§5); the guarded update's event insert uses `INSERT … SELECT … WHERE changes() = 1` in the same batch (verified locally: a stale update writes no event; deleting a booking cascades to its events); the paged list query (`GET /api/admin/bookings`) is left for step 4, where its filters are built; manage-token hashing (`tokens.ts`) comes with step 3, and `createBooking()` takes the hash as an argument. |
| 2026-12-06 | Privacy note approved. `hello@` forwarding (A7) is working. Staging test address provided (Q5). CI token has D1 Edit. All open questions answered. |
| 2026-12-05 | Step 1: staging environment added. The D1 binding is named `kayak_adventure_db` (matching the existing naming style) instead of `DB`. Resource IDs recorded in §3. Staging uses the same binding names as production. |
| 2026-12-05 | Owner confirmed the defaults. D-A2 is now LKR by default, with USD/AUD/RUB selectable on confirm. D-A4 is now 6 months ahead. Reply-To and owner alerts use `hello@kayakadventure.lk`, forwarded via Email Routing. `SITE_URL` = `https://kayakadventure.lk`. Privacy note drafted. |
| 2026-12-03 | Initial design (Phase 1 + Phase 2 outline). |
