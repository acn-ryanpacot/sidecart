import { normalizeName, toCsv } from '../text';
import { localDateKey, monthKey } from '../time';

describe('normalizeName', () => {
  it('lowercases, strips accents and punctuation', () => {
    expect(normalizeName('  Café   Latte!! 1L ')).toBe('cafe latte 1l');
    expect(normalizeName('Lucky Me! Pancit-Canton')).toBe('lucky me pancit canton');
    expect(normalizeName('Piña')).toBe('pina');
  });
});

describe('toCsv', () => {
  it('escapes fields', () => {
    expect(
      toCsv([
        ['name', 'price'],
        ['Eggs, large', 12.5],
        ['Say "hi"', null],
        ['line\nbreak', undefined],
      ]),
    ).toBe('name,price\r\n"Eggs, large",12.5\r\n"Say ""hi""",\r\n"line\nbreak",');
  });
});

describe('time keys', () => {
  // 2026-01-31T20:30:00Z is already Feb 1 in Manila (UTC+8)
  const t = Date.UTC(2026, 0, 31, 20, 30);
  it('uses the run time zone', () => {
    expect(localDateKey(t, 'Asia/Manila')).toBe('2026-02-01');
    expect(localDateKey(t, 'UTC')).toBe('2026-01-31');
    expect(monthKey(t, 'Asia/Manila')).toBe('2026-02');
  });
  it('falls back to UTC for an invalid zone', () => {
    expect(localDateKey(t, 'Not/AZone')).toBe('2026-01-31');
  });
});
