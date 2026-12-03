# Booking feature: owner setup checklist

Things the **owner** does in Cloudflare and other services for the booking feature. The developer never touches production. Design: [booking-feature.md](booking-feature.md).

Run the `npx wrangler …` commands from the project folder while logged in to the right Cloudflare account (`npx wrangler whoami` shows which). When a step gives you an ID or key, add it to [What to send back](#what-to-send-back).

---

## A. Before development starts

### A1. Domain and production URL
1. Cloudflare dashboard → **Websites**: is **`kayakadventure.lk`** listed and **Active**?
   - **If not:** **Add a domain** → choose the Free plan → change the nameservers at your `.lk` registrar to the two Cloudflare nameservers shown → wait until it's Active. Copy any existing DNS records (website, mail) first, so nothing breaks.
2. Note the URL the live site is served on: a custom domain (e.g. `https://kayakadventure.lk`) or `https://kayak-adventure.<subdomain>.workers.dev`. This becomes `SITE_URL`, used for links in emails.

### A2. Email Sending (for booking emails)
Requires A1 (domain DNS in Cloudflare).
```bash
npx wrangler email sending enable kayakadventure.lk
npx wrangler email sending list        # kayakadventure.lk should be listed
```
You can also use the dashboard: **Email Service → Email Sending → onboard domain**. This adds the SPF/DKIM DNS records.
- Recommended: add a **DMARC** record if none exists. DNS → Add record → `TXT`, name `_dmarc`, value `v=DMARC1; p=none; rua=mailto:hello@kayakadventure.lk`.
- Sender address in the design: `bookings@kayakadventure.lk`. It only sends; replies go to the Settings email through Reply-To.

### A3. D1 databases (production + staging)
```bash
npx wrangler d1 create kayak-adventure-db
npx wrangler d1 create kayak-adventure-db-staging
```
Each command prints a `database_id`. Send both.

### A4. Staging KV namespace and R2 bucket
```bash
npx wrangler kv namespace create kayak_CMS_KV_staging
npx wrangler r2 bucket create kayak-adventure-gallery-staging
```
Send the KV namespace `id`.

### A5. Turnstile widgets (bot protection on the booking form)
Dashboard → **Turnstile → Add widget**, mode **Managed**:
1. **Production widget:** hostname = the production domain from A1.
2. **Staging widget:** hostname = `sasanga-dev.workers.dev`. Check in the widget's hostname settings that preview subdomains such as `<branch>-kayak-adventure-staging.sasanga-dev.workers.dev` are covered.

Send both **site keys**. Keep both **secret keys** for step B1. Don't paste secret keys into chat or files.

### A6. CI API token permission
The GitHub secret `CLOUDFLARE_API_TOKEN` must be able to apply D1 migrations:
- Dashboard → **My Profile → API Tokens** → edit that token → add **Account → D1 → Edit**.
- If a later deploy fails with a permission error about email, also add the **Email Sending** permission.

---

## B. After the staging config is committed (delivery step 1)

### B1. Secrets
```bash
# staging Worker
npx wrangler secret put ADMIN_SECRET --env staging        # staging admin password
npx wrangler secret put AUTH_SECRET --env staging         # long random string
npx wrangler secret put TURNSTILE_SECRET_KEY --env staging

# production Worker
npx wrangler secret put TURNSTILE_SECRET_KEY
```
Use a **different** `AUTH_SECRET` for staging than for production.

### B2. Create the staging Worker once
```bash
npx opennextjs-cloudflare build
npx wrangler deploy --env staging
```
After this, PR previews upload new versions to the staging Worker.

---

## C. Decisions and wording to confirm

See [booking-feature.md §2](booking-feature.md#assumed-defaults-to-be-confirmed-by-the-owner) for the details.
- [ ] D-A1: Reschedule is an action and the booking stays Confirmed.
- [ ] D-A2: price in USD by default, with LKR selectable.
- [ ] D-A3: group size 1–40 people, with a guide note above 12.
- [ ] D-A4: bookings from today to 12 months ahead (Sri Lanka time).
- [ ] D-A5: customer can cancel until 24 h before the tour.
- [ ] D-A6: sender `bookings@kayakadventure.lk`, with Reply-To set to the Settings email. Owner alert address: ________
- [ ] D-A7: no login-free action links in emails.
- [ ] Privacy note wording (under the form).
- [ ] Default meeting-point / confirmation message (editable later in Settings).

---

## Phase 2 preparation (WhatsApp)

Not needed for Phase 1. Start early, because Meta reviews take time.
1. Create a **Meta Business** account at business.facebook.com, and prepare documents for **business verification** (business registration, address, website).
2. At developers.facebook.com, create an **app** and add the **WhatsApp** product.
3. **Business number +94 76 112 2261:**
   - check whether it can use **coexistence**, which keeps the WhatsApp **Business** app working alongside the platform (it must be the Business app, not personal WhatsApp);
   - if it can't, the number must be **migrated** to the platform, and it then can't be used in the phone app.
4. Add a **payment method** in Meta Business settings (template messages are charged).
5. Get the WhatsApp **display name** approved.

---

## What to send back

| Item | Value |
|---|---|
| Production URL (`SITE_URL`) | |
| Domain DNS in Cloudflare (yes/no) | |
| Email Sending enabled for `kayakadventure.lk` (yes/no) | |
| Owner alert email (`BOOKING_NOTIFY_TO`, production) | |
| Staging test email (`BOOKING_NOTIFY_TO`, staging) | |
| D1 `kayak-adventure-db` database_id | |
| D1 `kayak-adventure-db-staging` database_id | |
| KV `kayak_CMS_KV_staging` id | |
| Turnstile site key (production) | |
| Turnstile site key (staging) | |
| CI token has D1 Edit (yes/no) | |

**Local development** needs no Cloudflare setup. It uses Cloudflare's Turnstile **test keys** in `.dev.vars` (site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`, which always pass), a local D1 and local email simulation.
