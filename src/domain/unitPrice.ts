import type { PricingMode, WeightUnit } from './lineItems';
import type { Minor } from './money';

/**
 * Unit prices (F5) and weight-price conversion. Unit prices are display
 * figures: they are rounded to the minor unit once, at the end, and never feed
 * a total.
 */

export type SizeUnit = 'g' | 'kg' | 'ml' | 'l' | 'oz' | 'lb' | 'pc';
export const SIZE_UNIT_LIST: readonly SizeUnit[] = ['g', 'kg', 'ml', 'l', 'oz', 'lb', 'pc'];

/** A pack size in thousandths of its unit (500 g → { milli: 500000, unit: 'g' }). */
export interface PackSize {
  milli: number;
  unit: SizeUnit;
}

/** Largest pack size accepted: 100,000 of any unit. */
export const MAX_SIZE_MILLI = 100_000_000;

/** Grams in one unit of each mass unit (exact definitions). */
const GRAMS: Record<'g' | 'kg' | 'oz' | 'lb', number> = {
  g: 1,
  kg: 1000,
  lb: 453.59237,
  oz: 453.59237 / 16,
};

/** What a unit price is quoted per. */
export type UnitBasis = '100g' | '100ml' | 'kg' | 'l' | 'oz' | 'lb' | 'pc';

export interface UnitPrice {
  amountMinor: Minor;
  per: UnitBasis;
}

const UNIT_ALIASES: Record<string, SizeUnit> = {
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kgs: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  ml: 'ml',
  l: 'l',
  lt: 'l',
  ltr: 'l',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',
  oz: 'oz',
  lb: 'lb',
  lbs: 'lb',
  pc: 'pc',
  pcs: 'pc',
  piece: 'pc',
  pieces: 'pc',
  pack: 'pc',
  packs: 'pc',
  sachet: 'pc',
  sachets: 'pc',
  x: 'pc',
};

/**
 * Parses what a shopper types for a pack size: "500 g", "1.5L", "30 pcs",
 * "12 sachets". Returns null for anything it can't read.
 */
export function parsePackSize(text: string): PackSize | null {
  const m = /^\s*(\d+(?:[.,]\d{1,3})?)\s*([a-z]+)\.?\s*$/i.exec(text);
  if (!m) return null;
  const unit = UNIT_ALIASES[(m[2] ?? '').toLowerCase()];
  if (!unit) return null;
  const [whole = '0', frac = ''] = (m[1] ?? '').replace(',', '.').split('.');
  const milli = Number(whole) * 1000 + Number(frac.padEnd(3, '0') || '0');
  if (milli <= 0 || milli > MAX_SIZE_MILLI) return null;
  if (unit === 'pc' && milli % 1000 !== 0) return null;
  return { milli, unit };
}

/** "500 g", "1.5 l", "30 pc". */
export function formatPackSize(size: PackSize): string {
  const whole = Math.floor(size.milli / 1000);
  const frac = String(size.milli % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return `${frac ? `${whole}.${frac}` : whole} ${size.unit}`;
}

/** True when the user measures in pounds and ounces (shows prices per oz). */
export function prefersImperial(weightUnit: WeightUnit): boolean {
  return weightUnit === 'lb' || weightUnit === 'oz';
}

function round(value: number): Minor {
  return Math.round(value);
}

/** Unit price of a packaged item sold by the piece, from its pack size. */
export function packUnitPrice(
  priceMinor: Minor,
  size: PackSize,
  imperial: boolean,
): UnitPrice | null {
  if (size.milli <= 0 || priceMinor < 0) return null;
  const amount = size.milli / 1000;
  switch (size.unit) {
    case 'pc':
      return { amountMinor: round(priceMinor / amount), per: 'pc' };
    case 'ml':
      return { amountMinor: round((priceMinor * 100) / amount), per: '100ml' };
    case 'l':
      return { amountMinor: round((priceMinor * 100) / (amount * 1000)), per: '100ml' };
    default: {
      const grams = amount * GRAMS[size.unit];
      return imperial
        ? { amountMinor: round((priceMinor * GRAMS.oz) / grams), per: 'oz' }
        : { amountMinor: round((priceMinor * 100) / grams), per: '100g' };
    }
  }
}

/** Converts a price per `from` into a price per `to` (₱100/kg → ₱10/100 g is per 'g' × 100). */
export function convertWeightPrice(priceMinor: Minor, from: WeightUnit, to: WeightUnit): Minor {
  if (from === to) return priceMinor;
  return round((priceMinor * GRAMS[to]) / GRAMS[from]);
}

/**
 * The extra unit price shown for an item sold by weight: per 100 g for kg/g
 * prices, per oz for lb prices, per lb for oz prices.
 */
export function weightUnitPrice(priceMinor: Minor, unit: WeightUnit): UnitPrice {
  switch (unit) {
    case 'kg':
      return { amountMinor: round(priceMinor / 10), per: '100g' };
    case 'g':
      return { amountMinor: priceMinor * 1000, per: 'kg' };
    case 'lb':
      return { amountMinor: round(priceMinor / 16), per: 'oz' };
    case 'oz':
      return { amountMinor: priceMinor * 16, per: 'lb' };
  }
}

/** The unit price to show for a line, or null when there's nothing useful to add. */
export function lineUnitPrice(
  line: { pricingMode: PricingMode; unitPriceMinor: Minor; weightUnit: WeightUnit | null },
  size: PackSize | null,
  imperial: boolean,
): UnitPrice | null {
  if (line.pricingMode === 'weight') {
    return line.weightUnit ? weightUnitPrice(line.unitPriceMinor, line.weightUnit) : null;
  }
  return size ? packUnitPrice(line.unitPriceMinor, size, imperial) : null;
}
