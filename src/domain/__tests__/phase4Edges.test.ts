import { buildPriceHistory, cheaperElsewhere, priceOnBasis } from '../priceHistory';
import { readReceiptTotal } from '../receiptTotal';
import { categoryBreakdown, monthlyStatus } from '../spending';
import {
  convertWeightPrice,
  formatPackSize,
  lineUnitPrice,
  packUnitPrice,
  parsePackSize,
  weightUnitPrice,
} from '../unitPrice';

/** Edge cases for the Phase 4a domain code that the main tests don't reach. */

const DAY = 86_400_000;

describe('unit prices: edges', () => {
  it('rejects sizes that are too big or fractional pieces', () => {
    expect(parsePackSize('99999999 g')).toBeNull();
    expect(parsePackSize('2.5 pc')).toBeNull();
    expect(parsePackSize('3 pcs.')).toEqual({ milli: 3000, unit: 'pc' });
  });

  it('formats whole and fractional sizes', () => {
    expect(formatPackSize({ milli: 30_000, unit: 'pc' })).toBe('30 pc');
    expect(formatPackSize({ milli: 1250, unit: 'kg' })).toBe('1.25 kg');
  });

  it('prices every pack unit, metric and imperial', () => {
    expect(packUnitPrice(5000, { milli: 500_000, unit: 'ml' }, false)).toEqual({
      amountMinor: 1000,
      per: '100ml',
    });
    expect(packUnitPrice(9000, { milli: 1500, unit: 'l' }, false)).toEqual({
      amountMinor: 600,
      per: '100ml',
    });
    expect(packUnitPrice(20_000, { milli: 1000, unit: 'kg' }, false)).toEqual({
      amountMinor: 2000,
      per: '100g',
    });
    expect(packUnitPrice(32_000, { milli: 2000, unit: 'lb' }, true)).toEqual({
      amountMinor: 1000,
      per: 'oz',
    });
    expect(packUnitPrice(1600, { milli: 16_000, unit: 'oz' }, true)).toEqual({
      amountMinor: 100,
      per: 'oz',
    });
  });

  it('gives no unit price for an empty pack or a negative price', () => {
    expect(packUnitPrice(1000, { milli: 0, unit: 'g' }, false)).toBeNull();
    expect(packUnitPrice(-1, { milli: 1000, unit: 'g' }, false)).toBeNull();
  });

  it('converts weight prices both ways and leaves same-unit prices alone', () => {
    expect(convertWeightPrice(10_000, 'kg', 'kg')).toBe(10_000);
    expect(weightUnitPrice(5, 'g')).toEqual({ amountMinor: 5000, per: 'kg' });
    expect(weightUnitPrice(1600, 'lb')).toEqual({ amountMinor: 100, per: 'oz' });
    expect(weightUnitPrice(100, 'oz')).toEqual({ amountMinor: 1600, per: 'lb' });
  });

  it('has nothing to add for a weighed line without a unit or an each line without a size', () => {
    expect(
      lineUnitPrice({ pricingMode: 'weight', unitPriceMinor: 100, weightUnit: null }, null, false),
    ).toBeNull();
    expect(
      lineUnitPrice({ pricingMode: 'each', unitPriceMinor: 100, weightUnit: null }, null, false),
    ).toBeNull();
  });
});

