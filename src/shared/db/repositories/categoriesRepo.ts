import { and, asc, isNull } from 'drizzle-orm';

import { stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { categories, type Category } from '../schema';

/** Seeded categories. defaultTaxable follows Philippine VAT: fresh produce, meat and fish are exempt. */
export const SEED_CATEGORIES: readonly {
  slug: string;
  name: string;
  icon: string;
  defaultTaxable: boolean;
}[] = [
  { slug: 'produce', name: 'Produce', icon: '🥬', defaultTaxable: false },
  { slug: 'dairy', name: 'Dairy', icon: '🥛', defaultTaxable: true },
  { slug: 'meatSeafood', name: 'Meat & seafood', icon: '🥩', defaultTaxable: false },
  { slug: 'bakery', name: 'Bakery', icon: '🍞', defaultTaxable: true },
  { slug: 'pantry', name: 'Pantry', icon: '🥫', defaultTaxable: true },
  { slug: 'frozen', name: 'Frozen', icon: '🧊', defaultTaxable: true },
  { slug: 'snacks', name: 'Snacks', icon: '🍿', defaultTaxable: true },
  { slug: 'beverages', name: 'Beverages', icon: '🥤', defaultTaxable: true },
  { slug: 'household', name: 'Household', icon: '🧽', defaultTaxable: true },
  { slug: 'personalCare', name: 'Personal care', icon: '🧴', defaultTaxable: true },
  { slug: 'other', name: 'Other', icon: '🛒', defaultTaxable: true },
];

/** Inserts any missing seeded categories. Safe to call on every launch. */
export async function seedCategories(): Promise<void> {
  const db = getDatabase();
  const existing = new Set(
    (await db.select({ slug: categories.slug }).from(categories)).map((r) => r.slug),
  );
  const missing = SEED_CATEGORIES.map((c, i) => ({ ...c, sortOrder: i })).filter(
    (c) => !existing.has(c.slug),
  );
  if (missing.length === 0) return;
  // Fixed ids so every phone agrees on them once data syncs (DECISIONS: Phase 4b).
  await db
    .insert(categories)
    .values(missing.map((c) => ({ ...stamps(), id: `cat-${c.slug}`, ...c })));
}

export async function listCategories(): Promise<Category[]> {
  return getDatabase()
    .select()
    .from(categories)
    .where(and(isNull(categories.deletedAt)))
    .orderBy(asc(categories.sortOrder));
}
