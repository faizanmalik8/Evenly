Friends Expense Split App: Tech Stack and Production Plan
Working draft · December 2026
1. Product summary
A mobile app that lets friends split bills, see who owes whom, and track their own monthly spending. Everyone installs the app, and groups, invites, payments and confirmations all happen inside it. The launch market is Pakistan (PKR only). The app records balances and sends reminders; it does not move money.
2. Decisions made so far
Area
	Decision
	Platform
	Android and iPhone from one codebase
	Frontend
	React with Vite, wrapped by Capacitor (not Next.js)
	Backend
	Supabase: Postgres, Auth, Realtime, Edge Functions
	Market and currency
	Pakistan only, PKR, whole-rupee integers
	Login
	Email and password
	Adding friends
	QR code scan and exact phone number search
	Joining groups
	Group QR code or unique ID, instant join, creator can pause joining, any member can view and share the code
	Payments
	Made outside the app, then marked paid and confirmed by the receiver
	Settlement
	Direct debts by default, optional Simplify button
	Notifications
	Push, in-app inbox, overdue reminders, manual WhatsApp button
	Split modes
	Equal, by item, custom amounts
	Tax, service charge, tip
	Split equally among everyone
	Categories
	Fixed list plus user-created custom categories
	Editing
	Members edit their own side until the funder confirms payment; changes to the shared bill need funder approval; confirmed expenses lock
	Friends without the app
	Not supported; app users only
	3. Technology stack
3.1 App (client)
Layer
	Technology
	Why
	Language
	TypeScript
	Catches errors early and shares types with the database
	UI
	React 18
	Already known from MERN
	Build tool
	Vite
	Fast, and produces the static files Capacitor needs
	Routing
	React Router
	Simple client-side navigation
	Styling
	Tailwind CSS
	Quick, consistent mobile UI
	Server state
	TanStack Query
	Caching plus built-in loading and error states
	Forms and validation
	React Hook Form + Zod
	Validating splits and amounts
	Native wrapper
	Capacitor
	Packages the app for Android and iOS
	Native plugins
	Push notifications, ML Kit barcode scanner, Share, Clipboard, App (deep links), Splash screen, Status bar
	Push, QR scan, copy account numbers, WhatsApp sharing
	QR generation
	qrcode (JS library)
	Profile QR and group QR
	Dates
	date-fns
	Month grouping for spending
	3.2 Backend (Supabase)
Part
	Use
	Postgres
	All data, with relational integrity for the ledger
	Auth
	Email and password, email verification, password reset
	Row Level Security (RLS)
	Each user sees only their own data, friends and groups
	Realtime
	Live updates on the group screen
	Edge Functions
	TypeScript (Deno): join group, push sending, reminders, simplify preview
	pg_cron
	Daily overdue-balance reminder job
	Storage
	Reserved for receipt photos later
	3.3 Push delivery
Firebase Cloud Messaging (FCM) for Android and iPhone. iPhone also needs an Apple Push Notification key uploaded to Firebase. Push is free.
3.4 Tooling
Purpose
	Tool
	Source control
	Git and GitHub
	CI
	GitHub Actions (lint, test, build)
	Database changes
	Supabase CLI migrations kept in the repo
	Unit tests
	Vitest
	End-to-end tests
	Playwright against the web build
	Error monitoring
	Sentry
	Code quality
	ESLint and Prettier
	Native builds
	Android Studio (Android), Xcode on a Mac (iPhone)
	4. Architecture
App (React inside Capacitor)
   |
   |  Supabase client (HTTPS + WebSocket)
   v
Supabase
   |-- Auth (email + password)
   |-- Postgres (tables, views, triggers, RLS)
   |-- Realtime (live group updates)
   '-- Edge Functions --> Firebase Cloud Messaging --> user devices
