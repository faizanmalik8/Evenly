Expense Split App: Database Schema
Working draft · December 2026
Postgres on Supabase. All amounts are whole PKR rupees stored as integers. All tables live in the public schema, and every table has Row Level Security turned on (see section 7).
1. Overview
Area
	Tables
	Identity
	profiles, device_tokens, payment_methods, saved_people (private People list, replaces Friends)
	Friends
	friendships
	Groups
	groups, group_members, join_attempts
	Expenses
	categories, expenses, expense_payers, expense_items, expense_item_shares, expense_shares, expense_debts
	Payments
	payments, payment_allocations, settlements, settlement_lines, settlement_bills (ledger_adjustments deferred: Simplify is preview only in v1)
	Edits and audit
	expense_change_requests, expense_change_approvals, expense_history
	Notifications
	notifications
	Derived views
	pair_balances, group_member_balances: internal since migration 20261220120000, read through my_pair_balances / group_balance_summary (My Spending uses the function my_spending, not a view)
	Main relationships:
* A user has one profile, many payment methods and many devices.
* Two users are linked by one friendship row.
* A group has many members, and many expenses.
* An expense has one or more payers (funders), and one share row per participant. By-item expenses also have items, and each item is shared by one or more people.
* Debts are derived from payers and shares. Confirmed payments reduce them.
2. Enum types
create extension if not exists pgcrypto;


create type payment_method_type as enum ('bank','raast','jazzcash','easypaisa','other');
create type friendship_status   as enum ('pending','accepted','blocked');
create type group_status        as enum ('active','archived');
create type member_role         as enum ('creator','member');
create type member_status       as enum ('active','left');
create type split_mode          as enum ('equal','by_item','custom');
create type expense_status      as enum ('open','locked','deleted');
create type payment_status      as enum ('pending','confirmed','rejected','cancelled');
create type settlement_status   as enum ('pending','confirmed','rejected','cancelled','outdated');
create type request_status      as enum ('pending','approved','rejected','cancelled','outdated');
3. Identity and friends
create table profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  full_name      text not null check (char_length(btrim(full_name)) between 1 and 80),
  phone          text unique check (phone ~ '^\+923[0-9]{9}$'),  -- E.164 Pakistani mobile, e.g. +923001234567
  phone_verified boolean not null default false,
  created_at     timestamptz not null default now()
  -- no avatar_url: no profile photo (NOTES.md, 2026-12-12)
);


create table device_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles(id) on delete cascade,
  token        text not null unique,       -- FCM token
  platform     text not null check (platform in ('android','ios','web')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
  -- written only through register_device_token / remove_device_token (and send-push, which
  -- deletes tokens FCM reports as gone). A token saved by another account moves to the new one.
);


create table payment_methods (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references profiles(id) on delete cascade,
  type           payment_method_type not null,
  title          text not null,            -- e.g. My Meezan account (1-60 chars)
  account_holder text not null,            -- required (NOTES.md, 2026-12-12)
  bank_name      text,                     -- not shown in the app; the title covers it
  account_number text not null,            -- IBAN, Raast ID, or wallet number (1-34 chars)
  is_default     boolean not null default false,
  created_at     timestamptz not null default now()
);
create unique index one_default_method on payment_methods(user_id) where is_default;


create table friendships (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references profiles(id) on delete cascade,
  addressee_id uuid not null references profiles(id) on delete cascade,
  status       friendship_status not null default 'pending',
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> addressee_id)
);
-- one row per pair, whichever way round the request was sent
create unique index friendship_pair on friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));


-- Private People list (NOTES 2026-12-28, migration 20261228180000; replaces Friends).
-- Only rows with a star or a nickname exist; empty rows are deleted.
create table saved_people (
  owner_id    uuid not null references profiles(id) on delete cascade,
  person_id   uuid not null references profiles(id) on delete cascade,
  is_favorite boolean not null default false,
  nickname    text, -- nullable, 1-40 chars trimmed, no control chars
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (owner_id, person_id),
  check (owner_id <> person_id),
  check (is_favorite or nickname is not null)
);
create index saved_people_person_idx on saved_people(person_id);
4. Groups
create table groups (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,              -- 1-60 chars
  created_by   uuid not null references profiles(id),
  join_code    text not null unique,       -- random, 10 characters from ABCDEFGHJKMNPQRSTUVWXYZ23456789 (no 0/O/1/I/L)
  join_enabled boolean not null default true,
  status       group_status not null default 'active',
  created_at   timestamptz not null default now(),
  archived_at  timestamptz,
  deleted_at   timestamptz   -- creator deleted it (only when archived); is_group_member() is then false for all
);


