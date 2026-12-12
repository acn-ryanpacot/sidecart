import {
  budgetLevel,
  budgetUsageBps,
  isBudgetInflated,
  remainingBudget,
  suggestBudgets,
  validateBudget,
} from '../budget';

describe('validateBudget', () => {
  it('validates', () => {
    expect(validateBudget(1)).toBeNull(); // one centavo is allowed
    expect(validateBudget(0)).toBe('notPositive');
    expect(validateBudget(-100)).toBe('notPositive');
    expect(validateBudget(1.5)).toBe('notInteger');
    expect(validateBudget(1_000_000_001)).toBe('tooLarge');
    expect(validateBudget(1_000_000_000)).toBeNull();
  });
});

describe('usage and remaining', () => {
  it('computes remaining (negative when over)', () => {
    expect(remainingBudget(10000, 2500)).toBe(7500);
    expect(remainingBudget(10000, 12000)).toBe(-2000);
  });
  it('rounds usage down', () => {
    expect(budgetUsageBps(10000, 7499)).toBe(7499);
    expect(budgetUsageBps(3, 2)).toBe(6666);
    expect(budgetUsageBps(10000, -5)).toBe(0);
    expect(budgetUsageBps(0, 0)).toBe(0);
    expect(budgetUsageBps(0, 1)).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe('budgetLevel', () => {
  it('maps usage to levels', () => {
    expect(budgetLevel(10000, 7499)).toBe('ok');
    expect(budgetLevel(10000, 7500)).toBe('caution');
    expect(budgetLevel(10000, 9000)).toBe('warning');
    expect(budgetLevel(10000, 10000)).toBe('limit');
    expect(budgetLevel(10000, 10001)).toBe('over');
  });
  it('honours custom unsorted thresholds', () => {
    expect(budgetLevel(10000, 6000, [9500, 5000])).toBe('caution');
    expect(budgetLevel(10000, 9600, [9500, 5000])).toBe('warning');
  });
  it('handles a one-centavo budget', () => {
    expect(budgetLevel(1, 0)).toBe('ok');
    expect(budgetLevel(1, 1)).toBe('limit');
    expect(budgetLevel(1, 2)).toBe('over');
  });
});

describe('budget suggestions', () => {
  const past = [
    { budgetMinor: 300000, actualTotalMinor: 250000 },
    { budgetMinor: 280000, actualTotalMinor: 260000 },
    { budgetMinor: 280000, actualTotalMinor: 270000 },
  ];
  it('suggests last budget and average spend', () => {
    expect(suggestBudgets(past)).toEqual({ lastBudget: 300000, averageSpend: 260000 });
    expect(suggestBudgets([])).toEqual({ lastBudget: null, averageSpend: null });
  });
  it('flags inflated budgets only with enough history', () => {
    expect(isBudgetInflated(600000, past)).toBe(true);
    expect(isBudgetInflated(500000, past)).toBe(false);
    expect(isBudgetInflated(9_000_000, past.slice(0, 2))).toBe(false);
    expect(
      isBudgetInflated(100, [
        { budgetMinor: 1, actualTotalMinor: 0 },
        { budgetMinor: 1, actualTotalMinor: 0 },
        { budgetMinor: 1, actualTotalMinor: 0 },
      ]),
    ).toBe(false);
  });
});
