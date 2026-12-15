# Decisions

Assumptions and trade-offs, newest phase last. Items tagged with review IDs (A1, B1…) were
approved by the product owner on 2026-12-12 before Phase 1 started.

## Product

- **Name and tagline (A1):** SideCart, "Your shopping side quest". Android package and iOS bundle
  ID: `com.sqd.sidecart` (permanent once uploaded to Google Play).
- **Level names (A2):** Wanderer, Scout, Pathfinder, Strategist, Champion, Guildmaster. Defined in
  `src/features/levels/levels.config.ts`; screens arrive in Phase 3.
- **Century Club (A3):** replaces "$100 Club". ₱5,000 for PHP, 100 in other currencies.
- **Target market:** Philippines first: currency PHP (2 decimals, centavos), metric weights,
  `en-PH` formatting. All strings are English in `src/shared/i18n/en.json`.
- **Platforms (D1):** Google Play first. iOS is a later milestone built from the same code with
  EAS cloud builds (no Mac needed).
- **One active run per device (E4).** Enforced by a partial unique index on `runs.device_id`
  (on `runs.status` until Phase 4b).
- **Household level 6 (E4):** only the household owner needs level 6; members join free
  (approved 2026-12-14).

## Savings and money

- **Savings cap (B1):** positive savings credited toward lifetime savings and levels are capped
  at 30% of the run's budget (`SAVINGS_CAP_BPS`). The run still records and shows the raw savings
  (`savingsMinor`); the capped figure is `creditedSavingsMinor`. Losses are never capped.
  "Total saved" on the dashboard is the sum of credited savings.
- **Inflated-budget warning (B1):** when a store has at least 3 completed runs and the new budget
  is more than 2× the average spend of the last 5, the start screen warns. It doesn't block.
- **Zero-item checkout (B2):** blocked. The user adds an item or cancels the run.
- **Level ratchet (B3):** `level_events` will hold the highest level ever reached so edits never
  re-lock features (Phase 3). Badges are permanent.
- **Minor units (B5):** money columns are named `…Minor` instead of `…Cents` because not every
  currency has cents. Decimal places come from `Intl` per currency. Each run stores its currency.
- **VAT-inclusive stores (PH):** stores have `taxIncluded` (default on for PHP). When on, the
  estimated total is the sum of items and the VAT inside taxable items is shown for information:
  `round_half_up(amount × rate / (1 + rate))`. When off, tax is added on top:
  `round_half_up(taxable × rate)`. Rounding is on the sum, not per line.
- **Coupons (C2):** a run-level coupon is capped at the subtotal and split between taxable and
  non-taxable items in proportion to their subtotals, rounded half up.
- **Weights (C3):** stored as integer thousandths (`weightMilli`): 1.25 kg → 1250. Line total
  = `round_half_up(unitPrice × weightMilli / 1000)`.
- **Run snapshots (C1):** each run copies the store's tax rate and tax mode at start and writes
  subtotal, tax, estimated total, actual total, savings and credited savings onto the row, so
  history never recalculates when a store changes.
- **Lifetime and peak savings:** computed in one SQL query with a running-sum window, never
  stored, so they can't drift.
- **Category tax defaults (C5):** follow PH VAT: produce and meat & seafood default to
  non-taxable, everything else taxable. Under VAT-inclusive pricing this only affects the
  informational VAT figure, never the total.
- **Maximum amount:** ₱10,000,000.00 (10⁹ minor units) for budgets and prices, which keeps every
  intermediate integer far below `Number.MAX_SAFE_INTEGER`.

## Data

- **Timestamps (C7):** UTC epoch milliseconds. Each run also stores its IANA time zone and its
  local start date (`localDate`, `YYYY-MM-DD`), used for the month filter and the run's date, so a
  time-zone change mid-run doesn't move the run to another day.
- **Put back (C8):** removing a cart item is a soft delete, so Undo restores the same row.
- **Price memory:** manual items with a name create a user product (matched by normalized name)
  and record one `price_memory` row per add/edit, per store. Autocomplete only pre-fills prices
  from the current store.
