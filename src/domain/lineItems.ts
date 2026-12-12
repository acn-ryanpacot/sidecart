import { applyBps, roundHalfUpDiv, type Minor } from './money';

export type PricingMode = 'each' | 'weight';
export type WeightUnit = 'lb' | 'kg' | 'oz' | 'g';

export const MAX_QUANTITY = 999;
/** 1,000 units of weight, stored in thousandths. */
export const MAX_WEIGHT_MILLI = 1_000_000;

export interface LineInput {
  pricingMode: PricingMode;
  unitPriceMinor: Minor;
  quantity: number;
  /** Weight in thousandths of `weightUnit` (1.25 kg → 1250). Used when pricingMode is 'weight'. */
  weightMilli: number | null;
  /** Fixed discount in minor units. Ignored when discountPercentBps is set. */
  discountMinor: Minor;
  /** Percentage discount in basis points (1000 = 10%), re-applied when price changes. */
  discountPercentBps: number | null;
  isTaxable: boolean;
}

/** Price before discount: unitPrice × quantity, or round(unitPrice × weight). */
export function lineGrossMinor(item: LineInput): Minor {
  if (item.pricingMode === 'weight') {
    return roundHalfUpDiv(item.unitPriceMinor * (item.weightMilli ?? 0), 1000);
  }
  return item.unitPriceMinor * item.quantity;
}

export function discountFromPercent(gross: Minor, percentBps: number): Minor {
  return applyBps(gross, percentBps);
}

/** The discount actually applied, never more than the gross. */
export function effectiveDiscountMinor(item: LineInput): Minor {
  const gross = lineGrossMinor(item);
  const raw =
    item.discountPercentBps !== null
      ? discountFromPercent(gross, item.discountPercentBps)
      : item.discountMinor;
  return Math.min(Math.max(raw, 0), gross);
}

/** Line total = gross − discount, never below zero. */
export function lineTotalMinor(item: LineInput): Minor {
  return Math.max(lineGrossMinor(item) - effectiveDiscountMinor(item), 0);
}

export type LineValidationError =
  'priceNegative' | 'quantityInvalid' | 'weightInvalid' | 'discountInvalid';

export function validateLine(item: LineInput): LineValidationError | null {
  if (!Number.isInteger(item.unitPriceMinor) || item.unitPriceMinor < 0) return 'priceNegative';
  if (item.pricingMode === 'each') {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY) {
      return 'quantityInvalid';
    }
  } else if (
    item.weightMilli === null ||
    !Number.isInteger(item.weightMilli) ||
    item.weightMilli <= 0 ||
    item.weightMilli > MAX_WEIGHT_MILLI
  ) {
    return 'weightInvalid';
  }
  if (item.discountPercentBps !== null) {
    if (item.discountPercentBps < 0 || item.discountPercentBps > 10_000) return 'discountInvalid';
  } else if (!Number.isInteger(item.discountMinor) || item.discountMinor < 0) {
    return 'discountInvalid';
  }
  return null;
}

/** Parses a typed weight like "1.25" into thousandths without floating point. */
export function parseWeightInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (!/^\d*(\.\d{0,3})?$/.test(cleaned) || cleaned === '' || cleaned === '.') return null;
  const [whole = '', frac = ''] = cleaned.split('.');
  const value = (whole === '' ? 0 : Number(whole)) * 1000 + Number(frac.padEnd(3, '0') || '0');
  return value > 0 && value <= MAX_WEIGHT_MILLI ? value : null;
}

export function weightMilliToString(weightMilli: number): string {
  const whole = Math.floor(weightMilli / 1000);
  const frac = String(weightMilli % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}
