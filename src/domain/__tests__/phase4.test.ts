import { buildPriceHistory, cheaperElsewhere, priceOnBasis } from '../priceHistory';
import {
  categoryBreakdown,
  changeBps,
  exceedsMonthlyRemaining,
  monthlyStatus,
  monthRange,
  monthSpentMinor,
  periodRanges,
} from '../spending';
import {
  convertWeightPrice,
  formatPackSize,
  lineUnitPrice,
  packUnitPrice,
  parsePackSize,
  weightUnitPrice,
} from '../unitPrice';

const DAY = 86_400_000;

describe('pack sizes (F5)', () => {
  it.each([
    ['500 g', { milli: 500_000, unit: 'g' }],
    ['1.5L', { milli: 1500, unit: 'l' }],
    ['30 pcs', { milli: 30_000, unit: 'pc' }],
    ['12 sachets', { milli: 12_000, unit: 'pc' }],
    ['750ml', { milli: 750_000, unit: 'ml' }],
    ['2,5 kg', { milli: 2500, unit: 'kg' }],
    ['16 oz', { milli: 16_000, unit: 'oz' }],
  ])('reads "%s"', (text, size) => {
    expect(parsePackSize(text)).toEqual(size);
  });

  it.each(['', 'big', '0 g', '500', '1.5 pcs', '500 bags', '-2 kg'])('rejects "%s"', (text) => {
    expect(parsePackSize(text)).toBeNull();
  });

  it('formats a size back for editing', () => {
    expect(formatPackSize({ milli: 1500, unit: 'l' })).toBe('1.5 l');
    expect(formatPackSize({ milli: 500_000, unit: 'g' })).toBe('500 g');
  });
});

describe('unit prices', () => {
  it('gives per piece, per 100 g and per 100 ml', () => {
    expect(packUnitPrice(21900, { milli: 30_000, unit: 'pc' }, false)).toEqual({
      amountMinor: 730,
      per: 'pc',
    });
    expect(packUnitPrice(38500, { milli: 5000, unit: 'kg' }, false)).toEqual({
      amountMinor: 770,
      per: '100g',
    });
    expect(packUnitPrice(6400, { milli: 750_000, unit: 'ml' }, false)).toEqual({
      amountMinor: 853,
      per: '100ml',
    });
    expect(packUnitPrice(9900, { milli: 1000, unit: 'l' }, false)).toEqual({
      amountMinor: 990,
      per: '100ml',
    });
  });

  it('gives per oz for imperial shoppers', () => {
    expect(packUnitPrice(1000, { milli: 1000, unit: 'lb' }, true)).toEqual({
      amountMinor: 63,
      per: 'oz',
    });
  });

  it('adds the other unit for items sold by weight', () => {
    expect(weightUnitPrice(28000, 'kg')).toEqual({ amountMinor: 2800, per: '100g' });
    expect(weightUnitPrice(30, 'g')).toEqual({ amountMinor: 30_000, per: 'kg' });
    expect(weightUnitPrice(1600, 'lb')).toEqual({ amountMinor: 100, per: 'oz' });
    expect(weightUnitPrice(100, 'oz')).toEqual({ amountMinor: 1600, per: 'lb' });
  });

  it('shows nothing for a piece without a pack size', () => {
    expect(
      lineUnitPrice({ pricingMode: 'each', unitPriceMinor: 500, weightUnit: null }, null, false),
    ).toBeNull();
  });

  it('converts weight prices between units', () => {
    expect(convertWeightPrice(10000, 'kg', 'g')).toBe(10);
    expect(convertWeightPrice(45359, 'kg', 'lb')).toBe(20574);
    expect(convertWeightPrice(500, 'kg', 'kg')).toBe(500);
  });
});

const obs = (
  storeId: string,
  price: number,
  daysAgo: number,
  mode: 'each' | 'weight' = 'each',
  unit: 'kg' | 'g' | null = null,
) => ({
  storeId,
  storeName: storeId === 'sm' ? 'SM' : storeId === 'pg' ? 'Puregold' : 'Other',
  unitPriceMinor: price,
  pricingMode: mode,
  weightUnit: unit,
  observedAt: 100 * DAY - daysAgo * DAY,
});

describe('price history', () => {
  it('summarises each store and finds the best deal', () => {
    const h = buildPriceHistory([
      obs('sm', 20500, 40),
      obs('pg', 20900, 30),
      obs('sm', 21900, 5),
      obs('pg', 20450, 2),
    ]);
    expect(h.basis).toEqual({ pricingMode: 'each', weightUnit: null });
    expect(h.points.map((p) => p.priceMinor)).toEqual([20500, 20900, 21900, 20450]);
    expect(h.stores.map((s) => [s.storeName, s.lowMinor, s.highMinor, s.latestMinor])).toEqual([
      ['Puregold', 20450, 20900, 20450],
      ['SM', 20500, 21900, 21900],
    ]);
    expect(h.bestDeal).toEqual({ storeId: 'pg', storeName: 'Puregold', savesMinor: 1450 });
  });

  it('leaves out prices on another basis and converts weight units', () => {
    const h = buildPriceHistory([
      obs('sm', 5, 10, 'each'),
      obs('sm', 28, 8, 'weight', 'g'),
      obs('pg', 26000, 1, 'weight', 'kg'),
    ]);
    expect(h.skipped).toBe(1);
    expect(h.points.map((p) => p.priceMinor)).toEqual([28000, 26000]);
  });

  it('is empty without observations', () => {
    expect(buildPriceHistory([])).toMatchObject({ basis: null, points: [], bestDeal: null });
  });

  it('compares like with like only', () => {
    expect(priceOnBasis(obs('sm', 100, 0), { pricingMode: 'weight', weightUnit: 'kg' })).toBeNull();
  });
});

