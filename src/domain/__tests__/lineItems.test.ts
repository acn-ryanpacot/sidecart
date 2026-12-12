import {
  effectiveDiscountMinor,
  lineGrossMinor,
  lineTotalMinor,
  parseWeightInput,
  validateLine,
  weightMilliToString,
  type LineInput,
} from '../lineItems';

const each = (over: Partial<LineInput> = {}): LineInput => ({
  pricingMode: 'each',
  unitPriceMinor: 4550,
  quantity: 2,
  weightMilli: null,
  discountMinor: 0,
  discountPercentBps: null,
  isTaxable: true,
  ...over,
});

describe('line totals', () => {
  it('multiplies each-priced items', () => {
    expect(lineGrossMinor(each())).toBe(9100);
    expect(lineTotalMinor(each({ discountMinor: 600 }))).toBe(8500);
  });

  it('prices weighted items with half-up rounding', () => {
    // ₱289.99/kg × 0.455 kg = 131.94545 → ₱131.95
    const item = each({ pricingMode: 'weight', unitPriceMinor: 28999, weightMilli: 455 });
    expect(lineGrossMinor(item)).toBe(13195);
    expect(lineGrossMinor(each({ pricingMode: 'weight', weightMilli: null }))).toBe(0);
  });

  it('applies percentage discounts and re-applies on price change', () => {
    const item = each({ discountPercentBps: 1000 });
    expect(effectiveDiscountMinor(item)).toBe(910);
    expect(lineTotalMinor({ ...item, unitPriceMinor: 5000 })).toBe(9000);
  });

  it('never goes below zero', () => {
    expect(lineTotalMinor(each({ discountMinor: 999_999 }))).toBe(0);
    expect(effectiveDiscountMinor(each({ discountMinor: -5 }))).toBe(0);
  });
});

describe('validateLine', () => {
  it('accepts valid items', () => {
    expect(validateLine(each())).toBeNull();
    expect(validateLine(each({ pricingMode: 'weight', weightMilli: 1500 }))).toBeNull();
    expect(validateLine(each({ discountPercentBps: 2500 }))).toBeNull();
  });
  it('rejects invalid items', () => {
    expect(validateLine(each({ unitPriceMinor: -1 }))).toBe('priceNegative');
    expect(validateLine(each({ unitPriceMinor: 1.5 }))).toBe('priceNegative');
    expect(validateLine(each({ quantity: 0 }))).toBe('quantityInvalid');
    expect(validateLine(each({ quantity: 1000 }))).toBe('quantityInvalid');
    expect(validateLine(each({ pricingMode: 'weight', weightMilli: null }))).toBe('weightInvalid');
    expect(validateLine(each({ pricingMode: 'weight', weightMilli: 0 }))).toBe('weightInvalid');
    expect(validateLine(each({ discountPercentBps: 10_001 }))).toBe('discountInvalid');
    expect(validateLine(each({ discountMinor: -1 }))).toBe('discountInvalid');
  });
});

describe('weight parsing', () => {
  it('parses to thousandths', () => {
    expect(parseWeightInput('1.25')).toBe(1250);
    expect(parseWeightInput('0,5')).toBe(500);
    expect(parseWeightInput('.455')).toBe(455);
    expect(parseWeightInput('2')).toBe(2000);
  });
  it('rejects bad weights', () => {
    expect(parseWeightInput('')).toBeNull();
    expect(parseWeightInput('.')).toBeNull();
    expect(parseWeightInput('0')).toBeNull();
    expect(parseWeightInput('1.2345')).toBeNull();
    expect(parseWeightInput('abc')).toBeNull();
    expect(parseWeightInput('1000.001')).toBeNull();
  });
  it('formats back', () => {
    expect(weightMilliToString(1250)).toBe('1.25');
    expect(weightMilliToString(2000)).toBe('2');
    expect(weightMilliToString(5)).toBe('0.005');
  });
});
