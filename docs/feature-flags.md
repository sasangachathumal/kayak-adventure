# Feature flags: candidates and implementation plan

Status: **proposal, not built.** The owner's decisions were recorded on 2026-12-10 (§5). Nothing here is implemented yet; build it only when the owner asks.

## 1. Why feature flags here

The site has two kinds of behaviour that a code deploy shouldn't be needed to change:

- **Operational switches**, which the owner needs. Examples: pause online booking during the monsoon, or turn off a feature that is misbehaving without waiting for a developer.
- **Release gates**, which the developer needs. Code for an unfinished or paid feature (emails, push, WhatsApp) can then be merged to `prod` and stay **dark** until it's ready, instead of being kept on a long-lived branch.

Each flag also acts as a **kill switch**: if a third-party service breaks or starts costing money unexpectedly, the feature can be turned off in seconds.

The site already has three flag-like controls. The design in §4 follows them:
- `settings.announcement.enabled` is an owner on/off switch stored in KV.
- `hidden` on gallery items, testimonials and FAQs hides individual items.
- If `TURNSTILE_SECRET_KEY` is missing, booking requests are rejected. This is an environment-level gate.

---

## 2. Features that should have a flag

Priority: **High** = build with the flag system; **Medium** = add when the feature ships; **Low** = optional.

| # | Feature | Flag key (proposed) | Kind | Default if unset or KV fails | Priority |
|---|---|---|---|---|---|
| F1 | Online booking (`/book` form, `POST /api/bookings`, Book Now entry points) | `onlineBooking` | Operational | **on** | High |
| F2 | Customer online cancel on the manage link (`/booking/<token>`, `POST /api/bookings/manage`) | `customerCancel` | Operational | **on** | Medium |
| F3 | Booking emails (delivery step 5): customer emails and owner alerts | `bookingEmails` | Release + kill switch | **off** | High |
| F4 | Admin push notifications and live updates (§16 of booking-feature.md, E4) | `adminPush` | Release + kill switch | **off** | Medium |
| F5 | WhatsApp Business Platform messages (booking Phase 2) | `whatsappMessages` | Release + kill switch | **off** | High, when Phase 2 starts |
| F6 | Page preloader animation (`components/shared/Preloader.tsx`) | `preloader` | Operational | **on** | Low |

### F1: Online booking (`onlineBooking`)
**Why:**
- **Seasons and availability.** The lagoon tours depend on weather. During the monsoon, or when the owner is away or fully booked, they need to stop new requests without a deploy.
- **Incidents.** A spam wave, a Turnstile outage or a D1 problem can be met by switching to WhatsApp-only in seconds.
- **Going live safely.** `/book` is public as soon as this branch is merged, before emails exist (step 5). With the flag, the owner chooses when online booking actually opens in production.

