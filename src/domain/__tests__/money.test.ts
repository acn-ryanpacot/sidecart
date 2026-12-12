import {
  applyBps,
  bpsToPercentString,
  currencyDigits,
  majorToMinor,
  MAX_AMOUNT_MINOR,
  minorToInputString,
  parseMoneyInput,
  parsePercentBps,
  roundHalfUpDiv,
} from '../money';

describe('currencyDigits', () => {
  it('knows common currencies', () => {
    expect(currencyDigits('PHP')).toBe(2);
    expect(currencyDigits('USD')).toBe(2);
    expect(currencyDigits('JPY')).toBe(0);
    expect(currencyDigits('KWD')).toBe(3);
  });
  it('falls back to 2 for unknown codes and caches', () => {
    expect(currencyDigits('NOT_A_CODE')).toBe(2);
    expect(currencyDigits('NOT_A_CODE')).toBe(2);
  });
});

describe('roundHalfUpDiv', () => {
  it('rounds half up', () => {
    expect(roundHalfUpDiv(5, 10)).toBe(1);
    expect(roundHalfUpDiv(4, 10)).toBe(0);
    expect(roundHalfUpDiv(15, 10)).toBe(2);
    expect(roundHalfUpDiv(25, 10)).toBe(3);
  });
  it('is symmetric for negatives and never returns -0', () => {
    expect(roundHalfUpDiv(-15, 10)).toBe(-2);
    expect(roundHalfUpDiv(-4, 10)).toBe(0);
    expect(Object.is(roundHalfUpDiv(-4, 10), -0)).toBe(false);
  });
  it('rejects bad input', () => {
    expect(() => roundHalfUpDiv(1.5, 2)).toThrow();
    expect(() => roundHalfUpDiv(1, 0)).toThrow();
  });
});

describe('applyBps', () => {
  it('computes percentages in basis points', () => {
    expect(applyBps(10_000, 825)).toBe(825);
    expect(applyBps(199, 1200)).toBe(24); // 23.88 → 24
    expect(applyBps(1, 5000)).toBe(1); // 0.5 → 1 (half up)
  });
});

describe('parseMoneyInput', () => {
  it('parses PHP amounts into centavos', () => {
    expect(parseMoneyInput('1,234.50', 'PHP')).toEqual({ ok: true, value: 123450 });
    expect(parseMoneyInput('₱ 99', 'PHP')).toEqual({ ok: true, value: 9900 });
    expect(parseMoneyInput('0.05', 'PHP')).toEqual({ ok: true, value: 5 });
    expect(parseMoneyInput('.5', 'PHP')).toEqual({ ok: true, value: 50 });
    expect(parseMoneyInput('12.', 'PHP')).toEqual({ ok: true, value: 1200 });
  });
  it('respects zero-decimal currencies', () => {
    expect(parseMoneyInput('500', 'JPY')).toEqual({ ok: true, value: 500 });
    expect(parseMoneyInput('500.5', 'JPY')).toEqual({ ok: false, error: 'tooManyDecimals' });
  });
  it('reports errors', () => {
    expect(parseMoneyInput('', 'PHP')).toEqual({ ok: false, error: 'empty' });
    expect(parseMoneyInput('abc', 'PHP')).toEqual({ ok: false, error: 'empty' });
    expect(parseMoneyInput('.', 'PHP')).toEqual({ ok: false, error: 'invalid' });
    expect(parseMoneyInput('1.2.3', 'PHP')).toEqual({ ok: false, error: 'invalid' });
    expect(parseMoneyInput('-5', 'PHP')).toEqual({ ok: false, error: 'negative' });
    expect(parseMoneyInput('1.234', 'PHP')).toEqual({ ok: false, error: 'tooManyDecimals' });
    expect(parseMoneyInput('99999999999', 'PHP')).toEqual({ ok: false, error: 'tooLarge' });
  });
  it('accepts the maximum amount exactly', () => {
    expect(parseMoneyInput('10000000.00', 'PHP')).toEqual({ ok: true, value: MAX_AMOUNT_MINOR });
  });
});

describe('minorToInputString / majorToMinor', () => {
  it('round-trips', () => {
    expect(minorToInputString(123450, 'PHP')).toBe('1234.50');
    expect(minorToInputString(5, 'PHP')).toBe('0.05');
    expect(minorToInputString(-250, 'PHP')).toBe('-2.50');
    expect(minorToInputString(500, 'JPY')).toBe('500');
    expect(majorToMinor(1250, 'PHP')).toBe(125000);
    expect(majorToMinor(25, 'JPY')).toBe(25);
  });
});

describe('percent parsing', () => {
  it('parses to basis points', () => {
    expect(parsePercentBps('12')).toBe(1200);
    expect(parsePercentBps('8.25%')).toBe(825);
    expect(parsePercentBps('0,5')).toBe(50);
    expect(parsePercentBps('100')).toBe(10000);
    expect(parsePercentBps('100.01')).toBeNull();
    expect(parsePercentBps('150', 20000)).toBe(15000);
    expect(parsePercentBps('1.234')).toBeNull();
    expect(parsePercentBps('')).toBeNull();
    expect(parsePercentBps('abc')).toBeNull();
    expect(bpsToPercentString(825)).toBe('8.25');
    expect(bpsToPercentString(1200)).toBe('12');
    expect(bpsToPercentString(50)).toBe('0.5');
  });
});
