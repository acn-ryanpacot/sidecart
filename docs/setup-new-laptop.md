# Setting up SideCart on a new laptop

Everything needed to go from an empty Windows laptop to SideCart running on your Android
phone, with sign-in and household sync turned on. Work through it top to bottom; each part
ends with a check so you know it worked before moving on.

| Part                                                                     | What you get                          | Time                    |
| ------------------------------------------------------------------------ | ------------------------------------- | ----------------------- |
| [1. Tools](#1-install-the-tools)                                         | Node, Git, an editor                  | 15 min                  |
| [2. The code](#2-bring-the-code-across)                                  | The project on the new laptop         | 10 min                  |
| [3. Install and check](#3-install-and-check)                             | Tests passing                         | 10 min                  |
| [4. Try it quickly](#4-try-it-quickly-expo-go)                           | The app on your phone through Expo Go | 5 min                   |
| [5. Expo account and app build](#5-expo-account-and-a-development-build) | SideCart installed on your phone      | 30 min (mostly waiting) |
| [6. Supabase and Google](#6-sign-in-and-sync-supabase-and-google)        | Sign-in, sync and households          | 45 min                  |
| [7. Two-phone test](#7-the-two-phone-test)                               | The Phase 4b check                    | 15 min                  |

Parts 1–4 are enough to work on the app. Parts 5–7 are only needed for the features that
don't run in Expo Go (receipt scan, app icons, the budget notification, sign-in and sync).

## Accounts you'll need

| Account                                                    | Needed for                 | Cost                                                 |
| ---------------------------------------------------------- | -------------------------- | ---------------------------------------------------- |
| [GitHub](https://github.com) (or any way to copy a folder) | Moving the code            | Free                                                 |
| [Expo](https://expo.dev/signup)                            | Cloud builds (EAS)         | Free tier is enough for development                  |
| [Supabase](https://supabase.com/dashboard)                 | Sign-in, sync, households  | Free for testing; Pro (from $25/month) before launch |
| [Google Cloud](https://console.cloud.google.com)           | "Sign in with Google" only | Free                                                 |
| [Google Play Console](https://play.google.com/console)     | Publishing, later          | $25 once                                             |

Use the same Expo account on both laptops: the app's Android signing key lives in it.

## 1. Install the tools

1. **Node.js 24 LTS** from [nodejs.org](https://nodejs.org/en/download) (the Windows
   installer). The project was built and tested on Node 24; the tests need Node 22.5 or
   later because they use Node's built-in SQLite. npm comes with it.
2. **Git** from [git-scm.com](https://git-scm.com/download/win). Keep the default options.
   This also installs **Git Bash**.
3. **An editor:** [VS Code](https://code.visualstudio.com) works well, or the Claude desktop
   app's Code tab.
4. **On your Android phone:** install **Expo Go** from the Play Store (for part 4).

**Check** (in a new PowerShell window):

```powershell
node -v
```

```powershell
npm -v
```

```powershell
git --version
```

You should see `v24.x`, `11.x` and a Git version. If a command isn't found, close and reopen
PowerShell so it picks up the new install.

## 2. Bring the code across

The project is a Git repository on the old laptop that has never been pushed anywhere, so
copy it with one of these. Both keep the full history.

**Option A: a private GitHub repository (recommended; it's also your backup).**

On the old laptop:

1. On GitHub, create a new repository named `sidecart`. Make it **Private** and don't add a
   README, licence or .gitignore (the project has them).
2. In PowerShell, in `C:\sources\SideCart`:

   ```powershell
   git remote add origin https://github.com/<your-user>/sidecart.git
   ```

   ```powershell
   git push -u origin master
   ```

   If Git says there's no `master` branch, run `git branch --show-current` and push that name
   instead. The first push opens a browser window to sign in to GitHub.

On the new laptop:

```powershell
git clone https://github.com/<your-user>/sidecart.git C:\sources\SideCart
```

**Option B: a single file (no GitHub).**

On the old laptop, in `C:\sources\SideCart`:

```powershell
git bundle create sidecart.bundle --all
```

Copy `sidecart.bundle` to the new laptop (USB drive, OneDrive), then:

```powershell
git clone sidecart.bundle C:\sources\SideCart
```

**What doesn't come across, and doesn't need to:**

- `node_modules` (installed again in part 3) and `coverage`.
- `.env.local`, which holds your Supabase and Google values. It's kept out of Git on purpose.
  If you've already made one, copy it by hand; otherwise you'll make it in part 6.
- The browser preview's test data (it lives in the old laptop's browser).
- Claude's own notes about this project (they live in your user folder on the old laptop).
  Every decision is also in [`DECISIONS.md`](../DECISIONS.md), which does come across.

**Check:** `C:\sources\SideCart` has `package.json`, and `git log --oneline` shows the
Phase 4b-2 commit at the top.

## 3. Install and check

In PowerShell, in `C:\sources\SideCart`:

```powershell
npm ci
```

`npm ci` installs exactly the versions in `package-lock.json`, the same ones as on the old
laptop. Then run everything CI runs:

```powershell
npm run ci
```

**Check:** it ends without errors, with all Jest tests passing and the server rules ending
in `0 failed`. If it fails here before you've changed anything, the setup is off (usually the
Node version), not the code.

## 4. Try it quickly (Expo Go)

```powershell
npm start
```

Scan the QR code in the terminal with the Expo Go app on your phone. Phone and laptop must be
on the same Wi-Fi. If they can't be (for example on a work network that blocks it), stop it
with Ctrl+C and run `npx expo start --tunnel` instead.

**Check:** SideCart opens on the onboarding screen. Everything up to level 4 works in Expo
Go. Receipt scan, app icons, the budget notification and sign-in need part 5.

For quick screen checks on the laptop itself there's also a web preview; see the
[README](../README.md#run).

## 5. Expo account and a development build

A development build is your own installable copy of SideCart that still loads code live from
the laptop, like Expo Go, but includes every native feature the app uses. Builds run in
Expo's cloud, so you don't need Android Studio.

1. Sign in to the Expo CLI (with the same account as before, if you already used one):

   ```powershell
   npx eas-cli@latest login
   ```

2. **First time only: link the project to Expo.** Skip this if `app.config.ts` already has an
   `extra.eas.projectId` line.

   ```powershell
   npx eas-cli@latest init
   ```

   It creates the project on expo.dev and prints its **project ID**. Because SideCart's config
   is a TypeScript file, the CLI can't write the ID itself: add it to `app.config.ts` by hand,
   just above the final `})`:

   ```ts
   extra: {
     eas: { projectId: '<the id it printed>' },
   },
   ```

   Commit that change; the ID isn't secret.

3. Start the build:

   ```powershell
   npx eas-cli@latest build --platform android --profile development
   ```

   The first build asks to create an Android signing key: say yes, and Expo stores it in your
   account. A build takes 10–20 minutes on the free tier; you can close the terminal and
   follow it on [expo.dev](https://expo.dev).

4. **Install it:** when it finishes, open the build's link on your phone (or scan the QR code
   in the terminal), tap **Install**, and allow installs from your browser if Android asks.
5. **Run it:**

   ```powershell
   npm start
   ```

   Open the **SideCart** app you just installed (not Expo Go). It finds the dev server on the
   same Wi-Fi, or scan the QR code in the terminal.

You only need a new development build when native code changes (a new native package, or a
change to `app.config.ts` plugins). Ordinary code changes load live.

**Check:** SideCart opens from its own icon, and **Settings → Look and feel** can change the
app icon.

## 6. Sign-in and sync (Supabase and Google)

Follow [setup-sync.md](setup-sync.md). It covers making the Supabase project, the email
sign-in code, optional Google sign-in, and putting the values in `.env.local` (for
development) and in EAS (for cloud builds). The development build from part 5 doesn't need
rebuilding: restart `npm start` and it picks up `.env.local`.

## 7. The two-phone test

This is the spec's Phase 4b check. It's in [setup-sync.md, part 6](setup-sync.md#6-check-it).
You need two Android phones with the development build, and two email addresses.

## When something goes wrong

| What you see                                     | What to do                                                                                                                                                       |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci` fails with a Node version error         | Install Node 24 LTS and open a new PowerShell window.                                                                                                            |
| The phone can't reach the dev server             | Same Wi-Fi on both, or run `npx expo start --tunnel`.                                                                                                            |
| "Sign-in isn't set up in this build of SideCart" | `.env.local` is missing or wasn't loaded: check it, then restart `npm start`. In a cloud build, the EAS environment variables are missing; add them and rebuild. |
| The sign-in email never arrives                  | See [setup-sync.md, troubleshooting](setup-sync.md#troubleshooting).                                                                                             |
| `eas build` complains about the project ID       | Do part 5, step 2.                                                                                                                                               |
