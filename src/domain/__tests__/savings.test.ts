import {
  canFinishRun,
  computeCheckout,
  creditedSavings,
  lifetimeSavings,
  peakLifetimeSavings,
  resolveActualTotal,
  runSavings,
} from '../savings';

describe('run savings', () => {
  it('uses the receipt total when given, else the estimate', () => {
    expect(resolveActualTotal(9000, 9500)).toBe(9000);
    expect(resolveActualTotal(null, 9500)).toBe(9500);
  });
  it('is budget minus actual', () => {
    expect(runSavings(10000, 9000)).toBe(1000);
    expect(runSavings(10000, 12000)).toBe(-2000);
  });
});

describe('creditedSavings (B1 cap)', () => {
  it('caps positive savings at 30% of budget', () => {
    expect(creditedSavings(92000, 100000, 3000)).toBe(30000);
    expect(creditedSavings(10000, 100000, 3000)).toBe(10000);
  });
  it('never caps losses', () => {
    expect(creditedSavings(-50000, 100000, 3000)).toBe(-50000);
    expect(creditedSavings(0, 100000, 3000)).toBe(0);
  });
});

describe('canFinishRun (B2)', () => {
  it('blocks zero-item checkout', () => {
    expect(canFinishRun(0)).toBe(false);
    expect(canFinishRun(1)).toBe(true);
  });
});

describe('computeCheckout', () => {
  it('handles actual higher than the estimate', () => {
    expect(computeCheckout(10000, 9000, 9800, 3000)).toEqual({
      actualTotalMinor: 9800,
      savingsMinor: 200,
      creditedSavingsMinor: 200,
      capped: false,
    });
  });
  it('reports capping', () => {
    expect(computeCheckout(100000, 10000, null, 3000)).toEqual({
      actualTotalMinor: 10000,
      savingsMinor: 90000,
      creditedSavingsMinor: 30000,
      capped: true,
    });
  });
});

describe('lifetime and peak', () => {
  const runs = [
    { completedAt: 3, creditedSavingsMinor: -4000 },
    { completedAt: 1, creditedSavingsMinor: 3000 },
    { completedAt: 2, creditedSavingsMinor: 2000 },
  ];
  it('sums credited savings', () => {
    expect(lifetimeSavings(runs)).toBe(1000);
    expect(lifetimeSavings([])).toBe(0);
  });
  it('tracks the highest running total in time order', () => {
    expect(peakLifetimeSavings(runs)).toBe(5000);
  });
  it('is zero when lifetime savings are always negative', () => {
    expect(peakLifetimeSavings([{ completedAt: 1, creditedSavingsMinor: -100 }])).toBe(0);
  });
});
