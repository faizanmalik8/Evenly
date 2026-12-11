# Evenly: working rules for Claude sessions

Evenly is a mobile app for friends in Pakistan to split bills, track who owes whom, and see their own monthly spending. PKR only, whole rupees. It never moves money: people pay outside the app and the receiver confirms inside it.

The full original brief is in `docs/Project-Brief.md`. Decisions made since then are in `NOTES.md` and override the brief where they conflict.

## Source of truth (read before coding)

- `docs/Feature-List.md`: behaviour, feature IDs (A1, D9...), business rules (section H), what is not in v1
- `docs/Database-Schema.md`: tables, enums, views, functions, RLS, indexes, seed data, open design points
- `docs/TechStack-and-Structure.md`: technology, architecture, security, environments, build phases (section 9)
- Figma (visual reference only): https://www.figma.com/design/9QwTW7eaugxpjQfIDyK7NC/Untitled
- `docs/Screens-and-Navigation.md` does not exist yet; the Figma screens are the navigation reference

Precedence when they conflict: Feature List > Database Schema > TechStack > Screens. If something about money, balances, permissions or edit/approval rules is missing or ambiguous: **ask, never guess**.

## Stack (do not change without asking)

React 18 + Vite + TypeScript strict, React Router, Tailwind CSS v4, TanStack Query, React Hook Form + Zod, Supabase (Postgres, Auth email+password, Realtime, Edge Functions, pg_cron), Firebase Cloud Messaging, Vitest, Playwright, Sentry, ESLint + Prettier, GitHub Actions. No Next.js.

**Delivery: PWA first** (vite-plugin-pwa). Capacitor (Android, then iOS) is added in a later phase, decided by the user on 2026-12-12. Keep code Capacitor-friendly: client-side SPA, no server rendering, no web-only APIs without a fallback plan.

## Ways of working

- Work only in the phase the user names (phases: TechStack doc section 9). Plan first, wait for OK on anything uncertain, stop for review after each phase.
- One branch per phase (`phase-N-name`), small commits with clear messages. Do not push until the user gives a remote.
- Do not add features outside the Feature List. Figma is a visual reference only: build nothing it shows that the Feature List lacks; build missing screens in the same style.
- Record decisions and open questions in `NOTES.md`.
- Do NOT implement Simplify recording or payment allocation (Schema section 12) until the design is agreed. Propose first.

## Money

- Integers only, never floats. Display as `Rs 1,200` via `formatRs` in `app/src/lib/money.ts`.
- Split, rounding and balance logic are pure functions in `app/src/lib/` with unit tests (odd totals, many participants).

## Database

- Every change is a migration in `supabase/migrations/` that matches Database-Schema.md.
- RLS on every table. Views use `security_invoker = true`.
- Never put the service role key in the app. It lives only in Edge Function secrets.

## Loading and errors (strict)

- All data fetching goes through TanStack Query; every data screen handles loading, error (with retry) and empty states.
- Auth state is read in ONE place (`app/src/app/AuthProvider` + the single guard in the router). Redirects live only there.
- Every request has a timeout (`app/src/lib/fetchWithTimeout.ts` wraps the Supabase client) and Query retries. A screen must never spin forever.
- Env vars are validated at startup (`app/src/lib/env.ts`); missing ones show a clear full-screen error.

## Accessibility

Tap targets at least 44px, readable contrast, status never shown by colour alone (chips always carry a word).

## Layout

```
docs/  design/  app/ (Vite app: src/app, src/features/<feature>/{components,hooks,api,types.ts}, src/components/ui, src/lib, src/styles, src/test)
supabase/ (migrations, functions, tests, seed.sql, config.jsonc)  .github/workflows/  NOTES.md  README.md
```

## Commands (from `app/`)

`npm run dev` · `npm run lint` · `npm test` · `npm run build` · `npm run format`
