# Kayak Adventure

Marketing site + owner-facing CMS for a guided kayak tour business on Rathgama Lagoon, Sri Lanka.
Next.js 16 (App Router) + React 19 + TypeScript + Tailwind v4, deployed to **Cloudflare Workers** via `@opennextjs/cloudflare`.

## Working rules

Adapted from `.agents/AGENTS.md` (the rules previously used with OpenAI Codex); type checks are allowed here:

- **No builds** (`npm run build`, `npm run preview`, `opennextjs-cloudflare build`) unless explicitly requested.
- **No browser checks** (browser subagents or automated browser testing) unless explicitly requested.
- **No git commands** (status, diff, commit, etc.) unless explicitly requested.
- **Keep responses brief and direct.** Do what's asked with minimal explanation.

Type checking is allowed: run `npm run typecheck` after TypeScript changes. CI also runs lint, type check and build on every PR into `prod`.

### Documentation rule (required)

The docs must always describe the application as it is. Every change that alters behaviour, UI/UX, an API, data, setup or configuration updates the matching docs **in the same branch**, before the work is reported as done. Code without its doc update is unfinished.

| Change | Update |
|---|---|
| Admin/CMS behaviour, admin API, public page behaviour, test checklist | [docs/admin-implementation.md](docs/admin-implementation.md) |
| Anything booking-related | [docs/booking-feature.md](docs/booking-feature.md) (the section **and** its change log) |
| Owner's Cloudflare/Meta steps | [docs/booking-setup.md](docs/booking-setup.md) |
| Feature flags | [docs/feature-flags.md](docs/feature-flags.md) (and its change log) |
| Bug or hardening item fixed or found | [docs/known-issues.md](docs/known-issues.md) |
| Architecture, conventions, gotchas, commands | this file |

- Write what the code does now, not a history; history goes in change logs. Use absolute dates.
- Before reporting work done, check the branch's diff against `prod` for undocumented changes (read-only `git diff` / `git log` are allowed for this).
- For changes touching several areas, or when unsure whether docs are complete, run the **`docs-keeper`** subagent ([.claude/agents/docs-keeper.md](.claude/agents/docs-keeper.md)) on the branch and review its edits.

## Commands

```bash
npm run dev                  # next dev (Cloudflare bindings emulated via initOpenNextCloudflareForDev)
npm run lint                 # eslint (next core-web-vitals + typescript)
npm run typecheck            # tsc --noEmit
npm run preview              # OpenNext build + local Workers preview (closest to prod)
npm run deploy               # build + deploy — normally done by CI, not by hand
npx wrangler types           # regenerate worker-configuration.d.ts after editing wrangler.jsonc
npm run check-config-local   # KV/R2 round-trip against local bindings
npx wrangler d1 migrations apply kayak_adventure_db --local   # apply migrations/*.sql to the local D1 used by npm run dev
```

Local secrets live in `.dev.vars` (copy `.dev.vars.example`): `ADMIN_SECRET` (login password), `AUTH_SECRET` (cookie signing key), and the Turnstile **test** keys (`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`) for the `/book` form.
There is no test suite.

## Architecture

```text
Public pages (Server Components, force-dynamic)  ──read──▶  lib/content.ts ──▶ KV  (kayak_CMS_KV)
Admin UI (client, app/admin)  ──fetch──▶  /api/admin/*  ──write──▶ lib/content.ts ──▶ KV
                                                         └─files──▶ R2 (kayak_adventure_gallery)
<img>/<video> src="/api/media/<r2-key>"  ──▶  app/api/media/[...key]  ──▶ R2 (range-aware)
```

