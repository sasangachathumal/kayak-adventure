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
The GitHub secret `CLOUDFLARE_API_TOKEN` must be able to deploy Workers and apply D1 migrations. You can't read a GitHub secret's value, and Cloudflare lists tokens in two places, so the easiest fix is a new token:
1. In Cloudflare, check **My Profile → API Tokens** and **Manage Account → Account API Tokens** for the old token. It's often named after the "Edit Cloudflare Workers" template.
2. **Create Token** → template **Edit Cloudflare Workers** → add **Account → D1 → Edit** → limit it to your account → create.
3. In GitHub → repo **Settings → Secrets and variables → Actions**, update **`CLOUDFLARE_API_TOKEN`** with the new value.
4. Once the next CI run passes, delete or roll the old token.
- If a later deploy fails with a permission error about email, also add the **Email Sending** permission.

### A7. Forward `hello@kayakadventure.lk` to your inbox (Email Routing)
Booking emails use `hello@kayakadventure.lk` as **Reply-To**, and owner alerts go there too, so it must reach an inbox you read. Cloudflare Email Routing forwards it for free.
1. Cloudflare dashboard → select **kayakadventure.lk** → **Email** → **Email Routing** → **Get started / Enable**.
   - It adds MX and TXT records. ⚠️ If the domain already receives mail through another provider (existing MX records), stop and check first. Enabling Email Routing replaces those MX records.
   - A domain should have **one** SPF (`v=spf1 …`) TXT record. If you see two (one from Email Sending, one from Email Routing), merge them into one record that includes both.
2. **Routing rules → Create address**: custom address `hello`, action **Send to an email**, destination = your personal inbox (e.g. Gmail) → **Save**.
3. Cloudflare emails the destination a **verification link**. Open it and click verify.
4. Test: from another email account, send a message to `hello@kayakadventure.lk`. It should arrive in your inbox.
5. Optional: add `bookings@` the same way, if you'd also like to see bounces or replies sent to the sender address.

> When `wrangler d1 create`, `kv namespace create` or `r2 bucket create` asks whether to add the binding to `wrangler.jsonc`, answer **No**. The developer puts it in the correct environment section.

---

## B. After the staging config is in place (delivery step 1)

### B1. Create the staging Worker once
```bash
npx opennextjs-cloudflare build
npx wrangler deploy --env staging
```
This creates the Worker `kayak-adventure-staging`. After it exists, PR previews upload new versions to it. If a PR preview job ran before this and failed, re-run it.

### B2. Staging secrets
```bash
npx wrangler versions secret put ADMIN_SECRET --env staging        # staging admin password
npx wrangler versions secret put AUTH_SECRET --env staging         # long random string, different from production
npx wrangler versions secret put TURNSTILE_SECRET_KEY --env staging   # the STAGING widget's secret
```
Use **`versions secret put`** for staging. PR previews upload new staging versions without deploying them, so the latest version is never the deployed one, and plain `secret put` fails with *"the latest version of your Worker isn't currently deployed"*. `versions secret put` saves the secret on a new version without deploying.

After changing a staging secret, **re-run the PR preview workflow** (PR → Checks → PR preview → Re-run all jobs). An existing preview keeps the secrets it was uploaded with; only a new upload picks up the change.

### B3. Production Turnstile secret (later, before the booking form reaches production)
```bash
npx wrangler secret put TURNSTILE_SECRET_KEY
```
If it fails with *"the latest version of your Worker isn't currently deployed"*: before step 1, PR previews uploaded versions to the production Worker, so its latest version isn't the deployed one. Run it again after the next production deploy (a merge into `prod`). From step 1 on, previews go to staging, so this doesn't happen again. **Needed before PR #11 (or any branch with step 3) is merged into `prod`:** without it, the production booking form rejects every request ("The security check failed"). Order: merge → production deploy → `secret put` right away. The site now links to `/book` (Book Now buttons, step 7a), so keep the gap short: until the secret is set, visitors who try to book see "The security check failed".

**Update 2026-12-11:** online booking now ships **switched off** in production ([feature-flags.md](feature-flags.md)), so there is no gap: visitors see no Book Now buttons until B5.

### B4. Local development (`.dev.vars`)
Add the Turnstile **test** keys to your local `.dev.vars` (see `.dev.vars.example`). They always pass and work on `localhost`; the real site keys don't:
```
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
```
Then apply the migrations to your local database once: `npx wrangler d1 migrations apply kayak_adventure_db --local`.