Example flow, adding an expense: the app saves the expense, payers and shares in one request. A database trigger rebuilds the debts, writes a notification row for each participant, and an Edge Function sends the push. The other members’ screens update through Realtime.
5. Key technical approaches
5.1 Money handling
* Amounts are stored as whole-rupee integers. No floating point numbers anywhere.
* When a split does not divide evenly, the leftover rupees go to the funder, so shares always add up exactly to the total.
* Every expense must satisfy two checks before saving: the shares add up to the total, and the payer amounts add up to the total.
5.2 Balances are derived, not typed in
* Each expense produces debt rows (who owes which funder).
* Confirmed payments reduce those debts.
* Pair balances and group totals come from database views, so they cannot drift out of sync. This addresses the ‘glitch in the ledger’ problem.
5.3 Edit and approval flow
* Before any payment on an expense is confirmed, a member can edit their own side freely.
* Changes to the shared bill (total, items, funders) create a change request that the funder must approve. If there are several funders, all must approve.
* Once a funder confirms a payment against an expense, that expense locks.
* Every change is written to a history table visible to participants.
5.4 Joining groups by code
* Each group has a long random join code and a QR that encodes it.
* Joining runs through an Edge Function that checks the code, whether joining is paused, and attempt limits.
* The creator can pause joining or regenerate the code at any time. The code stops working when the group is archived.
* Late joiners only share expenses added after they joined.
5.5 Notification pipeline
1. A database event (new expense, ‘I paid’, confirm, reject, invite, join) inserts a row into notifications.
2. An Edge Function reads new rows and sends push through FCM to the user’s registered devices.
3. The same rows power the in-app inbox, with read and unread state.
5.6 Overdue reminders
A daily pg_cron job finds balances that have been open longer than a set number of days and creates reminder notifications, which go out through the same pipeline.
5.7 WhatsApp
A manual button opens a wa.me link with a pre-filled message (bill, the person’s amount, the funder’s account details). No WhatsApp API is needed in v1.
5.8 Simplify
The Simplify button runs a net-balance algorithm and shows the fewest payments needed as a preview. See the open decisions below for how applying it is recorded.
5.9 Monthly spending
A view sums each user’s share of expenses by month and category across all groups. It uses what the person owes, not what they paid.
5.10 Loading and error conventions
These avoid the ‘loading forever’ problem seen in earlier projects:
* All data fetching goes through TanStack Query, and every screen handles loading, error and empty states.
* Auth state is read in one place at the app root. Redirect logic lives only there, never in several screens.
* Every request has a timeout and an error message with a retry button.
* Environment variables are checked at startup, and the app shows a clear error if one is missing.
6. Security and privacy
* RLS is turned on for every table. Users can read a group’s data only if they are active members.
* Payment details are visible only to accepted friends and to members of a shared group.
* Phone search is exact-match only, so nobody can browse users.
* Join attempts are logged and rate limited.
* Payment methods are account identifiers for receiving money. Never store card numbers or PINs.
* The Supabase service key lives only in Edge Functions, never in the app.
* Passwords are handled entirely by Supabase Auth.
7. Environments and releases
Environment
	Purpose
	Development
	Local Supabase and your own device
	Staging
	Separate Supabase project for testing with friends
	Production
	Live Supabase project and store releases
	* Database changes go through migration files, applied to staging first, then production.
* Android: build a signed app bundle, then upload to Google Play (internal testing first).
* iPhone: archive in Xcode, upload to TestFlight, then the App Store.
* An optional web build can be hosted on any static host.
8. Testing approach
* Unit tests for the split, rounding and balance logic. This is the most important set of tests.
* Database tests for RLS, to prove users cannot see other groups.
* End-to-end tests for the core flow: create group, add expense, pay, confirm.
* Manual testing on real Android and iPhone devices, especially QR scan and push.
9. Build phases
Phase
	Scope
	0. Setup
	Repository, Supabase projects, Capacitor shell, CI
	1. Identity
	Sign up, login, profile, payment methods, personal QR
	2. Friends
	Friend requests by QR and phone search
	3. Groups
	Create group, group QR and ID, join, pause, members
	4. Expenses
	Add expense, three split modes, tax/tip, categories, edit rules and history
	5. Settlement
	Balances, I paid, confirm and reject, partial payments, Simplify
	6. Notifications
	Push, inbox, overdue reminders, WhatsApp button
	7. Spending
	Monthly spending screen
	8. Beta
	Test with your friend group, fix issues, release on Android, then iPhone
	10. Approximate costs
These figures can change, so verify them before relying on them.
* Supabase: the free tier is enough to start; the paid plan (about $25 a month) when needed
* Firebase Cloud Messaging: free
* Google Play developer account: one-time fee (about $25)
* Apple Developer account: about $99 a year
* A Mac, or a cloud build service, for iPhone builds
11. Risks and open decisions
* How Simplify is recorded. Showing a preview is easy. Recording an applied simplification needs ledger adjustment entries so that the original pair debts and the new payments still add up. This must be designed carefully before building phase 5.
* Phone number ownership. Login is by email, so phone numbers are not verified. Friend requests need acceptance, which limits the risk. Phone verification by SMS or WhatsApp could be added later.
* iPhone push and builds depend on an Apple account and Xcode.
* Offline use. v1 needs an internet connection. Offline entry can come later.
* App name and branding are not decided yet