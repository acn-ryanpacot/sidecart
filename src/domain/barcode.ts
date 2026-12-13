/**
 * Retail barcode handling: check digits, UPC-E expansion and one canonical form
 * per product, so the same item matches whether the camera reads it as UPC-A,
 * UPC-E or EAN-13.
 *
 * Canonical form: EAN-13 for EAN-13, UPC-A and UPC-E (UPC gets a leading 0);
 * EAN-8 stays 8 digits.
 */

/** GTIN check digit for the digits before it (weights 3,1,3,1… from the right). */
export function gtinCheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/** True for an 8, 12, 13 or 14 digit code whose last digit is a correct check digit. */
export function isValidGtin(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  return gtinCheckDigit(code.slice(0, -1)) === Number(code[code.length - 1]);
}

/**
 * Expands an 8-digit UPC-E code (number system, 6 digits, check digit) to its
 * 12-digit UPC-A form. Returns null when it is not a valid UPC-E code.
 */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0];
  const d = code.slice(1, 7);
  const check = code[7];
  const last = Number(d[5]);
  let middle: string;
  if (last <= 2) middle = `${d[0]}${d[1]}${d[5]}0000${d[2]}${d[3]}${d[4]}`;
  else if (last === 3) middle = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  else if (last === 4) middle = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  else middle = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${d[5]}`;
  const upcA = `${ns}${middle}${check}`;
  return isValidGtin(upcA) ? upcA : null;
}

/**
 * Turns a scanned or typed code into its canonical form, or null when it is not
 * a valid retail barcode. `type` is the camera's symbology (`ean13`, `ean8`,
 * `upc_a`, `upc_e`); without it, an 8-digit code is read as EAN-8 first, then
 * as UPC-E.
 */
export function normalizeBarcode(raw: string, type?: string): string | null {
  const trimmed = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(trimmed)) return null;
  switch (trimmed.length) {
    case 13:
      return isValidGtin(trimmed) ? trimmed : null;
    case 12:
      return isValidGtin(trimmed) ? `0${trimmed}` : null;
    case 8: {
      if (type !== 'upc_e' && isValidGtin(trimmed)) return trimmed;
      if (type === 'ean8') return null;
      const upcA = expandUpcE(trimmed);
      return upcA ? `0${upcA}` : null;
    }
    default:
      return null;
  }
}

/**
 * Store-internal codes (EAN-13 prefixes 20–29, which includes UPC number systems
 * 2 and 4) are printed by the store, often with the price inside. They are not in
 * any public product database, so they skip the online lookup.
 */
export function isStoreInternal(canonical: string): boolean {
  return canonical.length === 13 && (canonical[0] === '2' || /^0[24]/.test(canonical));
}
