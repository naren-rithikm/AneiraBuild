/**
 * Convert an amount in paise to Indian-English words.
 *
 * CGST Rule 46(m) requires the invoice to state the total amount IN
 * WORDS in addition to digits. Indian convention groups by lakhs and
 * crores (not millions/billions), e.g. ₹1,48,442 → "One Lakh Forty
 * Eight Thousand Four Hundred Forty Two Rupees Only".
 *
 * Pure. No locale lookups. Capitalisation matches the standard
 * Tally / Razorpay / GST invoice convention so the auditor's eye
 * doesn't snag.
 *
 * Handles up to 99,99,99,99,99,99,999 (99 thousand crore) which is
 * obscenely generous for jewellery — but keeping the algorithm
 * generic is cheaper than capping it.
 */

const ONES: string[] = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS: string[] = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function underHundred(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

/** 0–999 → words. */
function underThousand(n: number): string {
  if (n < 100) return underHundred(n);
  const h = Math.floor(n / 100);
  const r = n % 100;
  return r ? `${ONES[h]} Hundred ${underHundred(r)}` : `${ONES[h]} Hundred`;
}

/**
 * Indian-style grouping: thousand, lakh (100 thousand), crore (10 million).
 * Past crore, we group by hundred-crores (arab) and thousand-crores (kharab)
 * but most invoices never approach that — keep it simple, recurse.
 */
function rupeesInWords(rupees: number): string {
  if (rupees === 0) return 'Zero';
  if (rupees < 0) return `Minus ${rupeesInWords(-rupees)}`;

  const crore = Math.floor(rupees / 10_000_000);
  const afterCrore = rupees % 10_000_000;
  const lakh = Math.floor(afterCrore / 100_000);
  const afterLakh = afterCrore % 100_000;
  const thousand = Math.floor(afterLakh / 1000);
  const remainder = afterLakh % 1000;

  const parts: string[] = [];
  if (crore) {
    // For very large amounts (>99 crore) recurse.
    if (crore >= 100) parts.push(`${rupeesInWords(crore)} Crore`);
    else parts.push(`${underHundred(crore)} Crore`);
  }
  if (lakh) parts.push(`${underHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${underHundred(thousand)} Thousand`);
  if (remainder) parts.push(underThousand(remainder));
  return parts.join(' ');
}

/**
 * Format a paise amount as "<rupees in words> Rupees [and <paise in
 * words> Paise] Only".
 */
export function amountInWords(paise: number): string {
  if (!Number.isFinite(paise) || !Number.isInteger(paise)) {
    throw new Error(`amountInWords: expected integer paise, got ${paise}`);
  }
  const rupees = Math.floor(paise / 100);
  const remainderPaise = paise - rupees * 100;
  const rupeesText = rupeesInWords(rupees);
  if (remainderPaise === 0) {
    return `${rupeesText} Rupees Only`;
  }
  const paiseText = underHundred(remainderPaise);
  return `${rupeesText} Rupees and ${paiseText} Paise Only`;
}
