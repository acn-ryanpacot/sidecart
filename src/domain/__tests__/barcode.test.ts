import {
  expandUpcE,
  gtinCheckDigit,
  isStoreInternal,
  isValidGtin,
  normalizeBarcode,
} from '../barcode';
import { categorySlugFromTags, productDisplayName } from '../productCategory';

describe('check digits', () => {
  it('computes GTIN check digits', () => {
    expect(gtinCheckDigit('480001700103')).toBe(0);
    expect(gtinCheckDigit('9638507')).toBe(4);
    expect(gtinCheckDigit('03600029145')).toBe(2);
  });

  it('validates codes of supported lengths only', () => {
    expect(isValidGtin('4800017001030')).toBe(true);
    expect(isValidGtin('4800017001031')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true);
    expect(isValidGtin('036000291452')).toBe(true);
    expect(isValidGtin('12345')).toBe(false);
    expect(isValidGtin('48000170010a')).toBe(false);
  });
});

describe('UPC-E expansion', () => {
  it('expands each last-digit pattern', () => {
    expect(expandUpcE('04252614')).toBe('042100005264'); // last digit 2
    expect(expandUpcE('01234531')).toBe('012300000451'); // last digit 3
    expect(expandUpcE('01234543')).toBe('012340000053'); // last digit 4
    expect(expandUpcE('01234565')).toBe('012345000065'); // last digit 5–9
  });

  it('rejects bad number systems and check digits', () => {
    expect(expandUpcE('24252614')).toBeNull();
    expect(expandUpcE('04252615')).toBeNull();
    expect(expandUpcE('0425261')).toBeNull();
  });
});

describe('normalizeBarcode', () => {
  it('keeps EAN-13 and EAN-8, and pads UPC-A to 13 digits', () => {
    expect(normalizeBarcode('4800017001030')).toBe('4800017001030');
    expect(normalizeBarcode('96385074', 'ean8')).toBe('96385074');
    expect(normalizeBarcode('036000291452', 'upc_a')).toBe('0036000291452');
  });

  it('gives UPC-A, its EAN-13 form and its UPC-E form the same code', () => {
    const fromUpcA = normalizeBarcode('042100005264', 'upc_a');
    expect(normalizeBarcode('0042100005264', 'ean13')).toBe(fromUpcA);
    expect(normalizeBarcode('04252614', 'upc_e')).toBe(fromUpcA);
  });

  it('reads a typed 8-digit code as EAN-8 first, then UPC-E', () => {
    expect(normalizeBarcode('96385074')).toBe('96385074');
    expect(normalizeBarcode('04252614')).toBe('0042100005264');
  });

  it('strips spaces and dashes from typed codes', () => {
    expect(normalizeBarcode('4 800017-001030')).toBe('4800017001030');
  });

  it('rejects anything that is not a valid retail barcode', () => {
    expect(normalizeBarcode('4800017001031')).toBeNull();
    expect(normalizeBarcode('04252614', 'ean8')).toBeNull();
    expect(normalizeBarcode('12345')).toBeNull();
    expect(normalizeBarcode('https://example.com')).toBeNull();
    expect(normalizeBarcode('')).toBeNull();
  });
});

describe('isStoreInternal', () => {
  it('flags in-store codes (EAN 20–29, UPC 2 and 4)', () => {
    expect(isStoreInternal('2012345678903')).toBe(true);
    expect(isStoreInternal('0212345678909')).toBe(true);
    expect(isStoreInternal('0412345678903')).toBe(true);
    expect(isStoreInternal('4800017001030')).toBe(false);
    expect(isStoreInternal('0036000291452')).toBe(false);
    expect(isStoreInternal('96385074')).toBe(false);
  });
});

describe('categorySlugFromTags', () => {
  it('uses the most specific matching tag', () => {
    expect(categorySlugFromTags(['en:beverages', 'en:dairies', 'en:milks'])).toBe('dairy');
    expect(categorySlugFromTags(['en:dairies', 'en:dairy-drinks', 'en:chocolate-drinks'])).toBe(
      'beverages',
    );
    expect(categorySlugFromTags(['en:snacks', 'en:salty-snacks', 'en:chips'])).toBe('snacks');
    expect(categorySlugFromTags(['en:plant-based-foods', 'en:fresh-vegetables'])).toBe('produce');
    expect(categorySlugFromTags(['en:groceries', 'en:noodles', 'en:instant-noodles'])).toBe(
      'pantry',
    );
    expect(categorySlugFromTags(['en:meats', 'en:frozen-foods'])).toBe('frozen');
    expect(categorySlugFromTags(['en:breads'])).toBe('bakery');
    expect(categorySlugFromTags(['en:seafood', 'en:canned-tunas'])).toBe('pantry');
    expect(categorySlugFromTags(['en:fishes'])).toBe('meatSeafood');
  });

  it('returns null when nothing matches', () => {
    expect(categorySlugFromTags([])).toBeNull();
    expect(categorySlugFromTags(['en:unknown-thing'])).toBeNull();
  });

  it('maps the beauty and non-food databases by family', () => {
    expect(categorySlugFromTags(['en:shampoos'], 'beauty')).toBe('personalCare');
    expect(categorySlugFromTags(['en:detergents'], 'products')).toBe('household');
  });
});

describe('productDisplayName', () => {
  it('puts the brand in front unless the name already has it', () => {
    expect(productDisplayName('Powdered milk', 'Bear Brand')).toBe('Bear Brand Powdered milk');
    expect(productDisplayName('Bear Brand Swak', 'bear brand')).toBe('Bear Brand Swak');
    expect(productDisplayName('  Lucky  Me Pancit Canton ', null)).toBe('Lucky Me Pancit Canton');
    expect(productDisplayName('Corned beef', '  ')).toBe('Corned beef');
    expect(productDisplayName('Coca-Cola Original', 'COCA-COLA SERVICES SA/NV, Coca-Cola')).toBe(
      'Coca-Cola Original',
    );
    expect(productDisplayName('Corned beef', 'Purefoods, San Miguel')).toBe(
      'Purefoods Corned beef',
    );
  });
});
