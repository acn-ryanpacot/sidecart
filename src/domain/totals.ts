import { lineTotalMinor, type LineInput } from './lineItems';
import { applyBps, roundHalfUpDiv, type Minor } from './money';

export interface RunTotalsInput {
  items: readonly LineInput[];
  couponMinor: Minor;
  taxRateBps: number;
  /** true: shelf prices already include tax (Philippine VAT). false: tax is added on top (US sales tax). */
  taxIncluded: boolean;
}

export interface RunTotals {
  /** Sum of line totals after item discounts. */
  subtotal: Minor;
  /** Coupon actually applied (never more than the subtotal). */
  couponApplied: Minor;
  /** Taxable amount after its share of the coupon. */
  taxableBase: Minor;
  /** Added tax (taxIncluded = false) or the VAT already inside the prices (taxIncluded = true). */
  tax: Minor;
  /** What the register should charge. */
  estimatedTotal: Minor;
}

export interface CouponAllocation {
  couponApplied: Minor;
  taxableShare: Minor;
  nonTaxableShare: Minor;
}

/**
 * Splits a run-level coupon between taxable and non-taxable items in proportion
 * to their subtotals (DECISIONS: C2). The coupon is capped at the subtotal.
 */
export function allocateCoupon(
  coupon: Minor,
  taxableSubtotal: Minor,
  nonTaxableSubtotal: Minor,
): CouponAllocation {
  const subtotal = taxableSubtotal + nonTaxableSubtotal;
  const couponApplied = Math.min(Math.max(coupon, 0), subtotal);
  if (subtotal === 0 || couponApplied === 0) {
    return { couponApplied, taxableShare: 0, nonTaxableShare: 0 };
  }
  const taxableShare = roundHalfUpDiv(couponApplied * taxableSubtotal, subtotal);
  return { couponApplied, taxableShare, nonTaxableShare: couponApplied - taxableShare };
}

/** Tax added on top of a base: base × rate, rounded half up to the minor unit. */
export function computeAddedTax(taxableBase: Minor, taxRateBps: number): Minor {
  return applyBps(taxableBase, taxRateBps);
}

/** Tax contained in a tax-inclusive amount: amount × rate / (1 + rate), rounded half up. */
export function computeIncludedTax(taxInclusiveAmount: Minor, taxRateBps: number): Minor {
  return roundHalfUpDiv(taxInclusiveAmount * taxRateBps, 10_000 + taxRateBps);
}

export function computeRunTotals(input: RunTotalsInput): RunTotals {
  let taxableSubtotal = 0;
  let nonTaxableSubtotal = 0;
  for (const item of input.items) {
    const line = lineTotalMinor(item);
    if (item.isTaxable) taxableSubtotal += line;
    else nonTaxableSubtotal += line;
  }
  const subtotal = taxableSubtotal + nonTaxableSubtotal;
  const { couponApplied, taxableShare } = allocateCoupon(
    input.couponMinor,
    taxableSubtotal,
    nonTaxableSubtotal,
  );
  const taxableBase = taxableSubtotal - taxableShare;
  const afterCoupon = subtotal - couponApplied;

  if (input.taxIncluded) {
    return {
      subtotal,
      couponApplied,
      taxableBase,
      tax: computeIncludedTax(taxableBase, input.taxRateBps),
      estimatedTotal: afterCoupon,
    };
  }
  const tax = computeAddedTax(taxableBase, input.taxRateBps);
  return { subtotal, couponApplied, taxableBase, tax, estimatedTotal: afterCoupon + tax };
}