- **Quick-add (F3):** the name is optional. Unnamed items show as "Item N".
- **Backup (E2):** JSON export of every table (including soft-deleted rows), versioned by format
  and schema version. Restore validates the file with `zod`, replaces all data in one
  transaction, and rejects backups from newer versions. CSV export has one row per item of
  every completed or cancelled run.
- **Seeded categories:** inserted on every launch if missing (idempotent by slug).
- **Settings:** stored as JSON strings in the `settings` key-value table and mirrored in a Zustand
  store for synchronous UI reads.

## Architecture

- **Routes in `src/app`:** Expo Router files are one-line re-exports of feature screens.
- **Layers:** screens → hooks → services → repositories. ESLint `no-restricted-imports` blocks
  database and Drizzle imports outside `shared/db`, services, tests and the root layout.
- **Reactivity:** services bump a data version after every write; `useAsyncData` re-reads when it
  changes. TanStack Query is deferred to Phase 2, where network lookups need it.
- **Transactions:** Drizzle's transaction API differs between the sync (expo) and async (test)
  drivers, so `withTransaction` issues `BEGIN`/`COMMIT`/`ROLLBACK` on the single connection.
- **Tests on Node's built-in SQLite (D3):** `better-sqlite3` needs a native build that npm 11
  blocks by default on this machine, so repository and service tests run the same Drizzle schema
  and migration SQL on `node:sqlite` (Node 24) through Drizzle's `sqlite-proxy` driver.
- **Async database start-up:** the root layout awaits `initAppDatabase()` (open, pragmas,
  migrations, category seed, settings) behind a splash state with an error-and-retry screen. On web
  the database is opened with `openDatabaseAsync` first so the SQLite worker is ready.
- **Web preview:** `scripts/web-isolated.js` adds COOP/COEP headers in front of the dev server so
  the SQLite web worker can run. Web is a developer convenience, not a release target.
- **Drizzle version:** stable `drizzle-orm` 0.45 / `drizzle-kit` 0.31 rather than the 1.0 RC.
- **Charts (D4):** `victory-native` when charts arrive in Phase 3. Not installed yet.
- **Scan button:** present on the run screen with a "coming in the next update" message, so the
  layout won't shift in Phase 2.
- **Swipe to put back:** `ReanimatedSwipeable` from gesture-handler. A screen-reader action
  "Put back" and a button in the item editor do the same thing.

## Levels on the dashboard (2026-12-12)

- **Shown early:** the level card and the Levels screen were added during Phase 1 at the
  user's request, ahead of the rest of Phase 3. Until Phase 3, the unlock lists are labels
  only: no feature is gated yet.
- **When it shows:** hidden until the first run is finished; full card (level, next level,
  progress bar, amount to go) when no run is open; one tappable line while a run is open, so
  Resume stays first. At level 6 the bar is replaced by "Everything unlocked".
- **Tapping** the card opens the Levels screen (`/levels`), which lists all six levels with the
  current one marked.
- **Level math:** `domain/levels.ts` `levelProgress(peak, thresholds)`; thresholds come from
  `levels.config.ts` (PHP table, or reference amounts × level scale).

## Game look (2026-12-13)

- The app follows the game-style mockups: Fredoka for headings and Nunito for text (bundled with `expo-font` and `@expo-google-fonts`, so no network font loading), icons drawn with `react-native-svg`, and a blue header band.
- On the run screen the remaining budget is a health bar that empties as you spend. Status is always shown with an icon and words as well as colour.
- Category emoji in the database are kept but the screens draw icons from `CATEGORY_LOOK` instead, so the look is the same on every phone.
- Store tiles get a colour from a hash of the store name, so a store keeps its colour without a schema change.
- The coin shows a peso sign. If other currencies get real use, it should take the currency symbol.
- Copy changes: onboarding ends with "Start my first quest"; the cancel dialog asks "Abandon this quest?".

## Phase 2: scanning and price memory (2026-12-13)

