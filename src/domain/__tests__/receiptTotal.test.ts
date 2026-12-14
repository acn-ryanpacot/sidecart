import { amountsIn, joinColumns, readReceiptTotal } from '../receiptTotal';

/**
 * Ten receipt texts in the shapes ML Kit returns for Philippine supermarket,
 * convenience-store and pharmacy receipts. They're written for these tests
 * (store names are generic); the real-photo check (8 of 10) needs actual
 * receipts on a phone.
 */
const FIXTURES: { name: string; blocks: string[]; total: number }[] = [
  {
    name: 'supermarket, label and amount on one line',
    blocks: [
      'SUPERMARKET CUBAO\nVAT REG TIN 000-123-456-000\nOR# 0012345',
      'JASMINE RICE 5KG 385.00\nEGGS TRAY 30 245.00\nCOFFEE 3IN1 30S 219.00',
      'SUBTOTAL 2,163.60\nLESS: COUPON 50.00\nTOTAL DUE 2,113.60\nCASH 2,200.00\nCHANGE 86.40',
      'VATABLE SALES 1,887.14\nVAT 12% 226.46\nVAT-EXEMPT SALES 0.00',
    ],
    total: 211360,
  },
  {
    name: 'hypermarket, labels and amounts in separate columns',
    blocks: [
      'HYPERMART\nTHANK YOU FOR SHOPPING',
      'SUB TOTAL\nTOTAL\nCASH\nCHANGE',
      '1,612.25\n1,612.25\n2,000.00\n387.75',
      'VATABLE SALES\nVAT AMOUNT',
      '1,439.51\n172.74',
    ],
    total: 161225,
  },
  {
    name: 'convenience store, AMOUNT DUE with peso sign',
    blocks: [
      'CONVENIENCE STORE #123\nTXN 98765',
      'BOTTLED WATER 1L P25.00\nSANDWICH P65.00',
      'TOTAL QTY 2\nAMOUNT DUE ₱90.00\nCASH ₱100.00\nCHANGE ₱10.00',
    ],
    total: 9000,
  },
  {
    name: 'pharmacy with senior discount',
    blocks: [
      'DRUGSTORE BRANCH 12',
      'PARACETAMOL 500MG 10S 45.00\nVITAMIN C 30S 210.00',
      'SUBTOTAL 255.00\nLESS SC DISC 20% 51.00\nTOTAL AMOUNT DUE 204.00\nCASH 500.00\nCHANGE 296.00',
    ],
    total: 20400,
  },
  {
    name: 'grocery, the label sits one line above the amount',
    blocks: ['NEIGHBOURHOOD GROCERY', 'TOTAL', '1,045.50', 'CASH', '1,100.00', 'CHANGE', '54.50'],
    total: 104550,
  },
  {
    name: 'warehouse club, GRAND TOTAL and total items',
    blocks: [
      'WAREHOUSE CLUB MEMBER 1234',
      'TOTAL ITEMS 14\nSUBTOTAL 4,860.00\nGRAND TOTAL 4,860.00',
      'CREDIT CARD 4,860.00',
      'TOTAL SAVINGS 320.00',
    ],
    total: 486000,
  },
  {
    name: 'mini mart, OCR reads a zero as the letter O',
    blocks: ['MINI MART', 'SUBTOTAL 1,2O0.50\nTOTAL 1,2O0.50\nCASH 1,5OO.00\nCHANGE 299.50'],
    total: 120050,
  },
  {
    name: 'decimal comma from OCR',
    blocks: ['MARKET', 'TOTAL 356,75\nCASH 500,00\nCHANGE 143,25'],
    total: 35675,
  },
  {
    name: 'department store, TOTAL SALES (VAT INCLUSIVE) only',
    blocks: [
      'DEPARTMENT STORE GROCERY',
      'VATABLE SALES 2,232.14\nVAT 12% 267.86\nTOTAL SALES (VAT INCLUSIVE) 2,500.00',
      'CASHIER: ANNA',
    ],
    total: 250000,
  },
  {
    name: 'no total label: cash minus change',
    blocks: [
      'SARI-SARI',
      'CANNED TUNA 2 @ 42.00 84.00\nNOODLES 3 @ 14.50 43.50',
      'CASH 200.00\nCHANGE 72.50',
    ],
    total: 12750,
  },
];

describe('readReceiptTotal on Philippine receipt texts', () => {
  it.each(FIXTURES)('$name', ({ blocks, total }) => {
    const { match } = readReceiptTotal(blocks);
    expect(match?.totalMinor).toBe(total);
  });

  it('gets at least 8 of the 10 right (the acceptance bar; currently all 10)', () => {
    const right = FIXTURES.filter((f) => readReceiptTotal(f.blocks).match?.totalMinor === f.total);
    expect(right.length).toBeGreaterThanOrEqual(8);
    expect(right).toHaveLength(10);
  });

  it('points at the line the total came from', () => {
    const fixture = FIXTURES[0];
    if (!fixture) throw new Error('missing fixture');
    const reading = readReceiptTotal(fixture.blocks);
    expect(reading.lines[reading.match?.lineIndex ?? -1]).toBe('TOTAL DUE 2,113.60');
  });

  it('says so when there is no total to find', () => {
    expect(readReceiptTotal(['HELLO WORLD', 'THANK YOU']).match).toBeNull();
    expect(readReceiptTotal([]).lines).toEqual([]);
  });

  it('marks a total found from cash and change', () => {
    const last = FIXTURES[FIXTURES.length - 1];
    if (!last) throw new Error('missing fixture');
    expect(readReceiptTotal(last.blocks).match?.source).toBe('cashChange');
  });
});

describe('amountsIn', () => {
  it('reads grouped amounts, peso signs and 2-decimal values', () => {
    expect(amountsIn('TOTAL ₱1,234.50')).toEqual([123450]);
    expect(amountsIn('2 @ 42.00 84.00')).toEqual([4200, 8400]);
    expect(amountsIn('TOTAL QTY 14')).toEqual([]);
    expect(amountsIn('CASH 1,5OO.00')).toEqual([150000]);
    expect(amountsIn('TOTAL 2O0.5O')).toEqual([20050]);
    expect(amountsIn('ORDER NO 12')).toEqual([]);
  });

  it('supports currencies without decimals', () => {
    expect(amountsIn('TOTAL 1,250', 0)).toEqual([1250]);
  });
});

describe('joinColumns', () => {
  it('joins a label column with an amount column of the same length', () => {
    expect(joinColumns(['TOTAL\nCASH', '90.00\n100.00'])).toEqual(['TOTAL 90.00', 'CASH 100.00']);
  });

  it('leaves blocks alone when the columns do not line up', () => {
    expect(joinColumns(['TOTAL\nCASH\nCHANGE', '90.00\n100.00'])).toEqual([
      'TOTAL',
      'CASH',
      'CHANGE',
      '90.00',
      '100.00',
    ]);
  });
});
