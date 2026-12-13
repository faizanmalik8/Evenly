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
| 2026-12-12 | **Phone number (answers Q4).** Required at first-time setup. Pakistani mobile numbers only. The field shows a fixed `+92` prefix; the user types the 10 digits starting with `3` (not `0`, not `92`), e.g. `3001234567`. Stored as E.164 `+923001234567` in `profiles.phone` (unique). |
| 2026-12-12 | **No personal QR code (answers Q5).** Feature A4 is removed, and so is B1 (add friend by QR scan). The only QR in the app is the group QR: people join a group by scanning it (or pasting its ID). The in-app scanner is still needed, for groups only. |
| 2026-12-12 | **No profile photo (answers Q6).** "Photo" is dropped from A2; the profile is name + phone. No `avatars` Storage bucket. The Phase 1 migration leaves out `profiles.avatar_url`, and Database-Schema.md is updated to match. Lists show people by name (initials can be drawn from the name, no image). |
| 2026-12-12 | **Payment status words (answers Q8).** Before the payer taps "I paid": **Waiting**. After the payer taps "I paid", until the funder acts: **Paid, waiting for confirmation**. After the funder accepts: **Confirmed**. If the funder rejects: **Rejected**. Code keeps the status names `pending` / `waiting` / `confirmed` / `rejected`; only the words shown change. |
| 2026-12-12 | **No email verification for now (Phase 1).** Sign up goes straight into the app; next time the user logs in with email + password. Supabase dashboard: Auth -> Sign In / Providers -> Email -> "Confirm email" OFF. Password reset by email stays (A1). Turn verification on before beta if wanted. |
| 2026-12-12 | **Sign up and log in:** password fields have a show/hide eye; sign up has a "Confirm password" field. Password at least 8 characters. |
| 2026-12-12 | **Phase 1 defaults (approved):** bottom tabs show only Home and Profile until their phases add Friends, Spending, Inbox. Payment methods: title, account holder and number required; number at most 34 characters; JazzCash/Easypaisa number must be a Pakistani mobile; no bank name field (title covers it). First method becomes default; deleting the default makes the oldest remaining one default. "Already used by another account" shown for a taken phone. Phone can be changed in Account settings. First-time setup (phone) must be done before using the app. |
| 2026-12-12 | **Migrations are applied by hand** in the Supabase dashboard SQL Editor (user's choice), not with `supabase db push`. Each phase gives the user its migration file to paste. `20261212120000_identity.sql` is applied. If the CLI is used later, first run `npx supabase migration repair --status applied <version>` for each hand-applied migration. Dashboard: Confirm email off; Site URL and redirect `http://localhost:5173/**` set. |
| 2026-12-12 | **Phase 1 tested by the user on the hosted project: working.** |
| 2026-12-12 | **Friends dropped for now (Phase 2 skipped).** B1-B4 are not built: no friend requests, friend list, `friendships` table, Friends tab or friend notifications. People connect only by joining the same group (group QR or ID). Consequences: payment methods and profiles are visible only to yourself and members of a shared group (RLS widened in Phase 3); creating a group (C1) is name only, with no "pick friends" step, and others join with the group QR/ID; the phone number is shown to group members (no longer "how friends find you"). Next phase is Phase 3 (Groups). |
| 2026-12-12 | **Phase 3 decisions (approved).** (1) Members join only by group QR or pasted ID; no adding by phone (answers Q7b). (2) Join rate limit: 5 wrong codes per minute and 20 per hour per user (answers Q11). (3) Joining runs in a Postgres `security definer` function `join_group(code)` in the pasted migration, not an Edge Function; same checks (code, paused, archived, rate limit), and it logs every attempt. (4) New libraries: `qrcode` (draw QR) and `qr-scanner` (camera scan). (5) Join code: 10 random characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O/1/I/L), shown as `K7QMX-2PA9R`; input ignores case, spaces and dashes. Figma's `EVN-MURREE-482` style is not used (guessable). (6) The QR holds a link `<site origin>/join/<CODE>`, drawn live from the current site, so it works on localhost and Vercel without changes; the in-app scanner also accepts a bare code. (7) If the creator leaves, the creator role passes to the longest-standing active member. Home cards show name and members only until Phases 4-5 add totals, balances and the status chip (Q9 moves to Phase 5). Archive (C8) moves to Phase 5. Leaving is always allowed until balances exist (Phase 5 adds the zero-balance rule). |
| 2026-12-13 | **Phase 3 tested by the user on the hosted project: working.** Groups migration applied by hand in the SQL Editor (`20261212130000_groups.sql`). |
| 2026-12-13 | **Rounding rule (answers Q1-Q3; replaces D3 'leftover goes to the funder').** Each person's exact share is worked out as a fraction (their part of the subtotal in any split mode, plus an equal part of tax, service charge and tip) and rounded **once**. People who owe (participants who are not funders) are always **rounded up** to the next rupee, and the screen shows the exact figure, e.g. "Rs 334, rounded up from 333.33". Funders who took part absorb the difference: together they take whatever is left of the total, split by their exact shares (rounded down, leftover rupees to the one who paid most), so shares add up to the total exactly. A funder's share never goes below Rs 0. |
| 2026-12-13 | **Exception to rule H, chosen by the user:** when the rounded-up shares come to more than the total (no funder took part, or the funders' share would go below Rs 0), the funder receives the extra rupees. Example: Ali pays Rs 1,000 for Sara, Omar and Zain and eats nothing: each owes Rs 334 and Ali gets Rs 1,002. So shares can exceed the total by less than Rs 1 per person who owes; they are never less than the total. Payer amounts must still add up to the total exactly. |
| 2026-12-13 | **D8 'own side' = nothing.** Every change to an expense by anyone who is not a funder, including their own items or amount, is a change request the funder(s) must approve (D9). With several funders all must approve. A sole funder edits directly; with several funders, an edit by one funder needs the others' approval. Every change is in the edit history (D11). |
| 2026-12-13 | **Phase 4 part A choices.** (1) Add expense follows the Figma 6 steps, but **Extras comes before Split mode**, so by-item and custom amounts know exactly what to add up to. (2) The step 1 amount is the whole bill including tax, service charge and tip (as in Figma: Rs 8,000 = 6,800 + 800 + 400). (3) Category is required; personal categories via "+ Add new" (max 50 per person). (4) Dates can't be in the future. (5) Bills up to Rs 1 crore. (6) The group screen has Expenses and Members tabs; Balances, Total pending and the payment status chips wait for Phase 5. (7) Leaving a group (C6) now needs a zero net with every other member, from the bills; Phase 5 adds payments to that check. |
| 2026-12-13 | **Phase 4 part A tested by the user on the hosted project (desktop and phone): working.** Expenses migration applied by hand in the SQL Editor (`20261213120000_expenses.sql`). |
| 2026-12-13 | **Phase 4 part B rules (approved).** (1) Only people on a bill (took part or paid) can edit it or ask to delete it. (2) A change is approved by the bill's **current** funders (all of them); a newly added funder is not asked. The person asking, if a funder, counts as approving; when nobody else needs to approve (sole funder) the change applies at once. (3) One waiting request per bill. The requester can cancel it. A change applied directly closes any waiting request as outdated. (4) Edit history is visible to everyone in the group, like the bill itself (wider than D11's "participants"). (5) Delete hides the bill (status deleted) and keeps its history; it no longer counts in totals or the leave check. |
| 2026-12-13 | **Phase 4 part B tested by the user on the hosted project: working. Phase 4 complete.** Migration `20261213140000_expense_changes.sql` applied by hand in the SQL Editor. |
| 2026-12-13 | **Phase 5 decisions (user).** (1) Payments are per group and per funder: on a group card you see what you owe in that group; open it, tap Pay on your amount to a funder, pay outside the app, tap I paid. The same funder in another group is a separate payment and a separate notification. Funder confirms or rejects (reason required); on confirm the group shows a 'Payment accepted'/Confirmed status (word + colour). (2) I paid amount is at most what you owe that funder in that group now; partial is fine; the payer can cancel a waiting one. (3) I paid records both accounts: the payer's own method it came from and the funder's method it went to (both optional if none saved). (4) Simplify (E6) is preview only in v1; nothing is recorded, no ledger_adjustments use (answers Q13 for Simplify). (5) Home chip = my own position in that group: You owe Rs X (Pending), Waiting (my I paid awaits confirmation, or someone's awaits mine), Owed Rs X, Settled (answers Q9). (6) Approved 2026-12-13: inside the group a confirmed payment counts against my bills with that funder oldest first, and each bill that receives money locks (D10). Defaults: leaving needs zero balance and nothing waiting; only the creator archives, when all balances are zero and nothing waits. Phase 5 part A = payments, balances, lock, chips, leave, archive; part B = Simplify preview. |
| 2026-12-13 | **Phase 5 part A choices.** Group screen has Expenses / Balances / Members tabs (Figma). Expenses total card shows Total expense and Total pending (bill count dropped, as in Figma). Balances tab: payments to confirm, You owe (with Pay), Owed to you, Everyone with a word chip (Owes / Gets back / Paid, waiting / Settled), and the group's payments (Waiting / Payment accepted / Rejected with reason / Cancelled). Pay screen follows Figma 'Record payment'; I paid sheet: amount (defaults to the most allowed), paid-to and paid-from as choice chips with 'Not listed', optional note. Home: You owe / You are owed totals, a banner when payments wait for your confirmation, and each group card's chip. A locked bill shows a note and a 'locked' history line. Per-bill Pending/Waiting/Confirmed chips on expense cards (Figma) are not built: payments are per group, not per bill; the lock icon marks covered bills. Push notifications for I paid / confirm / reject come in Phase 6. |
| 2026-12-13 | **Phase 5 part A tested by the user on the hosted project: working.** Migration `20261213160000_payments.sql` applied by hand in the SQL Editor. Next: part B (Simplify preview). |

## Known, accepted for now
- PWA icons and favicon are simple placeholders (teal square with an "E"). Branding is not decided (TechStack section 11).
- `npm audit` shows 4 moderate advisories in `workbox-build` (build-time only, used by vite-plugin-pwa to write the service worker). Not shipped to users. Recheck when vite-plugin-pwa updates.
- Production JS bundle is ~600 kB (~178 kB gzipped). Screens will be lazy-loaded per route from Phase 1 to keep the first load small.

## Open questions (must be answered before the phase in brackets)

Money and rounding (Phase 4), **do not guess**:
1. ~~Equal split leftover~~: answered, round up (see Decisions).
2. ~~Tax, service and tip leftover~~: answered, same rule.
3. ~~By-item leftover~~: answered, same rule.

Identity and friends:
4. ~~Phone at setup~~: answered, see Decisions.
5. ~~Personal QR~~: answered, there is none (see Decisions).
6. ~~Profile photo~~: answered, none (see Decisions).
7. ~~Friends / phone search~~: Friends dropped for now (see Decisions).
7b. ~~Adding members by phone~~: no, QR/ID only (see Decisions).

Design:
8. ~~Chip wording~~: answered, see Decisions.
9. (Phase 5) What does a **group-level** status chip (Pending / Waiting / Confirmed on Home cards) mean? Not defined in the Feature List. Suggestion: "Waiting" while anyone in the group still owes money.
10. Screens with no Figma frame (to be built in the same style): Verify email, Forgot password, First-time setup, Account settings, Edit payment method, Group settings (pause, regenerate, archive, leave), Change request approval, Edit history, QR scanner (group QR only), Spending drill-down list.

Later:
11. ~~Join rate limit~~: 5/minute, 20/hour (see Decisions).
12. (Phase 6) Overdue reminder threshold ("several days").
13. (Phase 5) Simplify recording and payment allocation design: to be proposed, not built.

## Doc notes
- The brief says phases are in TechStack section 8; they are in section 9.
- Phase 0 step 7 of the brief mentions a "Stitch design"; treated as the Figma file.
- `docs/Screens-and-Navigation.md` does not exist.