- **One barcode form per product.** Codes are stored as EAN-13 (UPC-A gets a leading 0, UPC-E is
  expanded first); EAN-8 stays 8 digits. So a product matches whether the camera reads it as UPC-A,
  UPC-E or EAN-13. Codes with a wrong check digit are rejected as misreads.
- **Typed 8-digit codes** are read as EAN-8 first, then UPC-E, because the typed code has no
  symbology. The camera passes its type, so scans are unambiguous.
- **Lookup order:** this device's products, then Open Food Facts, then Open Products Facts and
  Open Beauty Facts at the same time, all within one 3-second limit. Offline, timeouts, rate limits
  (429) and "not found" all fall through quietly to "type the name".
- **In-store codes** (EAN-13 prefixes 20–29, UPC number systems 2 and 4) skip the online lookup:
  stores print them and no public database has them. They are still remembered per store.
- **Looked-up names are saved straight away**, as `source = openfoodfacts`, so the next scan works
  offline. Results from the two sister databases use the same source value, to avoid a schema
  change. If the user edits the name or category, their version replaces the looked-up one.
- **The brand goes in front of the name** unless the name already contains it.
- **A new scanned product must be named** before it can be added, so the barcode can be remembered.
  Quick-add without a name (F3) still works for manual entry.
- **The add screen is the existing item editor in "scan mode"**, opened as a modal, instead of a
  separate bottom sheet. It has every field (weight, discount, category) and keeps one code path.
  With a remembered price, adding takes one tap after the scan. The price field is not focused in
  that case, so the keyboard does not cover the button.
- **Duplicate scans** offer "Add one more" only for lines priced per item. A weighed line always
  gets a new line. A line that was put back does not count.
- **No new price observation for "Add one more"**: the price has not changed.
- **A scanned product and a typed product with the same name stay separate.** Merging them could
  link the wrong barcode. Autocomplete may show both.
- **The camera only runs while the scanner is on screen**, so it is released on the add screen.
- **Permission:** the app asks only when the user taps "Allow camera". If Android will not ask
  again, the button opens system settings. Typing the code and adding without a barcode always work.
- **The User-Agent header** (`SideCart/<version> (<platform>)`) is sent from the app but not from
  the web preview, where browsers do not allow it. No contact details are sent.
- **Maestro scan flow** types the barcode through the scanner's own fallback, because emulators
  have nothing to scan. It runs the same lookup code as the camera.

## Phase 3: levels, streaks, badges, goals, quests and lists (2026-12-13)

- **Levels never go back (B3).** The highest level reached is stored (`level_events`, one row per
  level, insert-only), and the shown level is the higher of that and what the best total earns.
  Badges are stored the same way (`achievements`). An over-budget run or an edit lowers the total
  saved, but never re-locks a feature or takes a badge away.
- **When engagement is checked:** after every finish, after editing a run's total, after a backup
  restore, and at app start. Anything newly reached is stamped with the run's completion time, so
  the result screen can read back exactly what that run earned.
- **Celebration shows once.** A `celebratedLevel` setting records the last level celebrated. The
  level-up screen shows on whichever screen has focus (result or dashboard) while the recorded
  level is above it, and closing it or tapping "Try it" saves the new level. Several levels at once
  get one celebration listing everything unlocked.
- **Confetti uses React Native's `Animated`**, not Reanimated: it is a one-shot animation on the
  native driver and works the same in tests and the web preview. With reduced motion on, there is
  no confetti, only the card.
- **Streak** counts consecutive completed runs at or under budget. Cancelled runs are skipped; an
  over-budget run resets it. Editing an old run's total recomputes it.
- **Badges:** the 8 from the spec plus **Quest Master** (5 side quests), 9 in all. **Century Club**
  is ₱5,000 for PHP (A3). **Scanner Pro** counts scanned lines still in completed runs (B7).
- **Savings goal:** one active at a time; a new goal sets the old one aside (kept in history,
  marked "Replaced"). Only runs finished after the goal was set count, and progress never shows
  below zero (B6). Reaching it completes it and earns Goal Getter.
