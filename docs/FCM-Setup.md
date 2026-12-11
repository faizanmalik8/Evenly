# Push notifications with Firebase Cloud Messaging (FCM)

Push is built in **Phase 6**. This page explains how FCM fits into Evenly and what you need to prepare. Nothing here is wired up yet; `.env.example` only has empty placeholders.

## How it fits together

```
Something happens (expense added, I paid, confirmed...)
  -> a database trigger inserts a row into `notifications`     (this is also the in-app Inbox)
  -> a Supabase Database Webhook calls the Edge Function `send-push`
  -> send-push reads the user's tokens from `device_tokens`
  -> send-push calls the FCM HTTP v1 API with the Firebase service account
  -> FCM delivers to the phone / browser
  -> send-push sets notifications.pushed_at, and deletes tokens FCM reports as dead
```

Tapping a push opens the exact screen, using `notifications.data` (group_id, expense_id, payment_id).

There are two kinds of Firebase credentials, and they must not be mixed up:

| Credential | Where it goes | Secret? |
|---|---|---|
| Web app config (apiKey, projectId, messagingSenderId, appId) + **VAPID public key** | `app/.env.local` as `VITE_FIREBASE_*` | No. These identify the app; they are safe in the browser. |
| **Service account JSON** (private key) | Supabase Edge Function secret only: `npx supabase secrets set FCM_SERVICE_ACCOUNT="$(Get-Content key.json -Raw)"` | **Yes.** Never in the app, never in git. |

## One-time setup (you can do this before Phase 6)

1. Go to https://console.firebase.google.com, **Add project**, name it `evenly` (Google Analytics is not needed).
2. **Project settings → General → Your apps → Add app → Web** (`</>` icon). Name it `Evenly PWA`. Copy the config values into `app/.env.local`:
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
3. **Project settings → Cloud Messaging → Web Push certificates → Generate key pair.** Copy the public key into `VITE_FIREBASE_VAPID_KEY`.
4. **Project settings → Service accounts → Generate new private key.** Keep the downloaded JSON file safe and outside the repo. In Phase 6 it is stored as a Supabase secret (see the table above).

## What gets built in Phase 6

App (PWA):
- `firebase` JS SDK, messaging module only.
- After the user taps a clear "Turn on notifications" button (browsers block permission prompts that are not triggered by a tap), call `getToken(messaging, { vapidKey, serviceWorkerRegistration })` and upsert the token into `device_tokens` with `platform = 'web'`.
- The PWA service worker switches to `injectManifest` so it can also receive background pushes and handle `notificationclick` (open the deep link).
- Tokens are refreshed on app start and removed on log out.

Backend:
- Edge Function `supabase/functions/send-push`: gets an OAuth access token from the service account, sends one FCM v1 message per device token, records `pushed_at`, deletes tokens that return `UNREGISTERED` / `NOT_FOUND`.
- A Database Webhook on `notifications` INSERT calls it. The daily pg_cron overdue job (F3) inserts notifications and reuses the same path.

## Platform limits to know

- **Android Chrome:** web push works for the PWA, installed or not.
- **iPhone:** web push only works when the PWA has been **added to the Home Screen** (iOS 16.4 or later). In Safari tabs it does not work.
- **Later, with Capacitor:** native push uses the same Firebase project. Android needs `google-services.json` from Firebase; iPhone needs an Apple Push Notification key (.p8) uploaded to Firebase (needs the Apple Developer account). The backend stays the same; only `platform` in `device_tokens` changes to `android` / `ios`.

## Cost

FCM is free with no message limits for this kind of use.
