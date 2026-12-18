# Evenly

Split bills with friends, track who owes whom, and see your own monthly spending. Pakistan, PKR, whole rupees. The app records balances and reminds; it never moves money.

- Product and rules: [`docs/`](docs/) (Feature List, Database Schema, TechStack and Structure, original brief)
- Working rules for contributors and Claude: [`CLAUDE.md`](CLAUDE.md)
- Decisions and open questions: [`NOTES.md`](NOTES.md)

The app ships first as an installable **PWA**. Native Android and iOS builds (Capacitor) come in a later phase.

## Prerequisites

| Tool | Needed for | Status |
|---|---|---|
| Node.js 20+ (22 LTS recommended) | everything | required |
| Git | source control | required |
| A Supabase project (free tier) | backend | required |
| Docker Desktop | optional local Supabase stack (`supabase start`) | optional |
| Android Studio | Capacitor phase only | later |

## Setup

```powershell
cd app
npm install
Copy-Item .env.example .env.local
```

Open `app/.env.local` and fill in, from **Supabase dashboard → Project Settings → API**:

- `VITE_SUPABASE_URL`: the Project URL
- `VITE_SUPABASE_ANON_KEY`: the **anon / publishable** key

Never put the `service_role` / secret key in the app. The app refuses to start if it sees one.

Then:

```powershell
npm run dev
```

Open http://localhost:5173. The start page checks the connection to Supabase. The component gallery is at http://localhost:5173/dev/design (dev builds only; it works even before `.env.local` is filled in).

### Supabase dashboard settings (hosted project)

`supabase/config.jsonc` only affects a local Docker stack. On the hosted project, set these by hand:

- **Authentication → URL Configuration**: Site URL `http://localhost:5173`, and add `http://localhost:5173/**` to Redirect URLs.
- **Authentication → Sign In / Providers → Email**: Email enabled, **Confirm email** on, minimum password length 8.

## App scripts (run in `app/`)

| Command | What it does |
|---|---|
| `npm run dev` | dev server with hot reload |
| `npm run build` | type-check and production build (PWA service worker included) |
| `npm run preview` | serve the production build locally |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm test` | Vitest unit tests |
| `npm run format` | Prettier |

## Database (run in the repo root)

All database changes are migration files in `supabase/migrations/`.

```powershell
npm install
npx supabase login
npm run db:link -- --project-ref <your-project-ref>
npm run db:push
```

`db:link` asks for the database password (Supabase dashboard → Project Settings → Database). It is stored by the CLI on your machine, not in the repo.

## Deploying (Vercel)

- Import the GitHub repo in Vercel. **Root Directory: `app`**, Framework Preset: **Vite**, build settings on default.
- Add the `VITE_...` values from `app/.env.local` as Environment Variables (public keys only, never the service role key).
- Every push to `main` deploys to production; other branches get preview links. `app/vercel.json` sends every app path (like `/join/ABC123`) to the app.
- In Supabase, Authentication -> URL Configuration: set **Site URL** to the Vercel address and add `https://<address>/**` to Redirect URLs.

## Project layout

```
docs/                 product documents
design/               Figma exports (icons)
app/                  React + Vite PWA
  src/app/            providers, router, the single auth guard
  src/features/       auth, profile, friends, groups, expenses, payments, notifications, spending
  src/components/ui/  design system
  src/lib/            supabase client, env check, money helpers, request timeout
  src/styles/         Tailwind theme tokens
supabase/             config, migrations, Edge Functions, database tests, seed
.github/workflows/    CI: format, lint, typecheck, test, build
```