- **Side quests (F1)** are picked when starting a run (level 2): No snacks, Beat last time (needs a
  finished run at that store), Coupon hunter (2+ discounts; the run coupon counts as one) and Stick
  to the list (needs a list). They give XP and count toward Quest Master, never savings. A quest is
  judged at checkout and again if that run's total is edited. Editing a run's total also
  re-judges the next run at that store if its quest was "Beat last time" (added 2026-12-15).
- **XP** is only shown on the Side quests screen and the result screen. It does not affect levels,
  which stay based on savings as the spec says.
- **Savings trend chart** is drawn with `react-native-svg` (already installed), not `victory-native`
  (D4). It is one line, so it needed no chart library, and victory-native's Skia engine does not
  run in the web preview. This is easy to switch later if Phase 4 charts need more.
- **Features hub** (new screen, from the grid icon on the dashboard) lists every tool. Locked ones
  open a preview with what they do, a sample and how much more to save. Level 3+ tools that are
  unlocked but not built yet say "Arrives in a future update".
- **Locks are checked in the services too** (creating a goal or list, starting a run with a quest or
  list), so an old link or a stale screen cannot get around them.
- **Shopping lists** are tied to a store (optional). The estimate uses only prices paid at that
  store; items with no price there, or sold by weight, are left out and counted. Starting a run
  from a list unticks it, then the run shows it as a quest log: tapping an item opens the add
  screen with the name, quantity and last price filled in, and adding it ticks it. Removing that
  line unticks it again (undo re-ticks).
- **List items link to a product by name**, using the same matching as typed items, so a list item
  finds the price of something bought earlier under the same name.
- **Put-back suggestions (F2)** appear when the cart is over budget: the cheapest single line that
  gets back under, otherwise up to 3 lines, biggest first. What each line saves includes tax when
  tax is added on top. One tap removes them, with one undo for all.
- **Usuals (F4)** are products bought on 2 or more finished runs at the same store, shown as
  one-tap chips on a blank add screen with the price paid there last. They are not level-gated.
- **Done later (2026-12-15):** the level-up notification (E3) and reordering list items; see
  "Leftovers finished" below.

## Phase 4a: levels 3–5 tools, monthly budget, budget notification (2026-12-14)

- **Split (E1):** 4a is everything that works without an account. 4b (sign-in, sync, household,
  level 6) is planned separately and needs a Supabase project and Google sign-in set up first.
- **Pack size (F5) is a core-entity change, approved 2026-12-14:** products gain optional
  `size_milli` (thousandths, like weights) and `size_unit` (g, kg, ml, l, oz, lb, pc). Migration
  `0002_pack_size`. The size belongs to the product, so it's typed once and reused. Older backups
  restore with no sizes.
- **Unit prices** are display figures, rounded once to the centavo, and never feed a total.
  Packaged items show per 100 g / per 100 ml / per piece (per oz for lb/oz users); items sold by
  weight also show the other unit (per 100 g for per-kg prices). Level 3, with price history.
- **Price history (level 3)** uses only prices in the current currency, and only on the latest
  price's basis (per item, or by weight converted to the same unit); others are counted as
  "left out". The chart draws up to 4 stores, colours fixed by first-seen order and checked for
  colour-blind separation in light and dark; the store list below is the full table.
- **Cheaper-elsewhere hint (level 3):** a quiet line on the cart row when the same product cost
  less at another store in the last 60 days, comparing like with like. Never a pop-up. Finished
  runs don't show hints.
- **Spending by category (level 4)** uses bars, not a donut: bars compare 11 categories more
  accurately. Figures are item line totals from finished runs; coupons are a separate row; tax added
  on top (US style) is not split by category. "Other" is items with no category and is always listed
  last. Periods: this month, last 3 months, all time, with the change versus the period before.