**When off:**
- `POST /api/bookings` returns `503` with "Online booking is paused, please message us on WhatsApp". The server must enforce this, not just the UI.
- `/book` shows a "paused" card with the WhatsApp button instead of the form.
- The Book Now entry points (Hero, CTA, navbar pill and menu link, Footer, Contact page card) **stay as they are** and lead to `/book`, which shows the paused card (owner's decision, 2026-12-10). `/book` stays in the sitemap.
- Existing bookings, the admin tab and manage links keep working.

### F2: Customer online cancel (`customerCancel`)
**Why:**
- The owner may want cancellations to go through a conversation, for example in peak season or if the policy changes.
- It's also a kill switch if the cancel link is abused, for example a link forwarded in a group chat.

**When off:**
- The manage page still shows the status and details, with "To cancel, message us on WhatsApp".
- The API returns `403`.
- The 24-hour cutoff itself is a **setting**, not a flag. If it ever needs to change, it belongs in the Booking settings card.

### F3: Booking emails (`bookingEmails`)
**Why:**
- Step 5 needs a paid plan and verified sending. With a flag, the email code can be merged and tested on staging while production stays off until the plan is active.
- If Email Sending fails, bounces or hits limits, the owner can turn emails off. Bookings still save, because sending is already planned as best-effort through `waitUntil`.

**Possible split (see Q3):** `bookingEmailsCustomer` and `bookingEmailsOwner`, so owner alerts can be tested in production first.

### F4: Admin push notifications (`adminPush`)
**Why:**
- It's a release gate for a separate, later feature (E4).
- It's also a kill switch if a push library or browser change causes errors, so `POST /api/bookings` never slows down because of it.

### F5: WhatsApp Business messages (`whatsappMessages`)
**Why:**
- **Meta charges per message**, and the business number may be moved to the platform.
- It must be possible to stop all outgoing WhatsApp messages instantly if costs, template rejections or a webhook problem appear.
- It's also a release gate: Phase 2 depends on Meta approvals that can take weeks.

### F6: Preloader (`preloader`)
**Why:** the full-screen animation delays first paint, which affects Largest Contentful Paint (LCP), a Core Web Vitals score. A switch would let the owner try the site without it and compare PageSpeed results. This is cosmetic, so it's optional.

---

## 3. What should NOT be a flag

| Item | Why not |
|---|---|
| Turnstile check, rate limits, admin login (`isAuthed()`) | Security controls. A switch that turns them off is a way to break the site, and the code already fails safely (e.g. no Turnstile secret means requests are rejected). |
| `noindex` / robots on `/booking/` and `/admin` | Privacy. These must always apply. |
| Announcement bar, hidden gallery items / testimonials / FAQs | Already controlled by content (`announcement.enabled`, `hidden`). A second switch would conflict with them. |
| Suggested prices and message templates (E1/E2) | Already optional by data: if no prices or templates are set, nothing is suggested. |
| Inline calendar (E3) and other shipped UI changes | Already released and tested. Keeping the old date input alive behind a flag adds code without a clear benefit. |
| 24 h cancel cutoff, rate-limit numbers | These are **values**, not on/off switches. Values go in settings or `wrangler.jsonc`, not flags. |

---

## 4. How to implement

### Option A (chosen 2026-12-10): KV-backed flags with an admin "Features" card

This follows the existing CMS pattern (`booking_settings`), costs nothing, and the owner toggles flags in the admin panel they already use.

**Data**
- KV key **`feature_flags`**: `{ [key]: { on: boolean, updatedAt: number } }`.
- Staging and production already have **separate KV namespaces**, so each environment has its own flag values automatically, with no extra configuration. Staging can have `bookingEmails` on while production has it off.

**Code**
- `lib/flags.ts` (pure, so it's safe on the client):
  ```ts
  export const FLAGS = {
    onlineBooking:    { label: 'Online booking',          default: true,  ownerVisible: true  },
    customerCancel:   { label: 'Customers can cancel online', default: true, ownerVisible: true },
    bookingEmails:    { label: 'Booking emails',          default: false, ownerVisible: true  },
    adminPush:        { label: 'Admin push notifications', default: false, ownerVisible: false },
    whatsappMessages: { label: 'WhatsApp messages',       default: false, ownerVisible: false },
    preloader:        { label: 'Page loading animation',  default: true,  ownerVisible: true  },
  } as const;
  export type FlagKey = keyof typeof FLAGS;
  export type Flags = Record<FlagKey, boolean>;
  ```
- `lib/content.ts`:
  - `getFlags(): Promise<Flags>` merges stored values over the defaults. It **never throws**: on a KV error it returns the defaults, which are chosen so that a failure keeps the site working (booking on, paid or unfinished features off).
  - `getFlagsForWrite()` is the strict read.
  - `saveFlags()`.
- `app/api/admin/feature-flags/route.ts`:
  - `GET` and `PUT`, with `isAuthed()` first.
  - Only known keys and booleans are accepted.
  - `updatedAt` is set on the server.
- `app/admin/_components/FeatureFlagsCard.tsx` in the Settings tab:
  - one switch per `ownerVisible` flag, each with a one-line description of what changes when it's off;
  - release flags (`adminPush`, `whatsappMessages`) in a collapsed **Advanced** section, with a warning that these are developer switches (owner's decision, 2026-12-10). The `ownerVisible` field above becomes "main section vs Advanced", not "shown vs hidden".

**Rules**
1. **Enforce on the server.** Every flag is checked in the API route or server component that does the work (e.g. `POST /api/bookings` returns `503`). Hiding a button is only cosmetic.
2. **Read once per request and pass booleans down.** Read on the server, the same way `settings` is passed today. Send the client only the booleans it needs, never the whole object.
3. **Safe defaults per flag** (the table in §2). A missing key or a KV failure must never close booking or turn on a paid feature.
4. **Propagation:** KV is eventually consistent, so a change can take up to about 60 seconds to reach every location. The admin card says "changes apply within a minute".
5. **Lifecycle:** once a release flag has been on in production and is stable, remove the check from the code, deploy, then delete the key. Track this in the table in §2 (add a "Remove after" column when a flag ships).
6. **Docs:** document each flag's off-behaviour in this file and in the feature's own doc (e.g. booking-feature.md).

**Cost:** one extra KV read on pages and routes that check flags. It can run in parallel with the existing `getSiteSettings()` read (`Promise.all`), so it doesn't slow the page.

### Option B (considered, not chosen): Cloudflare Flagship (Cloudflare's feature-flag service)

- **How it would work:**
  - a `flagship` binding in `wrangler.jsonc` (`{ "binding": "FLAGS", "app_id": "<APP_ID>" }`), in **both** environments;
  - code reads flags with `env.FLAGS.getBooleanValue("onlineBooking", true)`;
  - flags are toggled in the Cloudflare dashboard (Compute > Flagship) or with `wrangler flagship flags enable|disable`.
- **Pros:**
  - a per-flag change log (audit history);
  - percentage rollouts and targeting rules;
  - changes propagate in up to 30 seconds;
  - unknown flags fall back to the default in code.
- **Cons for this site:**
  - The owner would toggle flags in the Cloudflare dashboard, not in the admin panel. The project rule is that the owner runs Cloudflare changes and the developer doesn't touch production, so every toggle would be an owner dashboard task.
  - The docs pages I read (2026-12-10) give **no pricing or plan information**. Check this before choosing it.
  - Local dev starts with an empty flag store (`wrangler flagship flags pull` is needed). Emulation through `npm run dev` (OpenNext + `initOpenNextCloudflareForDev`) is unverified.
  - Targeting and percentage rollouts have little use on a single-owner site without user accounts.
- **When it would make sense:** if the site later needs gradual rollouts or A/B tests, for example a new booking form shown to 20% of visitors.

### Option C (considered, not chosen): `wrangler.jsonc` vars per environment

For example, `"FEATURE_BOOKING_EMAILS": "on"` in `env.staging.vars` only.
- **Pros:** simple; no KV read.
- **Cons:** changing a value needs a **deploy**, so it isn't a kill switch, and the owner can't use it.
- **Use for:** only a value that must differ per environment and never changes at runtime. None of the candidates above needs this.

**Decision:** Option A. If a release gate ever needs a different default per environment, add a single optional `FLAG_DEFAULTS` var (Option C) that Option A reads before its built-in defaults, rather than a second system.

---

## 5. Decisions

| # | Question | Decision (owner, 2026-12-10) |
|---|---|---|
| Q1 | Which flags to build first? | **Report only for now**; nothing is built. Suggested order when the owner asks: the flag system + `onlineBooking` first (it protects the production launch of `/book`), `bookingEmails` with step 5, the others when their features ship. |
| Q2 | When online booking is off, what happens to the Book Now buttons? | **They stay** and lead to `/book`, which shows "Online booking is paused, message us on WhatsApp". |
| Q3 | Split booking emails into customer / owner flags? | **Open**: decide together with step 5. |
| Q4 | Should release flags (push, WhatsApp) appear in the owner's admin panel? | **Yes, under a collapsed "Advanced" section** with a warning. |
| Q5 | Implementation | **Option A**: KV-backed flags and an admin Features card. |

---

## 6. Change log

| Date | Change |
|---|---|
| 2026-12-10 | Proposal: feature candidates, non-candidates, implementation options. Not built. |
| 2026-12-10 | Owner's decisions (§5): report only for now; Option A (KV + admin Features card); Book Now buttons stay and `/book` shows a paused card; release flags under "Advanced". Email split still open (step 5). |
