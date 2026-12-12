import type { LineInput } from '../lineItems';
import { allocateCoupon, computeAddedTax, computeIncludedTax, computeRunTotals } from '../totals';

const line = (unitPriceMinor: number, isTaxable: boolean, quantity = 1): LineInput => ({
  pricingMode: 'each',
  unitPriceMinor,
  quantity,
  weightMilli: null,
  discountMinor: 0,
  discountPercentBps: null,
  isTaxable,
});

describe('tax helpers', () => {
  it('adds tax rounded half up', () => {
    expect(computeAddedTax(1000, 825)).toBe(83); // 82.5 → 83
    expect(computeAddedTax(0, 825)).toBe(0);
  });
  it('extracts included VAT', () => {
    // ₱112.00 incl. 12% VAT contains ₱12.00 VAT
    expect(computeIncludedTax(11200, 1200)).toBe(1200);
    // ₱100.00 incl. 12% → 10.714… → ₱10.71
    expect(computeIncludedTax(10000, 1200)).toBe(1071);
  });
});

describe('allocateCoupon', () => {
  it('splits in proportion', () => {
    expect(allocateCoupon(300, 2000, 1000)).toEqual({
      couponApplied: 300,
      taxableShare: 200,
      nonTaxableShare: 100,
    });
  });
  it('caps at the subtotal and handles empty carts', () => {
    expect(allocateCoupon(5000, 1000, 0).couponApplied).toBe(1000);
    expect(allocateCoupon(500, 0, 0)).toEqual({
      couponApplied: 0,
      taxableShare: 0,
      nonTaxableShare: 0,
    });
    expect(allocateCoupon(-50, 100, 100).couponApplied).toBe(0);
  });
});

describe('computeRunTotals', () => {
  const items = [line(1000, true, 2), line(550, false), line(399, true)];

  it('adds sales tax on top (US style), hand-checked', () => {
    // taxable 2399, non-taxable 550, subtotal 2949, tax 8.25% of 2399 = 197.9175 → 198
    expect(
      computeRunTotals({ items, couponMinor: 0, taxRateBps: 825, taxIncluded: false }),
    ).toEqual({
      subtotal: 2949,
      couponApplied: 0,
      taxableBase: 2399,
      tax: 198,
      estimatedTotal: 3147,
    });
  });

  it('applies a coupon before tax, proportionally', () => {
    // coupon 300: taxable share = 300×2399/2949 = 244.04 → 244; base 2155; tax 177.79 → 178
    expect(
      computeRunTotals({ items, couponMinor: 300, taxRateBps: 825, taxIncluded: false }),
    ).toEqual({
      subtotal: 2949,
      couponApplied: 300,
      taxableBase: 2155,
      tax: 178,
      estimatedTotal: 2827,
    });
  });

  it('treats VAT as included (Philippines), hand-checked', () => {
    // total = subtotal; VAT inside taxable 2399 = 2399×1200/11200 = 257.04 → 257
    expect(
      computeRunTotals({ items, couponMinor: 0, taxRateBps: 1200, taxIncluded: true }),
    ).toEqual({
      subtotal: 2949,
      couponApplied: 0,
      taxableBase: 2399,
      tax: 257,
      estimatedTotal: 2949,
    });
  });

  it('handles an empty cart', () => {
    expect(
      computeRunTotals({ items: [], couponMinor: 100, taxRateBps: 1200, taxIncluded: true }),
    ).toEqual({ subtotal: 0, couponApplied: 0, taxableBase: 0, tax: 0, estimatedTotal: 0 });
  });

  it('stays exact for ten mixed items', () => {
    const ten = Array.from({ length: 10 }, (_, i) => line(1999 + i * 101, i % 3 !== 0));
    const t = computeRunTotals({
      items: ten,
      couponMinor: 0,
      taxRateBps: 1200,
      taxIncluded: false,
    });
    const sum = ten.reduce((a, l) => a + l.unitPriceMinor, 0);
    expect(t.subtotal).toBe(sum);
    expect(t.estimatedTotal).toBe(sum + t.tax);
    expect(Number.isInteger(t.tax)).toBe(true);
  });
});
