# SideCart

_Your shopping side quest._ Set a grocery budget, add items as you shop, watch what's left, and
turn what you don't spend into savings that level you up.

Expo (SDK 58) + React Native + TypeScript (strict). Android first; iOS later from the same code.

## Requirements

- Node.js 24 (repository tests use the built-in `node:sqlite`)
- npm 11
- For running on a device: Android Studio emulator or an Android phone, plus a
  [development build](https://docs.expo.dev/develop/development-builds/introduction/) or Expo Go
- For end-to-end tests: [Maestro](https://maestro.mobile.dev)

## Setup

```bash
npm ci
```

Setting up on a new laptop, or turning on sign-in and sync? Follow
[docs/setup-new-laptop.md](docs/setup-new-laptop.md) start to finish; it links to
[docs/setup-sync.md](docs/setup-sync.md) for Supabase and Google.

## Run

```bash
npm start          # Expo dev server; press "a" for Android
npm run android    # start and open on a connected Android device/emulator
```

Most of the app runs in Expo Go (scan the QR code). Two level 5 tools need a
[development build](https://docs.expo.dev/develop/development-builds/introduction/) because they
use native modules Expo Go doesn't include: **receipt scan** (`expo-text-extractor`, on-device ML
Kit) and **switching the app icon** (`expo-alternate-app-icons`). In Expo Go they show "needs the
installed app". Build one with:

```bash
npx eas-cli@latest build --platform android --profile development
```

The remaining-budget notification (Settings, Android) uses local notifications only. Test it on a
development build; it hasn't been checked in Expo Go.

**Sign-in and sync (level 6)** need a Supabase project and, for Google sign-in, a Google Cloud
OAuth setup. Copy `.env.example` to `.env.local` and follow [docs/setup-sync.md](docs/setup-sync.md).
Without them the app works as before and the account screen says sign-in isn't set up.

**Web preview (for quick UI checks only):** expo-sqlite on web needs `SharedArrayBuffer`, which
browsers only allow on cross-origin-isolated pages. Run `npm run web` (port 8081) and, in a second
terminal, `npm run web:isolated`, then open http://localhost:8082. Android is the target platform;
web is not shipped.

## Test

```bash
npm test                 # all Jest tests
npm run test:coverage    # with coverage (domain/ must stay ≥ 95%)
npm run lint             # ESLint + Prettier
npm run typecheck        # tsc --noEmit
npm run test:server      # Supabase access rules, on an in-memory Postgres
npm run ci               # lint + typecheck + coverage + server rules, as CI runs it
```

End-to-end (needs the app installed on an emulator or device):

```bash
maestro test maestro/first-run.yaml
maestro test maestro/resume-after-kill.yaml
maestro test maestro/airplane-mode.yaml
maestro test maestro/scan-flow.yaml      # types a barcode through the scanner's fallback
maestro test maestro/level-up.yaml        # crosses level 2 and checks the celebration shows once
maestro test maestro/level-tools.yaml     # one big run to level 5, then price history, spending, themes
```

## Build

Builds run in the cloud with EAS (no local Android Studio or Xcode needed):

```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview      # installable APK
npx eas-cli@latest build --platform android --profile production   # Play Store bundle (.aab)
```

The first EAS build creates and stores the Android signing key. The package name
`com.sqd.sidecart` can't change after the first Play Store upload.

## Database changes

Edit `src/shared/db/schema.ts`, then generate a migration:

```bash
npm run db:generate
```

Commit the new files in `drizzle/`. Migrations run automatically on app start, and
`src/shared/db/__tests__` checks the upgrade from every previous version.

## Project layout

```
src/
  app/          Expo Router routes (thin re-exports of feature screens)
  domain/       pure business logic: money, totals, tax, budget, alerts, savings
  features/     dashboard, run, checkout, history, settings, onboarding, levels
                (each with screens/, components/, hooks/, services/)
  shared/       db (schema, repositories), ui kit, i18n, format, state, lib
  test/         Jest setup and the in-memory test database
drizzle/        generated SQL migrations
maestro/        end-to-end flows
```

Layers: screens → hooks → services → repositories. Only repositories write SQL. See
[DECISIONS.md](DECISIONS.md) for every assumption and trade-off.