create table group_members (
  group_id  uuid not null references groups(id) on delete cascade,
  user_id   uuid not null references profiles(id),
  role      member_role not null default 'member',
  status    member_status not null default 'active',
  joined_at timestamptz not null default now(),
  left_at   timestamptz,
  hidden_at timestamptz,   -- this member hid the archived group from their own Home list
  primary key (group_id, user_id)
);

-- delete_group(group): creator only, archived and settled; sets deleted_at (soft delete, so each
-- member's My Spending history stays). set_group_hidden(group, hidden): any member, archived only.


-- used to rate limit guessing of join codes
create table join_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references profiles(id) on delete cascade,
  code_tried text not null,
  success    boolean not null,
  created_at timestamptz not null default now()
);
The group QR code is generated in the app from join_code, so no image is stored.

-- Personal expenses (NOTES 2026-12-18): my own spending outside any group, only I see them
create table personal_expenses (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references profiles(id) on delete cascade,
  title        text not null,            -- 1-80 chars
  amount       integer not null,         -- 1 .. 1,00,00,000 whole rupees
  category_id  uuid references categories(id) on delete set null,  -- built-in or my own
  expense_date date not null default current_date,
  note         text,                     -- up to 200 chars
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- RLS: the owner reads, adds, edits and deletes their own; nobody else sees them.
-- my_spending(from, to) returns both kinds: kind 'group' (my share of a bill) and 'personal'.
5. Expenses
create table categories (
  id       uuid primary key default gen_random_uuid(),
  owner_id uuid references profiles(id) on delete cascade,  -- null = built-in category
  name     text not null,
  icon     text
);


create table expenses (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references groups(id) on delete cascade,
  title          text not null,
  category_id    uuid references categories(id),
  expense_date   date not null default current_date,
  split          split_mode not null,
  subtotal       integer not null check (subtotal > 0),
  tax_amount     integer not null default 0 check (tax_amount >= 0),
  service_charge integer not null default 0 check (service_charge >= 0),
  tip_amount     integer not null default 0 check (tip_amount >= 0),
  total_amount   integer generated always as
                   (subtotal + tax_amount + service_charge + tip_amount) stored,
  status         expense_status not null default 'open',
  created_by     uuid not null references profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);


-- who paid, and how much (one or more funders)
create table expense_payers (
  expense_id  uuid not null references expenses(id) on delete cascade,
  user_id     uuid not null references profiles(id),
  amount_paid integer not null check (amount_paid > 0),
  position    integer not null,         -- order listed; breaks ties
  primary key (expense_id, user_id)
);


-- by_item mode only
create table expense_items (
  id         uuid primary key default gen_random_uuid(),
  expense_id uuid not null references expenses(id) on delete cascade,
  position   integer not null,          -- order typed
  name       text not null,
  price      integer not null check (price > 0)
);


create table expense_item_shares (
  item_id uuid not null references expense_items(id) on delete cascade,
  user_id uuid not null references profiles(id),
  primary key (item_id, user_id)
);


-- each participant's final share of the expense (rounded once per person, see below)
create table expense_shares (
  expense_id        uuid not null references expenses(id) on delete cascade,
  user_id           uuid not null references profiles(id),
  position          integer not null,          -- participant order; breaks ties
  custom_amount     integer check (custom_amount >= 0),  -- custom mode: typed amount
  share_amount      integer not null default 0 check (share_amount >= 0),
  exact_numerator   numeric not null default 0,          -- exact share before rounding
  exact_denominator numeric not null default 1 check (exact_denominator > 0),
  primary key (expense_id, user_id)
);


-- derived: who owes which funder for this expense (rebuilt automatically)
create table expense_debts (
  expense_id  uuid not null references expenses(id) on delete cascade,
  debtor_id   uuid not null references profiles(id),
  creditor_id uuid not null references profiles(id),
  amount      integer not null check (amount > 0),
  primary key (expense_id, debtor_id, creditor_id),
  check (debtor_id <> creditor_id)
);
Rounding (NOTES.md 2026-12-13, replaces the per-column rounding below): each participant's exact share = their part of the subtotal (by mode, below) + an equal part of tax, service charge and tip, kept as a fraction. People who owe (not funders) are rounded up. Funders who took part share what is left of the total by exact share (rounded down, leftover rupees to the funder who paid most), never below 0. If the rounded-up shares exceed the total, the funders receive the extra, so shares can add up to slightly more than the total (user decision, exception to rule H). Implemented by split_expense() and mirrored by app/src/lib/split.ts.
How the three split modes give each person's part of the subtotal:
Mode
	item_amount
	extras_amount
	equal
	subtotal divided equally (exact fraction)
	tax, service and tip divided equally
	by_item
	sum of the person’s portions of each item
	tax, service and tip divided equally
	custom
	the amount typed for that person
	tax, service and tip divided equally
	How expense_debts is built for one expense: for each participant, net = amount paid minus share. People with a negative net owe money. People with a positive net are owed. Each debtor owes each creditor in proportion to what the creditor is owed, and any leftover rupee goes to the largest creditor, so the debts add up exactly.
6. Payments, edits and notifications
create table payments (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references groups(id) on delete cascade,
  payer_id      uuid not null references profiles(id),   -- the person who owes and paid
  receiver_id   uuid not null references profiles(id),   -- the funder
  amount        integer not null check (amount > 0),
  from_method_id uuid references payment_methods(id) on delete set null,  -- payer's account
  from_method    text,                  -- text copy "Title · number", kept if the method changes
  to_method_id   uuid references payment_methods(id) on delete set null,  -- funder's account
  to_method      text,
  note          text,
  status        payment_status not null default 'pending',
  reject_reason text,
  settlement_id uuid references settlements(id) on delete set null, -- set when created by a Total view settlement
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  check (payer_id <> receiver_id)
);


-- Total view (NOTES 2026-12-28): settle net balances between two people across all active shared groups
create table settlements (
  id              uuid primary key default gen_random_uuid(),
  payer_id        uuid not null references profiles(id),
  receiver_id     uuid not null references profiles(id),
  payer_name      text not null,
  receiver_name   text not null,
  amount          integer not null check (amount >= 0),
  from_method_id  uuid references payment_methods(id) on delete set null,
  from_method     text,
  to_method_id    uuid references payment_methods(id) on delete set null,
  to_method       text,
  note            text,
  status          settlement_status not null default 'pending',
  reject_reason   text,
  created_at      timestamptz not null default now(),
  responded_at    timestamptz,
  check (payer_id <> receiver_id)
);
-- unique partial index: at most one pending settlement per pair in either direction

create table settlement_lines (
  settlement_id uuid not null references settlements(id) on delete cascade,
  group_id      uuid not null references groups(id) on delete cascade,
  group_name    text not null,
  debtor_id     uuid not null references profiles(id),
  creditor_id   uuid not null references profiles(id),
  amount        integer not null check (amount > 0 and amount <= 10000000),
  primary key (settlement_id, group_id),
  check (debtor_id <> creditor_id)
);

create table settlement_bills (
  settlement_id uuid not null references settlements(id) on delete cascade,
  expense_id    uuid not null references expenses(id) on delete cascade,
  debtor_id     uuid not null references profiles(id),
  creditor_id   uuid not null references profiles(id),
  amount        integer not null check (amount > 0),
  primary key (settlement_id, expense_id, debtor_id, creditor_id),
  check (debtor_id <> creditor_id)
);


-- which expenses a payment covers (oldest first by default)
create table payment_allocations (
  payment_id uuid not null references payments(id) on delete cascade,
  expense_id uuid not null references expenses(id) on delete cascade,
  amount     integer not null check (amount > 0),
  primary key (payment_id, expense_id)
);


-- ledger_adjustments (for applying a Simplify result) is not created in v1: Simplify is a
-- preview only (NOTES.md 2026-12-13). Add it if applying is ever designed.


-- changes to the shared bill that need funder approval
create table expense_change_requests (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references expenses(id) on delete cascade,
  requested_by uuid not null references profiles(id),
  kind         text not null check (kind in ('edit','delete')),
  proposed     jsonb not null,          -- the new bill, same shape as create_expense input
  review_type  text check (review_type in ('not_on_bill', 'wrong_share')), -- null for normal edits
  reason       text check (reason is null or char_length(reason) <= 200),
  -- at most one pending request per expense (unique partial index)
  status       request_status not null default 'pending',
  created_at   timestamptz not null default now(),
  decided_at   timestamptz
);


create table expense_change_approvals (
  request_id uuid not null references expense_change_requests(id) on delete cascade,
  funder_id  uuid not null references profiles(id),
  decision   request_status not null default 'pending',  -- pending, approved or rejected
  reason     text,                                      -- why a funder rejected (max 200)
  decided_at timestamptz,
  primary key (request_id, funder_id)
);


-- audit trail visible to participants
create table expense_history (
  id         bigint generated always as identity primary key,
  expense_id uuid not null references expenses(id) on delete cascade,
  changed_by uuid not null references profiles(id),
  action     text not null,             -- created, edited, deleted, change_requested,
                                        -- change_approved, change_rejected, change_cancelled (locked: Phase 5)
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now()
);


create table notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  type       text not null,             -- member_joined, expense_added, change_requested, change_approved,
                                        -- change_rejected, payment_sent, payment_confirmed, payment_rejected,
                                        -- balance_overdue, settlement_sent, settlement_confirmed,
                                        -- settlement_rejected, settlement_outdated, member_added,
                                        -- members_added_summary, member_removed, member_declined_group,
                                        -- share_changed (check constraint)
  -- title = headline ("Ali added Dinner, Rs 1,200"); body = detail · group name; data.url = screen to open
  title      text not null,
  body       text not null,
  data       jsonb not null default '{}',   -- group_id, expense_id, payment_id for deep links
  is_read    boolean not null default false,
  pushed_at  timestamptz,               -- set once the push has been sent
  created_at timestamptz not null default now()
);
7. Derived views
Create every view with security_invoker = true so that Row Level Security still applies to whoever queries it.
-- net amount between two users in a group.
-- a_owes_b is positive when user_a owes user_b, negative when user_b owes user_a
create view pair_balances with (security_invoker = true) as
select group_id,
       least(debtor_id, creditor_id)    as user_a,
       greatest(debtor_id, creditor_id) as user_b,
       sum(case when debtor_id < creditor_id then amount else -amount end) as a_owes_b
