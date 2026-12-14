import type { Minor } from './money';

/**
 * Finds the amount paid on a photographed receipt from on-device OCR text.
 * The result only pre-fills the checkout field: the shopper always confirms.
 *
 * Philippine receipts print several totals. TOTAL / AMOUNT DUE is the one we
 * want; SUBTOTAL, VATABLE SALES, VAT AMOUNT, CASH, CHANGE and item counts are not.
 */

export interface ReceiptMatch {
  totalMinor: Minor;
  /** Index into `lines` of the line the total came from. */
  lineIndex: number;
  /** How it was found: a total label, or cash minus change. */
  source: 'label' | 'cashChange';
}

export interface ReceiptReading {
  /** The receipt as lines, label and amount joined where OCR split them into columns. */
  lines: string[];
  match: ReceiptMatch | null;
}

function amountPattern(digits: number): RegExp {
  const whole = String.raw`(\d{1,3}(?:,\d{3})+|\d+)`;
  return digits === 0
    ? new RegExp(String.raw`(?<![\d.,])${whole}(?![\d.,]\d)`, 'g')
    : new RegExp(String.raw`(?<![\d])${whole}\s?[.,]\s?(\d{${digits}})(?!\d)`, 'g');
}

/** Every amount on a line, in minor units, left to right. */
export function amountsIn(line: string, digits = 2): Minor[] {
  const out: Minor[] = [];
  // OCR often reads a zero as the letter O inside numbers ("1,2O0.50").
  const fixed = line.replace(/(?<=[\d.,])[Oo]+(?=[\d.,])|(?<=\d)[Oo]+\b/g, (m) =>
    '0'.repeat(m.length),
  );
  for (const m of fixed.matchAll(amountPattern(digits))) {
    const whole = Number((m[1] ?? '0').replace(/,/g, ''));
    const frac = digits === 0 ? 0 : Number(m[2] ?? '0');
    const value = whole * 10 ** digits + frac;
    if (Number.isSafeInteger(value)) out.push(value);
  }
  return out;
}

function norm(line: string): string {
  return line.toUpperCase().replace(/[:;|]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Lines that mention a total but aren't the amount paid. */
const NOT_THE_TOTAL =
  /SUB ?-? ?TOTAL|\bVATABLE|\bVAT[- ]?(EXEMPT|AMOUNT|AMT|SALES|\d)|ZERO[- ]?RATED|TOTAL (QTY|QUANTITY|ITEMS?|NO\b|NUMBER|PCS|UNITS|DISCOUNTS?|SAVINGS|POINTS|VAT|TAX|TENDER(ED)?|PAYMENTS?|CHANGE)|NO\.? OF ITEMS|ITEMS? (SOLD|PURCHASED)|POINTS|SAVINGS|YOU SAVED|\bLESS\b/;

/** Total labels, strongest first. */
const TOTAL_LABELS: readonly [RegExp, number][] = [
  [/\b(TOTAL )?(AMOUNT|AMT) DUE\b|\bTOTAL DUE\b|\bGRAND TOTAL\b|\b(AMOUNT|TOTAL) PAYABLE\b/, 3],
  [/\bTOTAL( AMOUNT| AMT| PRICE)?\b(?! SALES)/, 2],
  [/\bTOTAL SALES\b/, 1],
];

function labelStrength(line: string): number {
  const n = norm(line);
  if (NOT_THE_TOTAL.test(n)) return 0;
  for (const [re, strength] of TOTAL_LABELS) if (re.test(n)) return strength;
  return 0;
}

const LETTERS = /[A-Za-z]{2,}/;

function isAmountOnly(line: string, digits: number): boolean {
  return amountsIn(line, digits).length > 0 && !LETTERS.test(line.replace(/PHP|P(?=\s?\d)/gi, ''));
}

/**
 * ML Kit often returns a receipt's labels and amounts as separate column
 * blocks. When a block of labels sits next to a block of amounts with the same
 * number of lines, join them line by line.
 */
export function joinColumns(blocks: readonly string[], digits = 2): string[] {
  const split = blocks.map((b) =>
    b
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const used = new Set<number>();
  const out: string[] = [];
  split.forEach((lines, i) => {
    if (used.has(i)) return;
    const labelsOnly = lines.length > 1 && lines.every((l) => amountsIn(l, digits).length === 0);
    if (labelsOnly) {
      const partner = split.findIndex(
        (other, j) =>
          j !== i &&
          !used.has(j) &&
          other.length === lines.length &&
          other.every((l) => isAmountOnly(l, digits)),
      );
      if (partner >= 0) {
        used.add(partner);
        const amounts = split[partner] ?? [];
        lines.forEach((l, k) => out.push(`${l} ${amounts[k] ?? ''}`.trim()));
        return;
      }
    }
    out.push(...lines);
  });
  return out;
}

/** The amount for a label line: on the line itself, or alone on the next line. */
function amountFor(lines: readonly string[], i: number, digits: number): Minor | null {
  const own = amountsIn(lines[i] ?? '', digits);
  if (own.length > 0) return own[own.length - 1] ?? null;
  const next = lines[i + 1];
  if (next !== undefined && isAmountOnly(next, digits)) {
    const a = amountsIn(next, digits);
    return a[a.length - 1] ?? null;
  }
  return null;
}

function findWord(lines: readonly string[], re: RegExp, digits: number) {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (re.test(norm(lines[i] ?? ''))) {
      const amount = amountFor(lines, i, digits);
      if (amount !== null) return { index: i, amount };
    }
  }
  return null;
}

/**
 * Reads the receipt total from OCR blocks. `digits` is the currency's decimal
 * places (2 for PHP).
 */
export function readReceiptTotal(blocks: readonly string[], digits = 2): ReceiptReading {
  const lines = joinColumns(blocks, digits);
  const candidates: { index: number; amount: Minor; strength: number }[] = [];
  lines.forEach((line, index) => {
    const strength = labelStrength(line);
    if (strength === 0) return;
    const amount = amountFor(lines, index, digits);
    if (amount !== null && amount > 0) candidates.push({ index, amount, strength });
  });

  const cash = findWord(lines, /\bCASH\b(?! ?IER)/, digits);
  const change = findWord(lines, /\bCHANGE\b/, digits);
  const cashMinusChange =
    cash && change && cash.amount >= change.amount ? cash.amount - change.amount : null;

  // A labelled total that agrees with cash − change is the safest pick.
  const agreeing = candidates.find((c) => c.amount === cashMinusChange);
  if (agreeing) {
    return {
      lines,
      match: { totalMinor: agreeing.amount, lineIndex: agreeing.index, source: 'label' },
    };
  }
  const best = [...candidates].sort(
    (a, b) => b.strength - a.strength || b.amount - a.amount || b.index - a.index,
  )[0];
  if (best) {
    return { lines, match: { totalMinor: best.amount, lineIndex: best.index, source: 'label' } };
  }
  if (cashMinusChange !== null && cashMinusChange > 0 && cash) {
    return {
      lines,
      match: { totalMinor: cashMinusChange, lineIndex: cash.index, source: 'cashChange' },
    };
  }
  return { lines, match: null };
}
