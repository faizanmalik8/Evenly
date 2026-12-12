# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Evenly: applying migrations to the hosted dev project

Run these from the repo root (`E:\Evenly`). The CLI asks for your database password; it is never stored in the repo.

1. `supabase login` (opens the browser once)
2. `supabase link --project-ref <your-project-ref>` (the ref is the part before `.supabase.co` in your URL)
3. `supabase db push` (applies everything in `migrations/` that is not applied yet)

Dashboard settings used by the app (Authentication):

- Sign In / Providers -> Email -> **Confirm email: off** (no email verification for now, NOTES.md)
- URL Configuration -> Site URL `http://localhost:5173`, Redirect URLs `http://localhost:5173/**` (password reset links)