- **Bindings**: accessed only through `getEnv()` in [lib/cf.ts](lib/cf.ts). Types in [lib/types.ts](lib/types.ts) (`CloudflareEnv`). Binding names are `kayak_CMS_KV`, `kayak_adventure_gallery`, `LOGIN_RATE_LIMITER` (login rate limit), `BOOKING_RATE_LIMITER` (booking requests) and `kayak_adventure_db` (D1, bookings); var `TURNSTILE_SITE_KEY`, secret `TURNSTILE_SECRET_KEY`. Shared per-IP limiting lives in `lib/rate-limit.ts` — not the names used in the old implementation doc.
- **Content store**: [lib/content.ts](lib/content.ts). Each content type is one JSON array/object under a single KV key: `gallery`, `featured_gallery`, `testimonials`, `faqs`, `settings`, plus the admin-only `booking_settings` (suggested prices and message templates; never pass it to public pages). Two kinds of reads: rendering reads (`getGallery`, `getFeaturedGallery`, `getTestimonialsForSite`, `getFAQs`, `getSiteSettings`) never throw and fall back to `[]` / `null` / `DEFAULT_FAQS` / `DEFAULT_SETTINGS`; **admin write routes must use the strict `*ForWrite()` reads**, which throw on KV errors so a failed read can't be saved back as an empty list. A stored `null` means "never saved"; a stored `[]` is a deliberate empty list.
- **Auth**: [lib/auth.ts](lib/auth.ts). Single password → HMAC-signed `ka_session` cookie (8h). Every protected route and `app/admin/page.tsx` must call `isAuthed()` first; state-changing admin handlers then call `isCrossSite(req)` ([lib/same-origin.ts](lib/same-origin.ts)) → `403`.
- **Admin API pattern** (`app/api/admin/<resource>/route.ts`): `POST` create · `PUT` partial update by `id` · `DELETE` by `{ id }` · `PATCH` reorder by `{ orderedIds }`. Each is read-whole-list → mutate → write-whole-list. Responses are `{ ok: true, ... }` or `{ error }` with a status code. The gallery and featured-gallery routes are thin wrappers around `createGalleryHandlers()` in [lib/gallery-handlers.ts](lib/gallery-handlers.ts) (server-only); change shared gallery behaviour there.
- **Media**: uploads go to R2 under `gallery/`, `featured-gallery/`, `avatars/`. Images are watermarked client-side ([lib/watermark.ts](lib/watermark.ts)) and converted to WebP before upload; videos are not. Allowed upload MIME types live in [lib/media-types.ts](lib/media-types.ts) (server validation, the avatar pickers' `accept` attribute, and the types `/api/media` serves inline).
- **Admin UI**: [app/admin/AdminDashboard.tsx](app/admin/AdminDashboard.tsx) holds all list state and passes `setX` + `showFeedback` into tab components in `app/admin/_components/`. Updates are optimistic.
- **SEO**: [lib/seo.ts](lib/seo.ts) — `DEFAULT_SEO`, `buildMetadata(overrides)` for per-page metadata, JSON-LD helpers. Every public page exports `metadata = buildMetadata({...})`.

## Conventions

- Path alias `@/*` → repo root. Use `cn()` from `@/lib/utils` for class merging.
- UI primitives in `components/ui/` are shadcn (`base-luma` style) on **Base UI** (`@base-ui/react`). The Radix → Base UI migration is complete: there are no Radix imports or dependencies. Add new primitives with `npx shadcn add <component>`, which installs the Base UI version. Never add `radix-ui` / `@radix-ui/*` packages.
- If you have to adapt Radix-based shadcn code (old docs, other projects), read and follow [.agents/skills/migrate-radix-to-base/SKILL.md](.agents/skills/migrate-radix-to-base/SKILL.md) and its reference files. That skill was installed for Codex, and Claude Code doesn't load it automatically.
- Feature components are grouped by page: `components/{landing,about,gallery,contact}`; cross-page pieces in `components/shared` (`Section` = standard max-width container, `Reveal` = scroll-in animations, `Navbar`/`Footer`/`CTA` take `settings`).
- Brand colour tokens in `app/globals.css`: `brand` (#00b2d6), `brand-hover`, `brand-light`. Fonts: `font-sans` (Inter), `font-serif` (Playfair Display), `font-logo` (Permanent Marker).
- Public pages fetch `getSiteSettings()` and pass `settings` down; use `getContactLinks(settings)` for WhatsApp/tel/mailto URLs rather than hard-coding contact details.
- New CMS-managed content: add type to `lib/types.ts` → key + get/save in `lib/content.ts` → route in `app/api/admin/` following the pattern above → tab in `app/admin/_components/` → wire into `AdminDashboard` + `AdminTabs`.
- `next.config.ts` sets `images.unoptimized: true` (no Next image optimiser on Workers).

## Gotchas

- `lib/content.ts` is imported by **client** components (e.g. `Hero` uses `getContactLinks`). Don't add `import 'server-only'` there; move pure helpers out first if that's ever needed.
- KV is eventually consistent and admin writes are read-modify-write, so rapid successive edits can lose data. Don't store anything transactional (e.g. bookings) this way — prefer D1 or a Durable Object.
- Home-page section rules (`app/page.tsx`, visibility predicates in `lib/visibility.ts`, shared with the admin "hidden on the website" notices): FAQs and testimonials show built-in content when never saved or KV fails, and are **left off the page** when the saved list has nothing visible. The featured gallery is never hidden: its carousel always pads with built-in photos.
- Deletes update the KV list first, then remove the R2 file best-effort (`lib/r2.ts`).
- `/api/media/*` serves any R2 key; `hidden` only filters listings. Types outside the allowlist are served as downloads (`application/octet-stream`), always with `nosniff`.
- Run anything needing real bindings through `npm run dev` / `npm run preview`, not plain `node`.
- **Two environments** in `wrangler.jsonc`: production at the top level (Worker `kayak-adventure`), and `env.staging` (Worker `kayak-adventure-staging`, with its own KV, R2 and D1). Bindings aren't inherited, so **add every new binding to both**, using the same binding name. Run `npx wrangler types` afterwards. PR previews deploy to staging; production deploys only from `prod`.
- **Feature switches** (`FEATURE_*`, e.g. `FEATURE_ONLINE_BOOKING`) are Worker variables set in the Cloudflare dashboard, not in `wrangler.jsonc`. `keep_vars: true` keeps them across deploys, and a value in `vars` would override them, so never add them there. A missing value means off. Enforce flags on the server (`lib/features.ts`); client components get platform booleans from `useFeatures()`.
- **D1 migrations** (`migrations/*.sql`) are applied by CI *before* the new code deploys (staging in `pr-preview.yml`, production in `deploy.yml`), so keep them additive: never drop or rename a column the running code still uses. Bookings D1 access goes only through [lib/bookings/repo.ts](lib/bookings/repo.ts); status changes go through its guarded `transition()`.
- CI runs Node 22 / npm 10 with `npm ci`; a lock file written by a newer local npm can fail there. After dependency changes, check with `npx -y npm@10 ci --dry-run --ignore-scripts`.

## Branches & deploy

- `prod` → production deploy (`.github/workflows/deploy.yml`). PRs into `prod` run lint + typecheck + build and publish a preview on the **staging** Worker at `https://<branch-alias>-kayak-adventure-staging.sasanga-dev.workers.dev` (staging data, not production).
- `prod` is the default branch on GitHub. `dev` is the integration branch; `trunk` is an old branch that lags `prod`.
- Open PRs with `prod` as the base from the start. Changing the base afterwards only sends an `edited` event, which the PR workflows ignore; close and reopen the PR (or push a commit) to trigger them.
- Feature branches: `feature/<name>`. Commit style: Conventional Commits (`feat(scope): ...`, `fix(...)`, `chore(...)`).

## More context

- [docs/known-issues.md](docs/known-issues.md) — open bugs, security hardening and SEO placeholders to fix.
- [docs/admin-implementation.md](docs/admin-implementation.md) — admin/CMS guide: Cloudflare setup, data model, API routes, test checklist, design constraints. Update it when admin behaviour changes.
- [docs/booking-feature.md](docs/booking-feature.md) — **booking feature design and source of truth** (decisions, status machine, D1 schema, API contracts, emails, staging, delivery steps, Phase 2 WhatsApp). Read it before any booking work; update it (and its change log) whenever the implementation differs. Build only the delivery step the user asks for.
- [docs/booking-setup.md](docs/booking-setup.md) — owner's Cloudflare/Meta setup checklist for bookings (the owner runs these; never run them against production yourself).
- [docs/feature-flags.md](docs/feature-flags.md) — feature flags in two layers: the developer's platform switches (`FEATURE_*` Worker variables in the Cloudflare dashboard) and the owner's switches (admin Website Features card, KV `feature_flags`). How to add a flag.