from (
  select e.group_id, d.debtor_id, d.creditor_id, d.amount
    from expense_debts d join expenses e on e.id = d.expense_id
   where e.status <> 'deleted'
  union all
  select group_id, payer_id, receiver_id, -amount
    from payments where status = 'confirmed'
) t
group by group_id, least(debtor_id, creditor_id), greatest(debtor_id, creditor_id);


-- each member's overall position: positive = is owed money, negative = owes money
create view group_member_balances with (security_invoker = true) as
select group_id, user_id, sum(net) as net
from (
  select group_id, user_a as user_id, -a_owes_b as net from pair_balances
  union all
  select group_id, user_b as user_id,  a_owes_b as net from pair_balances
) x
group by group_id, user_id;


-- My Spending: NOT created as this view (Phase 7, NOTES 2026-12-18). It is the security definer
-- function my_spending(from, to), which returns only the caller's own share rows, so past shares
-- from groups they left still count; the app adds them up by month and category.
-- Original draft, for reference:
create view monthly_spending with (security_invoker = true) as
select s.user_id,
       date_trunc('month', e.expense_date)::date as month,
       e.category_id,
       sum(s.share_amount) as total
from expense_shares s
join expenses e on e.id = s.expense_id
where e.status <> 'deleted'
group by s.user_id, date_trunc('month', e.expense_date), e.category_id;
8. Functions and triggers
Name
	Type
	Purpose
	handle_new_user()
	Trigger on auth.users
	Creates the profiles row when someone signs up
	payment_methods_keep_one_default()
	Trigger on payment_methods
	First method becomes the default; making one the default clears the old one
	payment_methods_promote_default()
	Trigger on payment_methods
	Deleting the default makes the oldest remaining method the default
	generate_join_code()
	Function
	Random 10-character code without look-alike letters
	create_group(name)
	Function (security definer)
	Creates the group with a fresh code; the caller becomes creator and member
	join_group(code)
	Function (security definer; was Edge Function, NOTES.md 2026-12-12)
	Checks the code, archived, paused, and attempt limits (5 wrong per minute, 20 per hour); adds or re-activates the member; logs the attempt; returns a status. Join notifications come in Phase 6
	set_join_enabled(group_id, enabled)
	Function (security definer)
	Creator pauses or resumes joining
	leave_group(group_id)
	Function (security definer)
	Marks the member as left; a leaving creator hands the role to the longest-standing member. Refuses while the member's balance with anyone in the group (pair_balances) is not zero or a payment involving them is waiting
	is_group_member(group_id), shares_group_with(user_id)
	Functions (security definer)
	Membership checks used by RLS policies
	my_people(), set_person_favorite(person_id, on), set_person_nickname(person_id, nickname)
	Functions (security definer)
	Private People list (NOTES 2026-12-28): single-query lookup of people from non-deleted groups I am an active member of plus saved people, with live last_together_at (Recent is never stored) and phone only when shares_group is true; star/nickname mutations use a per-user advisory lock (max 50 favourites, 500 saved people) and delete empty rows
	people_i_can_add(group_id), add_group_members(group_id, people), create_group_with_people(name, people), answer_group_add(group_id, stay), remove_group_member(group_id, person)
	Functions (security definer)
	Direct add & member management (NOTES 2026-12-28, migration 20261229120000): shared direct_add_status() helper returns ok, already_member, left_before, setting_off, joining_paused, removed_by_creator, no_shared_group, or not_allowed (missing/deleted group only). Max 30 per action and 100 actual adds per 24h (over-limit people return limit_reached without losing the group). group_members.added_by and removed_by reference auth.users (not public.profiles) so PostgREST embedding stays unambiguous. answer_group_add(false) calls leave_group() so creator handoff always runs
	preview_bill_review(expense_id, type, amount), request_bill_review(expense_id, type, amount, reason), request_group_bill_reviews(group_id, reason)
	Functions (security definer)
	Bill review requests (NOTES 2026-12-28, migration 20261229120000): server-built proposals for 'not_on_bill' and 'wrong_share' (shared build_bill_review_proposal helper), max 3 per person per bill (excluding cancelled/outdated), required reject reason in decide_expense_change, share_changed notifications in perform_expense_change, and 14-day overdue-reminder pause in send_overdue_reminders
	regenerate_join_code(group_id)
	Function
	Issues a new code and invalidates the old one
	create_expense(payload jsonb)
	Function (security definer)
	The only way to add an expense: checks membership, whole rupees, payer amounts add up to the total, custom amounts or item prices add up to the subtotal, every participant is a current member, then calls split_expense
	split_expense(expense_id)
	Function (internal)
	Works out each share with the rounding rule above and rebuilds expense_debts
	add_category(name)
	Function (security definer)
	Creates a personal category (max 50) or returns the existing one with that name
	change_expense(expense_id, kind, proposed)
	Function (security definer)
	Edit or delete by someone on the bill. Applies at once when no other funder must approve, otherwise opens one pending request for the current funders
	decide_expense_change(request_id, approve, reason), cancel_expense_change(request_id)
	Functions (security definer)
	A funder approves or rejects (all funders must approve; the change applies on the last approval, re-checked); the requester can cancel
	validate_expense_payload, apply_expense_payload, perform_expense_change, expense_snapshot
	Functions (internal)
	Shared checks and writes for adding and editing; each change writes expense_history (no trigger)
	record_payment(group_id, receiver_id, amount, from_method, to_method, note), cancel_payment(payment_id)
	Functions (security definer)
	"I paid": at most what the payer owes that person in the group now, minus their waiting payments. The payer can cancel while it waits
	respond_payment(payment_id, confirm, reason)
	Function (security definer)
	The receiver confirms or rejects (reason required; null confirm refused). Confirm re-checks the amount, writes payment_allocations against the payer's bills with the receiver, oldest first (skipping bills already covered by a confirmed total settlement between them), locks each bill that receives money, marks its waiting change requests outdated and writes a 'locked' history row
	request_settlement(other, expected_amount, from_method, to_method, note), cancel_settlement(settlement_id), respond_settlement(settlement_id, confirm, reason)
	Functions (security definer)
	Total view (NOTES 2026-12-28): request, cancel or answer a cross-group total settlement between auth.uid() and one other person. Uses a shared pair advisory lock (lock_pair) with record_payment. Confirm locks covered bills in id order first, verifies none changed (else marks outdated and returns 'outdated'), inserts one confirmed payment per line, allocates oldest-first, and locks all covered bills with a private-safe history entry (no amount)
	lock_pair(u1, u2), bill_settled_between(expense_id, u1, u2)
	Functions (internal)
	Fixed-order pair advisory lock and check for bills already covered by a confirmed total settlement between two people
	pair_owed(group_id, debtor, creditor), method_label(method, owner)
	Functions (internal)
	Signed amount one person owes another in a group; text copy of a saved account
	my_pair_balances(group_id or null)
	Function (security definer)
	Private balances (NOTES 2026-12-19): only the pairs the caller is part of, in one group or all their groups. Users cannot read pair_balances or group_member_balances directly; server functions still do
	group_balance_summary(group_id)
	Function (security definer)
	Members only. Returns total_pending (E7), open_pairs, step_count and my_steps: Simplify (E6, preview, records nothing) is worked out for the whole group, but only the steps that include the caller are returned
	archive_group(group_id)
	Function (security definer)
	The creator archives a group when every balance is zero and nothing waits; joining stops
	notify_*()
	Triggers
	Insert notifications rows for each event (Phase 6 part A): notify_member_joined (group_members), notify_expense_added (expense_history 'created'), notify_change_requested (expense_change_approvals), notify_change_decided (expense_change_requests), notify_payment (payments). The person who caused an event is not notified. mark_notifications_read(ids or null for all) is how a user marks read
	send_overdue_reminders()
	pg_cron job, daily
	Creates reminders for balances open longer than the set number of days (Phase 6 part C, migration 20261217140000): the person who owes a funder in a group is reminded once the oldest bill not covered by confirmed payments was added 3+ days ago, then every 7 days, never while their I paid to that funder waits; archived groups skipped. pg_cron job 'evenly-overdue-reminders' daily at 13:00 UTC (18:00 PKT). send_overdue_reminders(0) treats today's bills as overdue, for testing
	register_device_token(token, platform) / remove_device_token(token)
	Functions (security definer)
	Save or forget this device for push (Phase 6 part B)
	notifications_request_push()
	Trigger on notifications insert
	Queues an HTTPS call (pg_net) to the Edge Function send-push with the notification id and a password from Vault (push_function_url, push_webhook_secret); never blocks the event
	9. Row Level Security summary