describe('price history: edges', () => {
  const obs = (over: object) => ({
    storeId: 'sm',
    storeName: 'SM',
    unitPriceMinor: 10_000,
    pricingMode: 'each' as const,
    weightUnit: null,
    observedAt: 10 * DAY,
    ...over,
  });

  it("can't compare per-piece with by-weight, or weights without a unit", () => {
    expect(
      priceOnBasis(obs({ pricingMode: 'weight', weightUnit: 'kg' }), {
        pricingMode: 'each',
        weightUnit: null,
      }),
    ).toBeNull();
    expect(
      priceOnBasis(obs({ pricingMode: 'weight', weightUnit: null }), {
        pricingMode: 'weight',
        weightUnit: 'kg',
      }),
    ).toBeNull();
  });

  it('has no best deal when every store charges the same', () => {
    const h = buildPriceHistory([
      obs({ storeId: 'sm', observedAt: 1 * DAY }),
      obs({ storeId: 'pg', storeName: 'Puregold', observedAt: 2 * DAY }),
    ]);
    expect(h.bestDeal).toBeNull();
    // Same price: the more recent sighting comes first.
    expect(h.stores.map((s) => s.storeId)).toEqual(['pg', 'sm']);
  });

  it('prefers the most recent of two equally cheap prices elsewhere', () => {
    const hint = cheaperElsewhere(
      { storeId: 'sm', unitPriceMinor: 10_000, pricingMode: 'each', weightUnit: null },
      [
        obs({ storeId: 'pg', storeName: 'Puregold', unitPriceMinor: 8000, observedAt: 5 * DAY }),
        obs({ storeId: 'pg', storeName: 'Puregold', unitPriceMinor: 8000, observedAt: 7 * DAY }),
        obs({ storeId: 'sm', unitPriceMinor: 7000, observedAt: 8 * DAY }),
        obs({ storeId: 'sr', storeName: 'S&R', unitPriceMinor: 12_000, observedAt: 8 * DAY }),
        obs({
          storeId: 'wm',
          storeName: 'Wet market',
          pricingMode: 'weight',
          weightUnit: 'kg',
          unitPriceMinor: 1,
          observedAt: 8 * DAY,
        }),
      ],
      10 * DAY,
    );
    expect(hint).toEqual({
      storeId: 'pg',
      storeName: 'Puregold',
      priceMinor: 8000,
      observedAt: 7 * DAY,
    });
  });
});

describe('spending: edges', () => {
  it('puts uncategorised items last and handles a period with nothing in it', () => {
    const lines = [
      { categoryId: null, lineTotalMinor: 9000, localDate: '2026-12-01' },
      { categoryId: 'cat-dairy', lineTotalMinor: 1000, localDate: '2026-12-01' },
      { categoryId: 'cat-pantry', lineTotalMinor: 3000, localDate: '2026-12-02' },
    ];
    const b = categoryBreakdown(lines, [], null);
    expect(b.rows.map((r) => r.categoryId)).toEqual(['cat-pantry', 'cat-dairy', null]);
    const empty = categoryBreakdown(lines, [], { from: '2027-01-01', to: '2027-01-31' });
    expect(empty).toMatchObject({ rows: [], itemsMinor: 0, totalMinor: 0 });
  });

  it('reports a zero cap and an overspent month without dividing by zero', () => {
    expect(monthlyStatus(0, 5000, '2026-12-14')).toMatchObject({ usageBps: 0, perWeekMinor: 0 });
    expect(monthlyStatus(1000, 5000, '2026-12-31')).toMatchObject({
      remainingMinor: -4000,
      daysLeft: 1,
      perWeekMinor: 0,
    });
  });
});

describe('receipt total: edges', () => {
  it('reads a total whose amount is on the next line', () => {
    const r = readReceiptTotal(['ITEM A 50.00', 'TOTAL', '150.00', 'THANK YOU']);
    expect(r.match).toMatchObject({ totalMinor: 15_000, source: 'label' });
  });

  it('falls back to cash minus change when no total is labelled', () => {
    const r = readReceiptTotal(['RICE 120.00', 'CASH 500.00', 'CHANGE 380.00']);
    expect(r.match).toMatchObject({ totalMinor: 12_000, source: 'cashChange' });
  });

  it('finds nothing on a receipt without totals or cash', () => {
    expect(readReceiptTotal(['HELLO', 'WORLD']).match).toBeNull();
    expect(readReceiptTotal(['TOTAL', 'THANK YOU']).match).toBeNull();
  });
});