### B5. Switch online booking on (production)
**Done by the developer**, not the owner: `FEATURE_ONLINE_BOOKING` is the developer's platform switch ([feature-flags.md](feature-flags.md)). The owner's own on/off switches are in Admin → Settings → **Website Features**. After B3, after the pre-launch items, and after a quick check that the site deployed:
1. Cloudflare dashboard → **Workers & Pages** → **`kayak-adventure`** → **Settings** → **Variables and Secrets** → **Add**: type **Text**, name `FEATURE_ONLINE_BOOKING`, value `on` → **Deploy**.
2. Make one real test booking, check it in the admin Bookings tab, then cancel it with its manage link.
3. Fill in Admin → Settings → **Booking settings** (prices and templates).

To take the whole feature off again, set the value to `off` and deploy. Nothing is deleted. To only *pause* new requests, use the owner's switch in Admin → Settings → **Website Features** instead.

Staging works the same way on **`kayak-adventure-staging`** (done 2026-12-11; PR previews keep the variable). After changing a staging variable, re-run the PR preview workflow. Don't copy `FEATURE_*` into `wrangler.jsonc`, even though the dashboard suggests it; `keep_vars` keeps it.

---

## C. Decisions and wording to confirm

See [booking-feature.md §2](booking-feature.md#defaults-confirmed-by-the-owner-2026-12-05) for the details. Confirmed 2026-12-05:
- [x] D-A1: Reschedule is an action and the booking stays Confirmed.
- [x] D-A2: price in **LKR by default**; the owner can switch to USD, AUD or RUB when confirming.
- [x] D-A3: group size 1–40 people, with a guide note above 12.
- [x] D-A4: bookings from today to **6 months** ahead (Sri Lanka time).
- [x] D-A5: customer can cancel until 24 h before the tour.
- [x] D-A6: sender `bookings@kayakadventure.lk`; Reply-To and owner alerts go to `hello@kayakadventure.lk` (forwarding: [A7](#a7-forward-hellokayakadventurelk-to-your-inbox-email-routing)).
- [x] D-A7: no login-free action links in emails.
- [x] Privacy note wording: approved as drafted, 2026-12-06 ([booking-feature.md §2](booking-feature.md#defaults-confirmed-by-the-owner-2026-12-05)).
- [x] Default meeting-point / confirmation message: the owner writes it later in Settings.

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
| Production URL (`SITE_URL`) | `https://kayakadventure.lk` |
| Domain DNS in Cloudflare (yes/no) | yes (2026-12-05) |
| Email Sending enabled for `kayakadventure.lk` (yes/no) | yes (2026-12-05) |
| Owner alert email (`BOOKING_NOTIFY_TO`, production) | `hello@kayakadventure.lk` (forwarded, see A7) |
| Staging test email (`BOOKING_NOTIFY_TO`, staging) | provided 2026-12-06 (owner's personal address, kept out of this file) |
| `hello@` forwarding set up (A7) | done, tested (2026-12-06) |
| Staging Worker + secrets (B1, B2) | done (2026-12-05) |
| Production `TURNSTILE_SECRET_KEY` (B3) | done (2026-12-11) |
| `FEATURE_ONLINE_BOOKING` on in production (B5) | *pending, after the pre-launch items* |
| D1 `kayak-adventure-db` database_id | `dfb890c4-8d91-49ea-a2af-ef2152b63bff` |
| D1 `kayak-adventure-db-staging` database_id | `7f8f94c6-4ca9-42ce-beda-1dacc39635a2` |
| KV staging id | `d99f6cfd3c564e4cb336f6327cebccc1` |
| R2 staging bucket | `kayak-adventure-gallery-staging` |
| Turnstile site key (production) | `0x4AAAAAAGgAafhYBgAjACzd` |
| Turnstile site key (staging) | `0x4AAAAAAGgAmYljT9yg2cbK` |
| CI token has D1 Edit (yes/no) | yes (2026-12-05) |

These IDs and site keys aren't secrets; they're in `wrangler.jsonc` anyway. Never put **secret** keys or passwords here.

**Local development** needs no Cloudflare setup. It uses Cloudflare's Turnstile **test keys** in `.dev.vars` (site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`, which always pass), `FEATURE_ONLINE_BOOKING=on` in `.dev.vars` (see `.dev.vars.example`) and a local D1; local email simulation comes with the emails (delivery step 5).
