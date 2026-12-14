/**
 * SideCart database schema (v1). Amounts are integers in the currency's minor unit
 * ("…Minor": centavos for PHP); rates are basis points (1200 = 12%); timestamps
 * are UTC epoch milliseconds. Every table is sync-ready: UUID id, createdAt,
 * updatedAt, deletedAt (soft delete).
 */
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const base = () => ({
  id: text('id').primaryKey(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
});
const bool = (name: string) => integer(name, { mode: 'boolean' });

export const PRICING_MODES = ['each', 'weight'] as const;
export const WEIGHT_UNITS = ['lb', 'kg', 'oz', 'g'] as const;
export const RUN_STATUSES = ['active', 'completed', 'abandoned'] as const;
/** Pack-size units for unit prices (F5): mass, volume, or a piece count. */
export const SIZE_UNITS = ['g', 'kg', 'ml', 'l', 'oz', 'lb', 'pc'] as const;

export const stores = sqliteTable('stores', {
  ...base(),
  name: text('name').notNull(),
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  /** true: shelf prices include tax (PH VAT); false: tax added at the register. */
  taxIncluded: bool('tax_included').notNull().default(true),
  isDefault: bool('is_default').notNull().default(false),
});

export const categories = sqliteTable('categories', {
  ...base(),
  /** Seeded categories carry a slug used as their i18n key; user-made ones have null. */
  slug: text('slug').unique(),
  name: text('name').notNull(),
  icon: text('icon').notNull(),
  sortOrder: integer('sort_order').notNull(),
  defaultTaxable: bool('default_taxable').notNull().default(false),
});

export const products = sqliteTable(
  'products',
  {
    ...base(),
    barcode: text('barcode').unique(),
    normalizedName: text('normalized_name').notNull(),
    displayName: text('display_name').notNull(),
    brand: text('brand'),
    categoryId: text('category_id').references(() => categories.id),
    source: text('source', { enum: ['openfoodfacts', 'user'] }).notNull(),
    /** Optional pack size in thousandths of sizeUnit (500 g → 500000), for unit prices (F5). */
    sizeMilli: integer('size_milli'),
    sizeUnit: text('size_unit', { enum: SIZE_UNITS }),
  },
  (t) => [index('products_name_idx').on(t.normalizedName)],
);

export const runs = sqliteTable(
  'runs',
  {
    ...base(),
    storeId: text('store_id')
      .notNull()
      .references(() => stores.id),
    status: text('status', { enum: RUN_STATUSES }).notNull(),
    currency: text('currency').notNull(),
    timeZone: text('time_zone').notNull(),
    /** 'YYYY-MM-DD' in timeZone at start; used for month filters (DECISIONS: C7). */
    localDate: text('local_date').notNull(),
    startedAt: integer('started_at').notNull(),
    completedAt: integer('completed_at'),
    budgetMinor: integer('budget_minor').notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxIncluded: bool('tax_included').notNull(),
    couponMinor: integer('coupon_minor').notNull().default(0),
    subtotalMinor: integer('subtotal_minor').notNull().default(0),
    taxMinor: integer('tax_minor').notNull().default(0),
    estimatedTotalMinor: integer('estimated_total_minor').notNull().default(0),
    actualTotalMinor: integer('actual_total_minor'),
    savingsMinor: integer('savings_minor'),
    creditedSavingsMinor: integer('credited_savings_minor'),
    firedAlertsMask: integer('fired_alerts_mask').notNull().default(0),
    note: text('note'),
    /** Optional side quest picked at start (F1); id from quests.config. */
    questId: text('quest_id'),
    /** Whether the side quest was done; null until the run is finished. */
    questCompleted: bool('quest_completed'),
    /** Shopping list loaded into this run, if any. */
    listId: text('list_id').references(() => shoppingLists.id),
    /** Device that started the run; "one active run" is per device (E4). */
    deviceId: text('device_id'),
    /** Account that finished the run; null before sign-in (this phone's person). */
    completedBy: text('completed_by'),
    /** Account that started the run, shown when others join it; null before sign-in. */
    startedBy: text('started_by'),
  },
  (t) => [
    index('runs_status_completed_idx').on(t.status, t.completedAt),
    index('runs_store_idx').on(t.storeId),
    index('runs_local_date_idx').on(t.localDate),
    uniqueIndex('runs_one_active_per_device')
      .on(t.deviceId)
      .where(sql`status = 'active' AND deleted_at IS NULL`),
  ],
);

export const cartItems = sqliteTable(
  'cart_items',
  {
    ...base(),
    runId: text('run_id')
      .notNull()
      .references(() => runs.id),
    productId: text('product_id').references(() => products.id),
    /** Null for quick-add items with no name yet (shown as "Item N"). */
    name: text('name'),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    pricingMode: text('pricing_mode', { enum: PRICING_MODES }).notNull(),
    quantity: integer('quantity').notNull().default(1),
    weightUnit: text('weight_unit', { enum: WEIGHT_UNITS }),
    weightMilli: integer('weight_milli'),
    discountMinor: integer('discount_minor').notNull().default(0),
    discountPercentBps: integer('discount_percent_bps'),
    isTaxable: bool('is_taxable').notNull(),
    categoryId: text('category_id').references(() => categories.id),
    addedVia: text('added_via', { enum: ['scan', 'manual'] }).notNull(),
    listItemId: text('list_item_id'),
  },
  (t) => [index('cart_items_run_idx').on(t.runId)],
);

export const priceMemory = sqliteTable(
  'price_memory',
  {
    ...base(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    storeId: text('store_id')
      .notNull()
      .references(() => stores.id),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    pricingMode: text('pricing_mode', { enum: PRICING_MODES }).notNull(),
    weightUnit: text('weight_unit', { enum: WEIGHT_UNITS }),
    currency: text('currency').notNull(),
    observedAt: integer('observed_at').notNull(),
  },
  (t) => [index('price_memory_lookup_idx').on(t.productId, t.storeId, t.observedAt)],
);

export const shoppingLists = sqliteTable('shopping_lists', {
  ...base(),
  name: text('name').notNull(),
  storeId: text('store_id').references(() => stores.id),
});

export const shoppingListItems = sqliteTable('shopping_list_items', {
  ...base(),
  listId: text('list_id')
    .notNull()
    .references(() => shoppingLists.id),
  productId: text('product_id').references(() => products.id),
  name: text('name').notNull(),
  quantity: integer('quantity').notNull().default(1),
  isChecked: bool('is_checked').notNull().default(false),
  sortOrder: integer('sort_order').notNull(),
});

export const savingsGoals = sqliteTable('savings_goals', {
  ...base(),
  name: text('name').notNull(),
  targetMinor: integer('target_minor').notNull(),
  isActive: bool('is_active').notNull().default(true),
  completedAt: integer('completed_at'),
});

export const achievements = sqliteTable('achievements', {
  ...base(),
  badgeId: text('badge_id').notNull().unique(),
  unlockedAt: integer('unlocked_at').notNull(),
});

export const levelEvents = sqliteTable('level_events', {
  ...base(),
  level: integer('level').notNull().unique(),
  reachedAt: integer('reached_at').notNull(),
});

export const settings = sqliteTable('settings', {
  ...base(),
  key: text('key').notNull().unique(),
  /** JSON-encoded value. */
  value: text('value').notNull(),
});

export type Store = typeof stores.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Run = typeof runs.$inferSelect;
export type CartItem = typeof cartItems.$inferSelect;
export type PriceObservation = typeof priceMemory.$inferSelect;
export type RunStatus = (typeof RUN_STATUSES)[number];

/**
 * Local-only sync bookkeeping (Phase 4b). Never synced and not in backups.
 * sync_outbox is filled by SQLite triggers on every synced table, so repositories
 * don't need to know about sync. `seq` grows on each change so a push only clears
 * entries that weren't changed again while it was in flight.
 */
export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    tableName: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    seq: integer('seq').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tableName, t.rowId] })],
);

/** Key/value sync state: account, household, pull cursor and the "applying" flag. */
export const syncState = sqliteTable('sync_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
