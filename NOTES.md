# NOTES: decisions and open questions

## Decisions

| Date | Decision |
|---|---|
| 2026-12-12 | App name "Evenly". App id `com.evenly.app` when Capacitor is added. |
| 2026-12-12 | Docs moved into `docs/` with the expected names. Original brief kept verbatim at `docs/Project-Brief.md`; CLAUDE.md is the short rules file. |
| 2026-12-12 | Git is local only for now. User will supply a GitHub remote after Phase 0; then push. |
| 2026-12-12 | **PWA first.** The app ships as an installable PWA (vite-plugin-pwa). Capacitor and Android/iOS native builds move to a later phase. Android Studio is not needed until then. |
| 2026-12-12 | **Supabase environments.** No Docker yet, so development uses the user's hosted Supabase project (URL + anon key in `app/.env.local`). Migrations still live in `supabase/migrations/` and are applied with `supabase db push`. A separate production project is created before Phase 8 (beta). A local Docker stack stays optional. |
| 2026-12-12 | Tailwind CSS v4 (CSS-first `@theme` tokens in `app/src/styles/theme.css`). React pinned to 18. |
| 2026-12-12 | Sentry, Playwright and Firebase are deferred to the phases that use them; `.env.example` has placeholders only. |
| 2026-12-12 | Figma has no variables; tokens are taken from the brief and checked against the frames. Font: Plus Jakarta Sans (self-hosted via @fontsource, works offline). |
| 2026-12-12 | Icons: Figma uses Material Symbols. The exact SVG shapes exported from Figma live in `design/figma-icons/` and in `app/src/components/ui/icons.ts`; no icon library dependency. New icons are added the same way from Figma. |
| 2026-12-12 | TypeScript pinned to 6.0 because typescript-eslint does not support TS 7 yet. |
| 2026-12-12 | Supabase CLI 3 writes `supabase/config.jsonc` (not `config.toml` as in the brief). Same purpose. |
| 2026-12-12 | Query defaults: 2 retries (none for 4xx), `networkMode: 'always'` so offline requests fail with a message instead of pausing as an endless spinner; every request has a 15 s timeout via the Supabase client's fetch. |
| 2026-12-12 | Push: FCM plan for the PWA documented in `docs/FCM-Setup.md` (built in Phase 6). |

## Known, accepted for now
- PWA icons and favicon are simple placeholders (teal square with an "E"). Branding is not decided (TechStack section 11).
- `npm audit` shows 4 moderate advisories in `workbox-build` (build-time only, used by vite-plugin-pwa to write the service worker). Not shipped to users. Recheck when vite-plugin-pwa updates.
- Production JS bundle is ~600 kB (~178 kB gzipped). Screens will be lazy-loaded per route from Phase 1 to keep the first load small.

## Open questions (must be answered before the phase in brackets)

Money and rounding (Phase 4), **do not guess**:
1. Equal split with **several funders**, or a funder who is **not a participant**: who receives the leftover rupees?
2. Leftover rupees when **tax, service charge and tip** are split equally: who gets them?
3. By-item: an item shared by N people whose price does not divide by N: who gets the leftover?

Identity and friends:
4. (Phase 1) Is a phone number required at first-time setup? Validate as Pakistani `+92 3XX XXXXXXX` only?
5. (Phase 1) What does the personal QR encode: the profile UUID, or a separate replaceable code?
6. (Phase 1) Profile photo (A2) needs a Storage bucket (`avatars`). TechStack reserves Storage for receipts later. Proposal: add a public-read, owner-write `avatars` bucket in Phase 1.
7. (Phase 2) Profile RLS hides strangers, so phone search (B2) and QR friend requests (B1) need a `security definer` RPC (e.g. `find_user_by_phone(phone)` returning only id, name, avatar). Not listed in the schema; propose in Phase 2.

Design:
8. Figma's Home group cards use a chip "Waiting"; the rule is "Paid, waiting for confirmation". Which wording? The component currently uses the full wording, with a short variant available.
9. What does a **group-level** status chip (Pending / Waiting / Confirmed on Home cards) mean? Not defined in the Feature List.
10. Screens with no Figma frame (to be built in the same style): Verify email, Forgot password, First-time setup, Account settings, Edit payment method, Group settings (pause, regenerate, archive, leave), Change request approval, Edit history, QR scanner, Spending drill-down list.

Later:
11. (Phase 3) Join attempt rate limit numbers (attempts per minute/hour).
12. (Phase 6) Overdue reminder threshold ("several days").
13. (Phase 5) Simplify recording and payment allocation design: to be proposed, not built.

## Doc notes
- The brief says phases are in TechStack section 8; they are in section 9.
- Phase 0 step 7 of the brief mentions a "Stitch design"; treated as the Figma file.
- `docs/Screens-and-Navigation.md` does not exist.