describe('cheaper-elsewhere hint', () => {
  const current = {
    storeId: 'sm',
    unitPriceMinor: 21900,
    pricingMode: 'each' as const,
    weightUnit: null,
  };

  it('finds the cheapest other store in the last 60 days', () => {
    const hint = cheaperElsewhere(
      current,
      [obs('pg', 20450, 14), obs('pg', 20000, 70), obs('sm', 10000, 1), obs('x', 21000, 3)],
      100 * DAY,
    );
    expect(hint).toMatchObject({ storeId: 'pg', priceMinor: 20450 });
  });

  it('stays quiet when nothing is cheaper', () => {
    expect(
      cheaperElsewhere(current, [obs('pg', 21900, 1), obs('pg', 23000, 2)], 100 * DAY),
    ).toBeNull();
  });

  it('converts weight prices to the line unit', () => {
    const hint = cheaperElsewhere(
      { storeId: 'sm', unitPriceMinor: 30000, pricingMode: 'weight', weightUnit: 'kg' },
      [obs('pg', 28, 3, 'weight', 'g')],
      100 * DAY,
    );
    expect(hint?.priceMinor).toBe(28000);
  });
});

describe('spending by category', () => {
  const lines = [
    { categoryId: 'meat', lineTotalMinor: 228065, localDate: '2026-12-03' },
    { categoryId: 'pantry', lineTotalMinor: 179195, localDate: '2026-12-10' },
    { categoryId: null, lineTotalMinor: 48870, localDate: '2026-12-11' },
    { categoryId: 'meat', lineTotalMinor: 100000, localDate: '2026-11-20' },
    { categoryId: 'pantry', lineTotalMinor: 0, localDate: '2026-12-10' },
  ];
  const coupons = [
    { couponAppliedMinor: 5000, localDate: '2026-12-10' },
    { couponAppliedMinor: 1000, localDate: '2026-11-20' },
  ];

  it('builds month and 3-month ranges with the previous period', () => {
    expect(periodRanges('month', '2026-12-14')).toEqual({
      current: { from: '2026-12-01', to: '2026-12-31' },
      previous: { from: '2026-11-01', to: '2026-11-30' },
    });
    expect(periodRanges('quarter', '2026-02-14')).toEqual({
      current: { from: '2025-12-01', to: '2026-02-28' },
      previous: { from: '2025-09-01', to: '2025-11-30' },
    });
    expect(periodRanges('all', '2026-12-14')).toEqual({ current: null, previous: null });
  });

  it('adds up categories, largest first, Other last, coupons apart', () => {
    const b = categoryBreakdown(lines, coupons, { from: '2026-12-01', to: '2026-12-31' });
    expect(b.rows.map((r) => [r.categoryId, r.totalMinor])).toEqual([
      ['meat', 228065],
      ['pantry', 179195],
      [null, 48870],
    ]);
    expect(b.rows.reduce((a, r) => a + r.shareBps, 0)).toBeCloseTo(10_000, -1);
    expect(b.itemsMinor).toBe(456130);
    expect(b.couponsMinor).toBe(5000);
    expect(b.totalMinor).toBe(451130);
  });

  it('covers everything for all time', () => {
    expect(categoryBreakdown(lines, coupons, null).totalMinor).toBe(550130);
  });

  it('reports the change from the previous period', () => {
    expect(changeBps(112, 100)).toBe(1200);
    expect(changeBps(80, 100)).toBe(-2000);
    expect(changeBps(80, 0)).toBeNull();
  });
});

describe('monthly budget (F7)', () => {
  it('adds receipt totals, or estimates where the receipt was skipped', () => {
    expect(
      monthSpentMinor([
        { actualTotalMinor: 211360, estimatedTotalMinor: 209835 },
        { actualTotalMinor: null, estimatedTotalMinor: 20000 },
      ]),
    ).toBe(231360);
  });

  it('works out what is left, days left and a weekly pace', () => {
    const s = monthlyStatus(1_200_000, 814_520, '2026-12-12');
    expect(s.remainingMinor).toBe(385_480);
    expect(s.daysLeft).toBe(20);
    expect(s.usageBps).toBe(6788);
    expect(s.perWeekMinor).toBe(134_918);
  });

  it('has no weekly pace once the month is used up', () => {
    expect(monthlyStatus(1000, 1500, '2026-02-28')).toMatchObject({
      remainingMinor: -500,
      daysLeft: 1,
      perWeekMinor: 0,
    });
  });

  it('warns when a run would go past what is left', () => {
    const s = monthlyStatus(1_200_000, 1_000_000, '2026-12-20');
    expect(exceedsMonthlyRemaining(s, 250_000)).toBe(true);
    expect(exceedsMonthlyRemaining(s, 200_000)).toBe(false);
  });

  it('knows the month range, including February in a leap year', () => {
    expect(monthRange('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});
