/**
 * Maps Open Food Facts category tags to SideCart's seeded category slugs.
 * Tags run from general to specific, so the most specific match wins.
 */

export type ProductFamily = 'food' | 'beauty' | 'products';

const RULES: readonly [RegExp, string][] = [
  [/frozen/, 'frozen'],
  [/(beverages|drinks|waters|sodas|juices|coffees|teas|beers|wines)\b/, 'beverages'],
  [/(dairies|milks|cheeses|yogurts|butters|creams)\b/, 'dairy'],
  [/(meats|poultry|chicken|beef|pork|fishes|seafood|sausages|hams)\b/, 'meatSeafood'],
  [/(breads|bakery|pastries|buns|pandesal)\b/, 'bakery'],
  [/(fresh-vegetables|fresh-fruits|^en:fruits$|^en:vegetables$|eggs)\b/, 'produce'],
  [
    /(snacks|chips|crisps|biscuits|cookies|crackers|chocolates|candies|confectioneries)\b/,
    'snacks',
  ],
  [
    /(canned|condiments|sauces|cereals|noodles|pastas|rices|spreads|oils|spices|sugars|flours|groceries)\b/,
    'pantry',
  ],
];

export function categorySlugFromTags(
  tags: readonly string[],
  family: ProductFamily = 'food',
): string | null {
  if (family === 'beauty') return 'personalCare';
  if (family === 'products') return 'household';
  for (let i = tags.length - 1; i >= 0; i--) {
    const tag = tags[i]?.toLowerCase() ?? '';
    for (const [pattern, slug] of RULES) {
      if (pattern.test(tag)) return slug;
    }
  }
  return null;
}

/**
 * Display name for a looked-up product. Open Food Facts lists brands
 * comma-separated, sometimes with the company first. If the name already
 * contains any of them it is used as is; otherwise the first brand goes in front
 * ("Bear Brand" + "Powdered milk" → "Bear Brand Powdered milk").
 */
export function productDisplayName(name: string, brands: string | null): string {
  const n = name.trim().replace(/\s+/g, ' ');
  const list = (brands ?? '')
    .split(',')
    .map((b) => b.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  const lower = n.toLowerCase();
  if (list.length === 0 || list.some((b) => lower.includes(b.toLowerCase()))) return n;
  return `${list[0]} ${n}`;
}