- **Monthly budget (F7)** is its own unlock at level 4, next to category spending. Spent = receipt
  totals of finished runs this month (estimates where the receipt was skipped), by each run's local
  date. The dashboard card shows when it's set and no run is open. Starting a run warns, never
  blocks, when its budget is more than what's left.
- **Receipt scan (level 5)** reads text on the phone with `expo-text-extractor` (ML Kit on
  Android, Vision on iOS). `domain/receiptTotal.ts` joins label and amount columns, prefers
  TOTAL / AMOUNT DUE / GRAND TOTAL, skips SUBTOTAL, VATABLE, VAT, item counts, savings and LESS
  lines, fixes O-for-0 misreads, and cross-checks against CASH − CHANGE. It only pre-fills the
  field: the user always confirms. Photos are deleted after reading unless "Keep receipt photos" is
  on (then kept per run under the app's documents; not in backups; removed by "Delete all data").
  10 synthetic receipt texts pass; **the real 8-of-10 photo check still needs real receipts.**
- **Themes (level 5):** Quest blue / Night run plus Palengke green, Mango sunset and Ube, each with
  light and dark. Themes recolour brand parts only (header, buttons, links, page tint); budget and
  money colours stay the same so they keep their meaning. All text pairs were checked for 4.5:1.
- **App icons (D6):** a real SideCart icon (cart with a coin dropping in) replaces the Expo
  placeholder, plus Market (green) and Night (navy, gold cart) alternates via
  `expo-alternate-app-icons`. Source SVGs are drawn in a build script; PNGs live in `assets/`.
- **Native modules are optional at runtime:** receipt text and icon switching look their modules
  up with `requireOptionalNativeModule`, so Expo Go and the web keep working and show "needs the
  installed app". These two need a development build. `expo-dev-client` is installed so `eas build --profile development`
  produces one; it has no effect on Expo Go or release builds.
- **Remaining-budget notification (F8):** Android only, off by default, asks for permission when
  turned on. One ongoing, silent notification (low-importance channel) updated in place while a run
  is active, with Add item and Scan buttons; cleared when the run ends. Not level-gated. iOS gets a
  Live Activity later.
- **Done later (2026-12-15):** a Maestro flow for the level 3–5 screens, splash screen artwork
  and the level-up notification (E3); see "Leftovers finished" below.

## Phase 4b-1: sign-in and sync across your own phones (2026-12-14)

Approved with the 4b plan on 2026-12-14: only the owner needs level 6 (A); levels and badges
count each person's own finished runs, with a household total shown separately (B); goals,
badges, levels, side quests and the monthly budget follow the person, not the household (C);
4b-1 before 4b-2 (D).

- **Server shape (changed from the plan):** the plan said server tables would mirror the app's.
  Instead every synced row is stored as JSON in one `sync_rows` table keyed by
  (scope id, table, id). App schema changes then need no server migration, and a push merges
  JSON keys (`data || new`) so an older app version can't erase columns it doesn't know.
  Households and members are ordinary tables. All of it is in `supabase/migrations`.
- **Scopes:** "household" rows (stores, products, price memory, runs, cart items, lists, list
  items) and "user" rows (savings goals, badges, level records, the monthly budget setting).
  In 4b-1 everyone has a household of one, made on first sign-in by `ensure_household()`.
  Categories don't sync: their ids are now fixed (`cat-<slug>`), so every phone agrees.
- **Access rules:** row-level security lets a person read and write only their own user rows
  and their households' rows. No delete through the API; soft deletes travel as data.
  Households and members can only be created by the server functions. Checked by
  `npm run test:server` (PGlite, an in-memory Postgres, with a stand-in for Supabase's auth
  schema), which is part of `npm run ci`.
- **Later arrival wins (D7):** the server stamps each write with `rev` (microseconds, strictly
  increasing per row). Push overwrites. Pull skips any row the phone still has an unsent edit
  for, because that edit reaches the server later and wins. Known limit: two "add one more"
  taps on the same item on two phones at the same moment can lose one.
- **Outbox by triggers:** SQLite triggers on every synced table record changed row ids in
  `sync_outbox`, so repositories don't know about sync. While applying pulled rows a flag in
  `sync_state` turns them off. A push only clears entries that weren't changed again in flight.
- **Pull:** pages of 500 by (rev, table, id), applied in one transaction with foreign-key
  checks deferred to commit. Each pull re-reads the last 60 s, since a slow server commit can
  land just behind the cursor; rows that already match aren't counted as changes. A row this
  version can't store is skipped rather than blocking sync.
- **Stable ids:** badges `badge-<id>`, level records `level-<n>`, settings `setting-<key>`, so
  two phones earning the same badge write the same row. Migration 0004 moves old ids; a restore
  does the same for backups from before it.
- **Same barcode on two phones:** the older product wins; the other is marked deleted with its
  barcode cleared, and items, prices and list entries move to the winner.
- **Two active goals:** if two phones each start a goal offline, the newest stays active.
- **One active run per device:** `runs.device_id` (a random id per install, kept in
  `sync_state`, never synced). A run from another phone never blocks or shows as yours.
- **Who finished a run (B):** `runs.completed_by` is the account id. Runs finished before the
  first sign-in are given to that account. Level and badge maths filter by person from 4b-2.
- **Sign-in:** email code (Supabase OTP; the same email has a link that opens
  `sidecart://auth-callback`) or native Google sign-in
  (`@react-native-google-signin/google-signin` + `signInWithIdToken`), which needs an installed
  build. Its config plugin is only needed for iOS (it requires an iOS URL scheme), so it isn't
  added yet. The session is kept in `expo-sqlite/kv-store`, which ships with expo-sqlite,
  instead of adding AsyncStorage. PKCE flow; tokens refresh only while the app is in front.
- **First sign-in uploads everything on the phone.** Signing in on a phone that holds another
  account's data would upload it to the new account; signing out first and resetting avoids it.
- **When it syncs:** at start-up, on returning to the app, when the connection returns
  (`expo-network`), 15 s after local changes, every 5 minutes, and from **Sync now**.
- **Signed in, restore and reset are blocked** (`errors.signedIn`): sync would copy the
  wiped or replaced data to the account. Sign out first.
- **Account deletion (Google Play):** in the app, `delete_my_account()` deletes the person's
  rows, the households they own (with those households' rows) and their auth user. Phones keep
  their local copy. A web page explaining deletion is in `docs/account-deletion.md`.
- **Config:** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` from `.env.local` (git-ignored) or EAS environment
  variables. Publishable keys, not the legacy anon key, which Supabase retires in 2027. Without
  them the account screen says sign-in isn't set up. Steps: `docs/setup-sync.md`.
- **Build environments:** each profile in `eas.json` names its EAS environment
  (`development`, `preview`, `production`), so cloud builds get the Supabase and Google values
  set with `eas env:create`. Development builds read `.env.local` through the local dev server.
- **Email templates:** a first-time sign-in sends Supabase's "Confirm sign up" email and later
  ones send "Magic link or OTP", so `docs/setup-sync.md` has both show the code.
- **Not verified yet:** nothing has run against a real Supabase project or Google account;
  sync logic is tested against an in-memory fake server with the same rules.

## Phase 4b-2: households and shopping a run together (2026-12-15)

- **Invites:** only the household owner, at level 6, can make an invite (decision A). A code is
  8 characters without look-alikes (no I, O, 0 or 1), works once and expires after 7 days; an
  owner can have at most 10 open. The invite screen shows the code and a share button. The
  shared link (`sidecart://join?code=…`) opens the app on the account screen, but many chat
  apps don't make custom-scheme links tappable, so typing the code is the main path. A web
  link that opens the app needs a website, so it waits for release.
- **Joining below level 6:** someone with a code can sign in at any level. On the locked
  account screen they type the code; it's kept on the phone, shown while they sign in, and
  used straight after sign-in.
- **One household per person.** Joining moves your shared data (stores, products, prices,
  runs, lists) from your household of one into the new household, after first sending any
  unsynced changes, and deletes the old one. You can't join if your current household has
  other people in it, or if you're already in one as a member: leave first.
- **Leaving and removing:** a member can leave; the owner can remove a member, after a
  confirm in both cases. The owner can't leave; deleting the account deletes the household
  for everyone (already in 4b-1's `delete_my_account()`). Someone who leaves or is removed
  keeps the copy on their phone. Their next sync puts them in a new household of one and
  uploads that copy to it, so it's still on their other phones. What they add afterwards no
  longer reaches the old household, and the old household keeps what was already shared.
- **Changing household on another phone:** the server's household is read before every sync.
  If it changed, the phone restarts its pull from the beginning. Only the phone of a person
  who's now alone in a new household uploads everything; a phone of someone who joined
  doesn't, because the server already moved their rows.
- **Levels per person (B):** level, streak, badge, goal, side-quest and "beat last time"
  maths count only runs the person finished (`completed_by`), plus runs with no one recorded
  (finished before any sign-in). The dashboard keeps showing your own total, with "Household
  total" under it once there's more than one member. History shows every run; one someone
  else finished says "Ana's run". Names are the part of the email before the @, because the
  app has no profile names.
- **Members list:** the server's member list (with emails) is cached on the phone so the
  names show offline. Only members of the household can read it.
- **Shopping a run together:** a run started on another household phone appears on the
  dashboard as "Join this run". Joining makes it this phone's active run (the run's id is
  kept in `sync_state`, never synced), so the one-active-run-per-device rule still holds:
  you can't join while shopping your own, or start one while in a joined run. Either phone
  can add, edit or remove items, or finish the run; finishing records who finished it, and the
  run ends on every phone. **Stop shopping this run** leaves it to the others. A new
  `runs.started_by` column (migration 0005) records who started it, for the "started by"
  label.
- **Live updates:** when the household has more than one member, the phone listens to
  Supabase Realtime for changes in its household and syncs 250 ms after one arrives. Local
  changes go up 400 ms after the last edit instead of 15 s. A sync asked for while one is
  running runs again right after, so nothing waits for the 5-minute timer. Realtime is turned
  on for `sync_rows` by the second migration. Target: the other phone shows a change within
  2 seconds.
- **Not verified yet:** none of this has run against a real Supabase project, and the
  2-second target needs two phones. The household rules are checked in `npm run test:server`
  and the app side against the in-memory fake server.

## Leftovers finished (2026-12-15)

- **Level-up notification (E3):** when a level is reached while SideCart isn't on screen (for
  example a sync brings in a run finished on another of your phones), a local notification
  names the level and what it unlocks; tapping it opens the dashboard, where the celebration
  shows. On screen, the celebration covers it and nothing is sent. Several levels at once give
  one notification, for the highest. It's a setting, **Level-up notification**, off by default
  and asking for notification permission when turned on, like the budget notification: asking
  out of the blue on first launch would be a worse first impression. Android only for now;
  its own "Level ups" channel at normal importance. Never throws.
- **Reordering list items:** a **Reorder items** button on a list switches each row's
  quantity and delete buttons for move up / move down buttons. Buttons rather than drag and
  drop: they work with screen readers and need no new library. A move rewrites positions
  0, 1, 2… but only for rows whose position changed, which also untangles ties that two phones
  adding items at once can leave. A run started from the list follows the new order.
- **"Beat last time" after edits:** see Phase 3 above.
- **Splash screen:** `expo-splash-screen` (added; SDK-matched) shows the cart-and-coin mark
  from the app icon: white on Quest blue (`#3550E6`) in light mode, gold on the dark
  background (`#12112A`) in dark mode. The images are the adaptive-icon foregrounds, so the
  mark sits inside Android 12+'s round icon mask. The splash now stays up until the database
  and fonts are ready, replacing the spinner that used to flash. Needs a new development
  build to show.
- **Maestro:** `maestro/level-tools.yaml` reaches level 5 in one run and opens price history,
  spending by category and themes. Like the other flows, it hasn't run yet: no emulator here.
