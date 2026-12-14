# Setting up sign-in and sync (Phase 4b)

SideCart works fully without this. These steps turn on the level 6 **Account and sync**
screen: sign-in with an emailed code or Google, and sync across your phones.

You need: a free [Supabase](https://supabase.com) account, a
[Google Cloud](https://console.cloud.google.com) account (for Google sign-in only), and the
Expo account used for EAS builds.

## 1. Create the Supabase project

1. In Supabase, create a project. Pick the **Southeast Asia (Singapore)** region; it's the
   closest to the Philippines. Save the database password somewhere safe.
2. Open **SQL Editor** and run each file in
   [`supabase/migrations`](../supabase/migrations), oldest first:
   [`20261214000000_sync.sql`](../supabase/migrations/20261214000000_sync.sql), then
   [`20261215000000_households.sql`](../supabase/migrations/20261215000000_households.sql)
   (households, invites, and live updates through Realtime). (Or with the Supabase CLI: `npx supabase link --project-ref <ref>` then
   `npx supabase db push`.)
3. Open **Project Settings → API Keys** and copy the **Project URL** and the
   **publishable key** (starts with `sb_publishable_`). Don't use the secret key in the app.

The free plan pauses a project after a week without use; open the dashboard to wake it.
Plan on the paid plan before launch.

## 2. Email sign-in

1. **Authentication → Sign In / Providers → Email**: keep it on.
2. **Authentication → Emails → Magic Link** template: make sure the email shows the code as
   well as the link, for example:

   ```html
   <h2>Your SideCart sign-in code</h2>
   <p>Type this code in the app: <strong>{{ .Token }}</strong></p>
   <p>Or, on your phone, <a href="{{ .ConfirmationURL }}">tap here to sign in</a>.</p>
   ```

3. **Authentication → URL Configuration → Redirect URLs**: add `sidecart://auth-callback`.
   The app accepts codes of 6 to 10 digits, so the default code length is fine.
4. Supabase's built-in email service only sends a few emails an hour. Before inviting
   testers, set up your own SMTP sender under **Authentication → Emails → SMTP Settings**.

## 3. Google sign-in (optional)

Google sign-in uses the phone's own Google account picker, so it only works in an installed
build (development or release), not in Expo Go or the browser.

1. In Google Cloud, create a project and set up the **OAuth consent screen** (External,
   app name SideCart, your support email).
2. **Credentials → Create credentials → OAuth client ID → Web application.** No redirect URLs
   needed. Copy its **client ID** and **client secret**.
3. **Create another OAuth client ID → Android.** Package name `com.sqd.sidecart`. For the
   SHA-1 fingerprint, run `npx eas-cli@latest credentials`, pick Android → the build profile,
   and copy the keystore's SHA-1. Make one Android client per signing key: the development
   build's key, and later the **app signing key** from Google Play Console
   (**Test and release → App integrity**).
4. In Supabase, **Authentication → Sign In / Providers → Google**: turn it on, paste the
   Web client's ID and secret, and add every client ID (Web first, then the Android ones)
   in **Client IDs**, comma-separated. If sign-in fails with a nonce error, turn on
   **Skip nonce check**.

## 4. Give the values to the app

For local development, copy `.env.example` to `.env.local` (git ignores it) and fill in:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<web client id>.apps.googleusercontent.com
```

Restart `npm start` after changing it. EAS cloud builds don't see `.env.local`; add the same
three values as EAS environment variables (Expo dashboard → project → **Environment
variables**, or `npx eas-cli@latest env:create`) for the development, preview and production
environments.

## 5. Check it

1. Build and install a development build (see the README), reach level 6, open
   **Settings → Account and sync** and sign in with your email.
2. On a second phone, sign in with the same email. Your stores, runs and lists should appear
   within a few seconds; **Sync now** forces it.
3. **Household and shopping together:** on phone A (level 6) open **Account and sync →
   Invite someone** and share the code. On phone B, signed in with another email, enter it
   under **Have an invite code?** (or on the locked account screen, below level 6). Start a
   run on A; B's dashboard offers **Join this run**. Items added on either phone should show
   on the other within about 2 seconds.
4. `npm run test:server` checks the database rules against an in-memory Postgres; run it after
   changing anything in `supabase/migrations`.

## Before release

- Publish [`docs/privacy-policy.md`](privacy-policy.md) and
  [`docs/account-deletion.md`](account-deletion.md) at public URLs (for example GitHub Pages)
  and put the URLs in the Play Console listing and **Data safety** form.
- Data safety answers for sign-in: collects **email address** (account management) and
  **purchase history** (app functionality), encrypted in transit, users can request deletion,
  not shared with third parties, not used for ads.
