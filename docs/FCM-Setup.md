# Push notifications with Firebase Cloud Messaging (FCM)

Built in **Phase 6 part B**. This page explains how push fits into Evenly and the one-time setup.

## How it fits together

```
Something happens (bill added, I paid, confirmed...)
  -> a database trigger inserts a row into `notifications`            (this is also the Inbox)
  -> trigger `notifications_push` queues an HTTPS call (pg_net) to the Edge Function `send-push`
     with the notification id and a password kept in Supabase Vault
  -> send-push checks the password, reads the row and the user's `device_tokens`
  -> send-push calls the FCM HTTP v1 API with the Firebase service account, one message per device
  -> the app's service worker (app/src/sw.ts) shows it; tapping opens the group, bill or Balances
  -> send-push sets notifications.pushed_at (each row is pushed once) and deletes dead tokens
```

If push is not set up (no Vault values, no secrets, no Firebase values in the app), nothing breaks:
the Inbox still gets every notification.

There are two kinds of Firebase credentials, and they must not be mixed up:

| Credential | Where it goes | Secret? |
|---|---|---|
| Web app config (apiKey, projectId, messagingSenderId, appId) + **VAPID public key** | `app/.env.local` as `VITE_FIREBASE_*` | No. These identify the app; they are safe in the browser. |
| **Service account JSON** (private key) | Supabase Edge Function secret `FCM_SERVICE_ACCOUNT` only | **Yes.** Never in the app, never in git, never in chat. |

## One-time setup

### 1. Firebase project
1. https://console.firebase.google.com → **Create a project** → name `evenly` (Google Analytics off).
2. Gear icon → **Project settings → General → Your apps →** `</>` (Web). Name it `Evenly PWA`, no Hosting, **Register app**.
3. From the `firebaseConfig` it shows, copy into `app/.env.local`:
   `VITE_FIREBASE_API_KEY` (apiKey), `VITE_FIREBASE_PROJECT_ID` (projectId),
   `VITE_FIREBASE_MESSAGING_SENDER_ID` (messagingSenderId), `VITE_FIREBASE_APP_ID` (appId).
4. **Cloud Messaging** tab → **Web Push certificates → Generate key pair**. Copy the key into `VITE_FIREBASE_VAPID_KEY`.
5. **Service accounts** tab → **Generate new private key**. Keep the downloaded JSON file outside the repo.

### 2. Database (Supabase SQL Editor)
1. Paste and run `supabase/migrations/20261217120000_push.sql`.
2. Run this, with your project ref (the part before `.supabase.co` in `VITE_SUPABASE_URL`):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/send-push', 'push_function_url');
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_webhook_secret');
   ```
3. Show the password you just made (you need it in step 3.3):
   ```sql
   select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
   ```

### 3. Edge Function (Supabase dashboard)
1. **Edge Functions → Deploy a new function → Via Editor.** Name it exactly `send-push`. Replace the
   sample code with all of `supabase/functions/send-push/index.ts` and **Deploy**.
2. Open `send-push` → **Details** (or Settings) → turn **off** "Verify JWT" / "Enforce JWT
   verification", and save. The database calls it with the password instead of a login.
3. **Edge Functions → Secrets** → add:
   - `PUSH_WEBHOOK_SECRET` = the password from step 2.3
   - `FCM_SERVICE_ACCOUNT` = the whole content of the service account JSON file (open it in
     Notepad, select all, copy, paste)

   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are already provided to functions by Supabase.

(Alternative with the CLI: `npx supabase functions deploy send-push` uses `supabase/config.jsonc`,
where `verify_jwt` is already off for this function.)

### 4. Turn it on in the app
Restart `npm run dev` (it reads `.env.local` at start), log in, open **Inbox**, tap
**Turn on notifications**, and allow. Each device is turned on once; logging out removes it.

## Platform limits to know

- **Computer (Chrome, Edge):** works on `http://localhost:5173` and on the hosted https site.
- **Android Chrome:** needs the https site (hosting comes with the Beta phase). Works installed or not.
- **iPhone:** web push only works when the app has been **added to the Home Screen** (iOS 16.4 or
  later) from the https site. In Safari tabs the Inbox explains this instead of offering the button.
- **Later, with Capacitor:** native push uses the same Firebase project. Android needs
  `google-services.json`; iPhone needs an Apple Push Notification key (.p8) uploaded to Firebase.
  The backend stays the same; only `platform` in `device_tokens` changes to `android` / `ios`.

## Troubleshooting

- **No push, but the Inbox has it:** Supabase dashboard → Edge Functions → `send-push` → Logs.
  401 = the two passwords differ (Vault vs `PUSH_WEBHOOK_SECRET`) or "Verify JWT" is still on.
  "Push is not set up" = `FCM_SERVICE_ACCOUNT` is missing or not the whole JSON file.
- **No call reaches the function:** SQL Editor → `select * from net._http_response order by created desc limit 5;`
- **Blocked in the browser:** allow notifications for the site in the browser's site settings.

## Cost

FCM is free with no message limits for this kind of use.
