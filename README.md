# Kayak Adventure

Website and content admin for **Kayak Adventure**, guided kayak tours on Rathgama Lagoon, Sri Lanka.

- **Public site:** home, about, gallery, contact, and online booking requests (`/book`, with a customer manage link at `/booking/<token>`) when the booking feature is switched on.
- **Admin (`/admin`):** password-protected CMS for the gallery, the home-page featured gallery, testimonials, FAQs, and site settings (announcement bar, contact details, pricing notice), plus the owner's Website Features switches and, when booking is on, a Bookings tab and Booking settings.

Built with Next.js 16 (App Router), React 19, TypeScript, and Tailwind CSS v4. It runs on **Cloudflare Workers** via [OpenNext](https://opennext.js.org/cloudflare), uses **Workers KV** for content, **R2** for images and videos, and **D1** for bookings.

## Getting started

Requirements: Node.js 22+, npm, a Cloudflare account with access to the project's KV namespace and R2 bucket (needed only for remote checks and deploys).

```bash
npm install
cp .dev.vars.example .dev.vars   # then set ADMIN_SECRET and AUTH_SECRET
npm run dev
```

`.dev.vars.example` also has the Turnstile test keys for the `/book` form and `FEATURE_ONLINE_BOOKING=on`. Apply the D1 migrations to the local database once before using bookings (see [D1 migrations](#d1-migrations)).

Open <http://localhost:3000>. The admin panel is at <http://localhost:3000/admin>; log in with your local `ADMIN_SECRET`.

Generate an `AUTH_SECRET` with `openssl rand -base64 32`.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Next.js dev server with emulated Cloudflare bindings |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm run preview` | Build with OpenNext and run in the local Workers runtime |
| `npm run deploy` | Build and deploy to Cloudflare (CI normally does this) |
| `npm run check-config-local` | Round-trip test of local KV and R2 bindings |
| `npm run check-config-remote` | Round-trip test of production KV and R2, plus a list of secret names |

## Project structure

```text
app/
  (pages)            page.tsx, about/, gallery/, contact/, book/, booking/[token]/
  admin/             CMS dashboard (client) + login
  api/admin/*        protected routes (gallery, featured-gallery, testimonials, faqs, settings, feature-flags,
                     bookings, booking-settings, login, logout)
  api/bookings/      public booking request + manage link (view / cancel)
  api/media/[...key] serves R2 files (supports range requests for video)
components/
  landing/ about/ gallery/ contact/   page sections
  book/ booking/     /book form and the customer manage page
  shared/            Navbar, Footer, CTA, Section, Reveal, FeaturesProvider, ...
  ui/                shadcn components on Base UI
lib/
  content.ts         KV reads/writes and default content
  auth.ts            signed session cookie
  cf.ts              Cloudflare bindings accessor
  seo.ts             metadata and JSON-LD helpers
  watermark.ts       client-side image watermarking
  types.ts           shared types
  flags.ts features.ts   feature switches (docs/feature-flags.md)
  turnstile.ts rate-limit.ts same-origin.ts   form, rate-limit and cross-site checks
  bookings/          booking types, validation, status machine, D1 repo, helpers
migrations/          D1 schema migrations
```

## Cloudflare configuration

Bindings are defined in [`wrangler.jsonc`](wrangler.jsonc), for two environments:
- **Production** at the top level (Worker `kayak-adventure`).
- **`env.staging`** (Worker `kayak-adventure-staging`), used by PR previews. It has its own resources but the **same binding names**.

| Binding | Type | Use |
|---|---|---|
| `kayak_CMS_KV` | KV namespace | Content (gallery lists, testimonials, FAQs, settings) |
| `kayak_adventure_gallery` | R2 bucket | Uploaded images, videos, avatars |
| `kayak_adventure_db` | D1 database | Bookings (see [docs/booking-feature.md](docs/booking-feature.md)) |
| `LOGIN_RATE_LIMITER` | Rate limiter | Admin login: 5 attempts per IP per minute |
| `BOOKING_RATE_LIMITER` | Rate limiter | Booking requests: 3 per IP per minute |
| `TURNSTILE_SITE_KEY` | Var | Public Turnstile key for the `/book` form (different per environment) |
| `FEATURE_ONLINE_BOOKING` | Var (Cloudflare dashboard only) | Turns the booking feature on (`on`) or off; missing = off. Set per Worker in the dashboard, **never** in `wrangler.jsonc` (`keep_vars` keeps it across deploys). See [docs/feature-flags.md](docs/feature-flags.md) |

Secrets are set per Worker. For **staging**, use `npx wrangler versions secret put <NAME> --env staging` (previews leave the latest staging version undeployed, so plain `secret put` fails), then re-run the PR preview so it picks up the change. Production:

```bash
npx wrangler secret put ADMIN_SECRET          # admin login password
npx wrangler secret put AUTH_SECRET           # session signing key (rotating it logs everyone out)
npx wrangler secret put TURNSTILE_SECRET_KEY  # Turnstile secret for the booking form
```

Bindings aren't inherited by environments, so add each new binding to both. Then run `npx wrangler types` to regenerate `worker-configuration.d.ts`.

### D1 migrations

The schema lives in [`migrations/`](migrations) (`0001_bookings.sql`, …). CI applies new migrations before the code goes live: `pr-preview.yml` to the staging database, `deploy.yml` to production. Keep migrations **additive** (never drop or rename a column the running code still uses), because the old code keeps running until the deploy finishes.

```bash
npx wrangler d1 migrations apply kayak_adventure_db --local   # local database used by npm run dev
npx wrangler d1 migrations list kayak_adventure_db --remote --env staging   # what staging has applied
```

## Deployment

| Event | Workflow | Result |
|---|---|---|
| PR into `prod` | `pr-checks.yml` | Lint, type check, build |
| PR into `prod` | `pr-preview.yml` | Staging D1 migrations, then a preview version on the **staging** Worker (staging data), with the link posted on the PR |
| Push to `prod` | `deploy.yml` | Production D1 migrations, then the production deploy |

CI needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

## Further docs

- [`CLAUDE.md`](CLAUDE.md): architecture, conventions, and gotchas (written for AI coding assistants, but useful for anyone)
- [`docs/known-issues.md`](docs/known-issues.md): open bugs and improvement backlog
- [`docs/admin-implementation.md`](docs/admin-implementation.md): admin panel guide (Cloudflare setup, data model, API routes, test checklist)
- [`docs/booking-feature.md`](docs/booking-feature.md): booking feature design and status; [`docs/booking-setup.md`](docs/booking-setup.md): owner's Cloudflare setup for bookings
- [`docs/feature-flags.md`](docs/feature-flags.md): feature switches (developer's `FEATURE_*` variables and the owner's admin switches)