Table
	Read
	Write
	profiles
	Yourself, and anyone who is or was in a group you are an active member of (Friends dropped)
	Yourself (name and phone only)
	payment_methods
	Yourself, and members of your groups (same rule as profiles)
	Yourself
	device_tokens
	Yourself
	Yourself
	saved_people
	Yourself (owner_id = auth.uid()); the saved person never sees it (migration 20261228180000)
	Only through set_person_favorite and set_person_nickname
	friendships
	The two users involved
	Requester creates; addressee updates
	groups
	Active members
	Only through functions: create_group, set_join_enabled, regenerate_join_code (creator)
	group_members
	Active members of the same group
	Only through functions: create_group, join_group, leave_group
	join_attempts
	Nobody (functions only)
	join_group only
	expenses and related tables
	Members of the group
	Only through create_expense and change_expense / decide_expense_change / cancel_expense_change
	categories
	Built-in ones, your own, and any used in an expense in your groups
	Only through add_category
	payments
	Only the payer and the receiver, while members (NOTES 2026-12-19, migration 20261220120000)
	Only through record_payment, cancel_payment, respond_payment and respond_settlement
	payment_allocations
	Only the payer and the receiver of the linked payment (migration 20261228120000)
	System only (respond_payment, respond_settlement)
	settlements, settlement_lines, settlement_bills
	Only the payer and the receiver (migration 20261228120000)
	Only through request_settlement, cancel_settlement and respond_settlement
	expense_history
	Members of the group
	System only
	notifications
	Yourself
	System creates (triggers); you mark read through mark_notifications_read
	10. Indexes
