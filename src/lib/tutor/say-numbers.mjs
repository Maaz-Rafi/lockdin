const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Whole numbers the Indian way: 125000 is "one lakh twenty five thousand". */
export function numberWords(value) {
  const n = Math.floor(value);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : '');
  for (const [size, name] of [[1e7, 'crore'], [1e5, 'lakh'], [1e3, 'thousand'], [100, 'hundred']])
    if (n >= size) return `${numberWords(n / size)} ${name}${n % size ? ` ${numberWords(n % size)}` : ''}`;
  return '';
}

/**
 * Big numbers written out, because the cloned voice reads 1,25,000 as a different number.
 * Small ones and years such as 2026 are read well as they are.
 */
export const sayNumbers = (text) =>
  text.replace(/(?<![\w.,])(\d{1,3}(?:,\d{2,3})+|\d{4,12})(\.\d+)?(?![\w]|[.,]\d)/g, (all, whole, rest = '') => {
    const n = Number(whole.replaceAll(',', ''));
    if (!whole.includes(',') && n >= 1500 && n < 2100 && !rest) return all;
    return numberWords(n) + (rest ? ` point ${[...rest.slice(1)].map((digit) => ONES[digit]).join(' ')}` : '');
  });
