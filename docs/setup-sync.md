# Setting up sign-in, sync and households (Supabase)

SideCart works fully without this. These steps turn on the level 6 **Account and sync**
screen: sign-in with an emailed code (or Google), sync across your own phones, and households
that share stores, prices, lists and live runs.

Doing this on a new laptop? Start with [setup-new-laptop.md](setup-new-laptop.md); it sends you
here at the right point.

| Part                                                           | What it does                    | Needed?  |
| -------------------------------------------------------------- | ------------------------------- | -------- |
| [1. Create the project](#1-create-the-supabase-project)        | A Supabase project for SideCart | Yes      |
| [2. Create the database](#2-create-the-database)               | Tables, rules and live updates  | Yes      |
| [3. Email sign-in](#3-email-sign-in)                           | Sign-in with an emailed code    | Yes      |
| [4. Google sign-in](#4-google-sign-in-optional)                | "Sign in with Google"           | Optional |
| [5. Give the values to the app](#5-give-the-values-to-the-app) | `.env.local` and EAS            | Yes      |
| [6. Check it](#6-check-it)                                     | One phone, then two             | Yes      |

**How it fits together.** The app keeps everything in its own database on the phone, and works
the same signed out or offline. When signed in, it sends changes to Supabase and fetches other
phones' changes. Supabase's database rules decide who can read what, so the two values the
app needs (the project URL and the publishable key) are safe to ship inside the app. Never put
the **secret** key or the database password in the app or in Git.

## 1. Create the Supabase project

1. Sign up or sign in at [supabase.com/dashboard](https://supabase.com/dashboard). Your
   account comes with an organization; the free plan allows 2 active projects.
2. Click **New project** and fill in:
   - **Name:** `sidecart` (or `sidecart-dev` if you'll make a separate one for launch).
   - **Database password:** click **Generate a password** and save it in your password
     manager. The app never uses it, but you'll need it if you ever connect a database tool.
   - **Region:** the closest to the Philippines, which is **Singapore** (Southeast Asia).
     This can't be changed later.
   - If the form shows security options, leave the **Data API** on: the app talks to the
     database through it. The project's own setup turns on row-level security for its tables.
3. Click **Create new project** and wait a minute or two while it starts.

**Free plan note:** a free project **pauses after a week without use**. If sign-in suddenly
stops working after a quiet week, open the dashboard and click **Restore**. Before launch,
move to the Pro plan (from $25/month), which doesn't pause.

## 2. Create the database

SideCart's server setup is two SQL files in [`supabase/migrations`](../supabase/migrations).
Run them once, in order, in the dashboard's SQL Editor. No command-line tools needed.

1. In the project, open **SQL Editor** (left sidebar) and start a new query.
2. Open [`20261214000000_sync.sql`](../supabase/migrations/20261214000000_sync.sql) in your
   editor, copy **all** of it, paste it into the SQL Editor and click **Run**. It should end
   with "Success. No rows returned".
3. Start another new query and do the same with
   [`20261215000000_households.sql`](../supabase/migrations/20261215000000_households.sql).
   This one adds invites and household management and turns on live updates (Realtime) for
   shared runs.

Run each file once only. Running it again fails with "already exists"; that's harmless, it
just means it's done.

**Check:**

- **Table Editor** lists four tables: `households`, `household_members`, `household_invites`
  and `sync_rows`. Each shows as protected by row-level security (no "RLS disabled" warning).
- **Database → Publications → supabase_realtime** includes `sync_rows`.

**If you change the server setup later:** add a new file to `supabase/migrations` with a later
date in its name, run `npm run test:server` on the laptop, then run just the new file in the
SQL Editor.

## 3. Email sign-in

The app asks for an email address, Supabase emails a code, and the person types it in. The
same email also has a link that opens the app directly.

### 3a. Make the emails show the code

Supabase sends one of two emails: **"Confirm sign up"** to someone signing in for the first
time, and **"Magic link or OTP"** to someone who's signed in before. Both need the code.

1. Open **Authentication → Emails** (the **Templates** tab).
2. Open **Confirm sign up**. Set the subject to `Your SideCart sign-in code` and replace the
   body with:

   ```html
   <h2>Welcome to SideCart</h2>
   <p>Type this code in the app to finish signing in:</p>
   <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px">{{ .Token }}</p>
   <p>Or, on your phone, <a href="{{ .ConfirmationURL }}">tap here to sign in</a>.</p>
   <p>If you didn't ask for this, you can ignore this email.</p>
   ```

3. Click **Save**, then do the same for **Magic link or OTP**, with the heading
   `Your SideCart sign-in code` instead of the welcome line.

The code is valid for 1 hour (**Authentication → Sign In / Providers → Email → Email OTP
expiration**), and a person can ask for a new one once a minute. The app accepts codes of 6 to
10 digits, so the default length is fine.

### 3b. Let the email link open the app

1. Open **Authentication → URL Configuration**.
2. Set **Site URL** to `sidecart://auth-callback`. (It's the fallback address for email links.
   SideCart has no website, so the app is the right place.)
3. Under **Redirect URLs**, click **Add URL** and add `sidecart://**`. Save.

### 3c. Sending email to more than a test address

Supabase's built-in email sender is for trying things out only: it sends **at most 2 emails an
hour**, and **only to people on your Supabase organization's team**. Anyone else gets
"Email address not authorized".

- **To test with just yourself:** nothing to do. Sign in with the email you use for Supabase.
- **For the two-phone household test** you need a second address that can receive email.
  Either add it to your team (**Organization settings → Team → Invite**; that person can then
  see the dashboard), or set up your own sender as below.
- **Before anyone else uses the app**, set up your own sender:
  1. Pick an email service with SMTP. For testing, a Gmail account with an **app password**
     works (Google Account → **Security → 2-Step Verification → App passwords**; host
     `smtp.gmail.com`, port `465`). For launch, use a transactional email service (for
     example Resend, Brevo or Amazon SES) with an address on a domain you own, so emails don't
     land in spam.
  2. In Supabase, open **Authentication → Emails → SMTP Settings**, turn on **Enable custom
     SMTP**, fill in the sender address, sender name `SideCart`, host, port, username and
     password, and save.
  3. The limit goes up to 30 emails an hour. You can change it under **Authentication → Rate
     Limits**.

## 4. Google sign-in (optional)

Google sign-in uses the phone's own Google account picker, so it only works in an installed
build (development or release), not in Expo Go or the browser. Email sign-in is enough to
test everything, so you can leave this until later.

You'll make two Google "OAuth clients": a **Web** one (Supabase checks sign-ins against it)
and an **Android** one (tells Google the sign-in really comes from SideCart).

1. **Find SideCart's signing fingerprint.** On the laptop, in the project folder:

   ```powershell
   npx eas-cli@latest credentials
   ```

   Choose **Android**, then the **development** profile. It shows the Android keystore; copy
   its **SHA-1 fingerprint** (a string like `AB:CD:12:…`). EAS uses the same key for all your
   builds unless you've set up others. You need to have made at least one build (part 5 of
   the new-laptop guide) for the key to exist.

2. Open [Google Cloud console](https://console.cloud.google.com), create a project named
   `SideCart` and select it.
3. Set up the consent screen. It's under **APIs & Services → OAuth consent screen**; newer
   consoles call it **Google Auth Platform** with **Branding**, **Audience** and **Clients**
   pages.
   - App name `SideCart`, your support email, and your email as developer contact.
   - Audience: **External**.
   - While the app is in **Testing**, only the addresses listed under **Test users** can
     sign in, so add your own and your test household member's. Publish the app (Audience →
     **Publish app**) before release.
   - Scopes: the defaults (email, profile, openid) are all SideCart uses.
4. Under **Clients** (or **Credentials → Create credentials → OAuth client ID**):
   - Create one of type **Web application**, named `SideCart web`. No URLs needed. Copy its
     **Client ID** and **Client secret**.
   - Create one of type **Android**, named `SideCart Android (EAS)`. Package name
     `com.sqd.sidecart`, SHA-1 from step 1.
   - Later, when you publish on Google Play, create another **Android** client with the SHA-1
     of the **app signing key** from Play Console (**Test and release → Setup → App signing**,
     or **App integrity** in some versions). Play re-signs the app, so installs from the Play
     Store use that key.
5. In Supabase, open **Authentication → Sign In / Providers → Google** and turn it on:
   - **Client IDs:** the **Web** client ID first, then the Android one(s), separated by commas.
   - **Client Secret:** the Web client's secret.
   - Save. If sign-in later fails with an error mentioning a **nonce**, come back and turn on
     **Skip nonce check**.

The app only needs the **Web** client ID; see the next part.

## 5. Give the values to the app

From Supabase you need the **Project URL** and the **publishable key**. Find both with the
**Connect** button at the top of the project, or under **Project Settings → API Keys**. The
publishable key starts with `sb_publishable_`. Don't use the **secret** key, and don't use the
older "anon" key, which Supabase is retiring in 2027.

### For development (your laptop)

When you run `npm start`, the app's code is built on your laptop, so it reads the values from a
local file:

1. In the project folder, copy `.env.example` to `.env.local`:

   ```powershell
   Copy-Item .env.example .env.local
   ```

2. Open `.env.local` and fill in:

   ```bash
   EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<web client id>.apps.googleusercontent.com
   ```

   Leave out the Google line if you skipped part 4.

3. Stop `npm start` (Ctrl+C) and start it again. The development build you already have picks
   the values up; there's no need to rebuild it.

Git ignores `.env.local`, so it stays on this laptop. Keep a copy in your password manager.

### For cloud builds (preview and Play Store)

Preview and production builds are built entirely in Expo's cloud, which can't see
`.env.local`. Give EAS the same values, once:

```powershell
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://<project-ref>.supabase.co --environment development --environment preview --environment production --visibility plaintext
```

```powershell
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_... --environment development --environment preview --environment production --visibility plaintext
```

```powershell
npx eas-cli@latest env:create --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value <web client id>.apps.googleusercontent.com --environment development --environment preview --environment production --visibility plaintext
```

Or add them on [expo.dev](https://expo.dev): your project → **Environment variables** →
**Add variable**, ticking all three environments with visibility **Plain text**. They're public
by design, so plain text is right. Check with `npx eas-cli@latest env:list --environment
preview`.

`eas.json` tells each build profile which set to use. After changing a value, make a new
build.

## 6. Check it

You'll need the development build from part 5 of the new-laptop guide, installed on your
phone. To get to level 6 quickly on a test phone, finish a run with a large budget and a small
spend.

### One phone

1. Run `npm start` and open SideCart on the phone.
2. Open **Settings → Account and sync**. It should show the sign-in form, not "Sign-in isn't
   set up in this build".
3. Enter your email and tap **Email me a code**. Type the code from the email and tap
   **Sign in**.
4. The screen shows your email and "Last synced just now".
5. In Supabase, **Table Editor → sync_rows** now has rows (your stores, runs and so on), and
   **Authentication → Users** lists you.

### Two phones, same person

1. On a second phone with the development build, sign in with the **same** email.
2. Your stores, runs and lists appear within a few seconds. **Sync now** forces it.

### Two phones, a household (the Phase 4b check)

You need a second email address that can receive codes (see part 3c).

1. **Phone A** (level 6): **Account and sync → Invite someone**. Note the 8-character code,
   or tap **Share invite**.
2. **Phone B**, signed out:
   - Below level 6: on the locked **Account and sync** screen, type the code and tap
     **Continue**, then sign in with the second email.
   - At level 6, or already signed in: under **Have an invite code?**, type it and tap
     **Join household**.
3. Both phones list both members, and B shows A's stores.
4. **Shared run:** start a run on A. B's dashboard shows **Join this run**; tap it.
5. Add an item on A: it appears on B within about 2 seconds. Add one on B: it appears on A.
6. Finish the run on either phone. It ends on both, and the savings count toward the level of
   whoever finished it. Both dashboards show the **household total**.
7. **Leaving:** on B, **Leave household**. B keeps its copy; new things from A no longer
   arrive.

If step 5 takes longer than about 2 seconds, note how long and on which networks; the target
is in [DECISIONS.md](../DECISIONS.md) under Phase 4b-2.

## Troubleshooting

| What you see                                     | Cause and fix                                                                                                                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| "Sign-in isn't set up in this build of SideCart" | The app has no Supabase values. Check `.env.local` and restart `npm start`; for a cloud build, check the EAS variables and rebuild.            |
| "Email address not authorized" or no email       | The built-in sender only mails your Supabase team, 2 an hour. Set up SMTP (part 3c). Check spam too.                                           |
| The email has a link but no code                 | That template still lacks `{{ .Token }}`. Edit **both** templates (part 3a).                                                                   |
| "Token has expired or is invalid"                | Codes last an hour and only the newest one works. Ask for a new code.                                                                          |
| Sign-in stopped working after a quiet week       | The free project paused. Open the dashboard and click **Restore**.                                                                             |
| Google: "DEVELOPER_ERROR" or code 10             | The Android client's SHA-1 or package name doesn't match the build. Check part 4, step 1. Play Store installs need the Play app-signing SHA-1. |
| Google: an error about a nonce                   | Turn on **Skip nonce check** in the Supabase Google provider.                                                                                  |
| Google: "access blocked" for a tester            | The app is in Testing and that address isn't a **Test user**.                                                                                  |
| Shared-run changes only show after **Sync now**  | Live updates aren't on. Check **Database → Publications → supabase_realtime** includes `sync_rows`; if not, run the second SQL file again.     |
| Invite code "isn't valid"                        | Codes work once and expire after 7 days. Make a new one.                                                                                       |

## Before release

- Move the Supabase project to Pro so it doesn't pause, and set up your own email sender
  (part 3c).
- Publish [`privacy-policy.md`](privacy-policy.md) and
  [`account-deletion.md`](account-deletion.md) at public URLs (for example GitHub Pages), fill
  in the support email placeholders, and put the URLs in the Play Console listing and the
  **Data safety** form.
- Data safety answers for sign-in: collects **email address** (account management) and
  **purchase history** (app functionality), encrypted in transit, users can request deletion,
  not shared with third parties, not used for ads.
- Publish the Google consent screen and add the Play app-signing SHA-1 client (part 4).
- `npm run test:server` checks the database rules against an in-memory Postgres; run it after
  any change in `supabase/migrations`.