* group_members (user_id) to list a user’s groups
* expenses (group_id, expense_date desc) for group screens
* expenses (status) where status is not deleted
* expense_shares (user_id, expense_id) for My Spending
* expense_debts (debtor_id) and (creditor_id)
* payments (group_id, status) and (receiver_id, status) for pending confirmations
* notifications (user_id, is_read, created_at desc) for the inbox
* friendships (addressee_id, status)
* join_attempts (user_id, created_at) for rate limiting
11. Seed data
Built-in categories (owner_id is null): Food, Groceries, Fuel, Travel, Hotel, Shopping, Entertainment, Other.
12. Open design points
* Simplify. Decided 2026-12-13: preview only in v1, nothing is recorded. Applying it would need ledger_adjustments and everyone's approval; not designed.
* Payment allocation. Decided 2026-12-13: payments are per group and per funder; on confirm they count against the payer's bills with that funder, oldest first (by bill date, then when added), and every bill that receives money locks, even if partly paid. Tested in the database tests.
* Rounding. Decided 2026-12-13 (see section 5 and NOTES.md): people who owe round up, funders absorb the rest, leftover debt rupees go to the largest creditor. Covered by unit tests and a database-vs-app comparison on random bills.
* Phone verification. phone_verified exists for later SMS or WhatsApp verification.
* Smaller units. If paisa ever matters, change amounts to paisa stored in bigint. All logic stays the same.