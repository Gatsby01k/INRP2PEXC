import { DomainError, type Money, exponentOf } from '@inrp2p/kernel';

/** The languages an amount is written out in. Hinglish writes money in English words, as a cheque in India does. */
export type WordsLanguage = 'en' | 'hi';

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const english = (n: number): string => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]!}${n % 10 ? `-${ONES[n % 10]!}` : ''}`);

/** Hindi has a word of its own for every number to ninety-nine, so they are listed rather than composed. */
const HINDI = (
  'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस ' +
  'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस ' +
  'चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ ' +
  'साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी ' +
  'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'
).split(' ');

const LANGUAGES = {
  en: { small: english, crore: 'crore', lakh: 'lakh', thousand: 'thousand', hundred: 'hundred' },
  hi: { small: (n: number) => HINDI[n]!, crore: 'करोड़', lakh: 'लाख', thousand: 'हज़ार', hundred: 'सौ' },
} as const;

/** A whole number in words, counted as India counts: crore, lakh, thousand, hundred. */
function whole(value: bigint, lang: WordsLanguage): string {
  const L = LANGUAGES[lang];
  if (value === 0n) return L.small(0);
  const out: string[] = [];
  const crore = value / 10_000_000n;
  const rest = Number(value % 10_000_000n);
  if (crore > 0n) out.push(whole(crore, lang), L.crore);
  const parts: readonly (readonly [number, string])[] = [
    [Math.floor(rest / 100_000), L.lakh],
    [Math.floor(rest / 1_000) % 100, L.thousand],
    [Math.floor(rest / 100) % 10, L.hundred],
  ];
  for (const [n, name] of parts) if (n > 0) out.push(L.small(n), name);
  if (rest % 100 > 0) out.push(L.small(rest % 100));
  return out.join(' ');
}

/**
 * An amount of rupees written out, the way a cheque and a receipt carry it in India: `Rupees fifty-one thousand two
 * hundred seventy-five only`. Read beside the figure, it catches a digit too many before the figure does. Paise are
 * named when there are any and never rounded away. `bare` gives the number alone, for a line that already says rupees.
 */
export function rupeesInWords(amount: Money<'INR'>, lang: WordsLanguage = 'en', opts: { bare?: boolean } = {}): string {
  if (amount.currency !== 'INR') throw new DomainError('CURRENCY_MISMATCH', 'rupeesInWords expects INR');
  const minor = amount.minor < 0n ? -amount.minor : amount.minor;
  const unit = 10n ** BigInt(exponentOf('INR'));
  const rupees = minor / unit;
  const paise = Number(minor % unit);
  const words = whole(rupees, lang);
  if (lang === 'hi') {
    const tail = paise ? ` ${LANGUAGES.hi.small(paise)} पैसे` : '';
    return opts.bare && !paise ? words : `${words} रुपये${tail}${opts.bare ? '' : ' मात्र'}`;
  }
  const tail = paise ? ` and ${LANGUAGES.en.small(paise)} paise` : '';
  return opts.bare ? `${words}${tail}` : `Rupees ${words}${tail} only`;
}
