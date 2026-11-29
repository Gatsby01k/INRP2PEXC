/**
 * ADR 0036: reading the SMS a bank sends when rupees reach an account, so the seller sees, from its own bank, what arrived
 * — not a screenshot someone sent. Pure: the message is read on the phone it arrived on, and nothing here leaves it.
 *
 * Indian banks each word these messages their own way ("Money Received - INR 10,000.00 in your A/c XX1234 … UPI Ref No
 * …", "A/C X1234 credited by Rs10000.00 … trf from NAME Refno …", "Info- UPI/P2A/<ref>/NAME/…"), so this reads the parts
 * every one of them carries — that money came in, how much, the reference, who sent it, which account — and leaves out
 * what it cannot find rather than guess. The balance a message adds is never read as the amount.
 */

export type BankSmsRail = 'UPI' | 'IMPS' | 'NEFT' | 'RTGS';

export interface BankSms {
  /** Money in, money out, or neither (an OTP, an offer). */
  readonly kind: 'CREDIT' | 'DEBIT' | 'UNKNOWN';
  /** Rupees with two decimals, as written ("10000.00"), or null. */
  readonly amount: string | null;
  /** The payment's reference: the UPI or IMPS RRN, or the NEFT/RTGS UTR. */
  readonly reference: string | null;
  /** The sender's name as the bank wrote it. */
  readonly senderName: string | null;
  /** The sender's UPI ID, when the bank names it instead of (or as well as) a name. */
  readonly senderVpa: string | null;
  /** The last digits of the account the message is about. */
  readonly accountTail: string | null;
  readonly rail: BankSmsRail | null;
}

const MONEY = /(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
const BALANCE_BEFORE = /(?:bal(?:ance)?|avl|avlbl|available|limit)[^0-9]{0,12}$/i;
const CREDIT = /\b(?:credited|credit(?:ed)?\s+to|received|deposited|added\s+to)\b|credit\s+alert/i;
const DEBIT = /\b(?:debited|debit(?:ed)?\s+from|sent|spent|withdrawn|paid\s+to|transferred\s+to|purchase)\b/i;
const VPA = /(?<![\w.@-])([a-z0-9][a-z0-9._-]{1,63}@[a-z][a-z0-9]{1,30})(?![\w@])/i;
const ACCOUNT = /\ba\/?c(?:count|ct)?\.?\s*(?:no\.?)?\s*(?:ending\s*(?:with)?\s*)?[x*•.]*\s*(\d{3,6})\b|\bacct\s*[x*•.]*\s*(\d{3,6})\b/i;
const RAIL = /\b(UPI|IMPS|NEFT|RTGS)\b/i;

/** "Ref No 432…", "UPI Ref:432…", "Refno 432…", "UTR HDFCN5…", "RRN 432…", "Txn ID 432…". */
const LABELLED_REF = /(?:\bref(?:erence)?\s*(?:no\.?|number|#)?|\butr(?:\s*no\.?)?|\brrn|\btxn\s*(?:id|no\.?))\s*[:.#-]?\s*([A-Z0-9]{8,22})\b/i;
/** "UPI/P2A/432…/NAME/…", "IMPS P2A 432… NAME.", "IMPS-432…-NAME", "UPI:432…", "thru UPI/432…". */
const RAIL_REF = /\b(?:UPI|IMPS|NEFT|RTGS)[/:\- ]+(?:P2[AMP][/:\- ]+)?([A-Z0-9]{8,22})(?:[/\- ]+(?!(?:by|from|on|to|at|ref)\b)(?![\w.-]*@)([A-Za-z][A-Za-z .']{1,40}?)(?=\s*(?:[/.,(]|avl|$)))?/i;
/** A bare twelve-digit RRN, when nothing names it. */
const BARE_RRN = /(?<!\d)(\d{12})(?!\d)/;

/** Words that end a name the bank wrote after "from" or "by". */
const NAME_AFTER = /\b(?:trf\s+)?(?:from|by)\s+(?!vpa\b)(?![\w.-]*@)([A-Za-z][A-Za-z .']{1,40}?)(?=\s*(?:[(.,;:]|\bon\b|\bref|\bupi\b|\bimps\b|\bneft\b|\brtgs\b|\bavl|\bvia\b|\bthru\b|\bto\b|\bat\b|\bin\b|\butr\b|\bfrom\b|\bby\b|$))/gi;
/** "…linked to mobile 9XXXXXX123-NAME (…" */
const NAME_AFTER_MOBILE = /mobile\s+[0-9Xx*]+\s*-\s*([A-Za-z][A-Za-z .']{1,40}?)\s*(?=[(.,]|$)/i;
const NOT_A_NAME = /\b(?:bank|a\/c|acct|account|vpa|upi|imps|neft|rtgs|mobile|your|customer|ref|refno|date|rs|inr)\b/i;

function cleanName(raw: string | undefined): string | null {
  if (!raw) return null;
  const name = raw.replace(/\s+/g, ' ').trim().replace(/[ .']+$/, '');
  if (name.length < 3 || !/[A-Za-z]{2}/.test(name) || NOT_A_NAME.test(name) || name.includes('@')) return null;
  return name;
}

/** "2,50,000" or "10000.5" → "250000.00", "10000.50". */
function rupees(raw: string): string | null {
  const plain = raw.replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(plain);
  if (!m) return null;
  return `${m[1]!.replace(/^0+(?=\d)/, '')}.${(m[2] ?? '').padEnd(2, '0')}`;
}

function firstAmount(text: string): string | null {
  for (const m of text.matchAll(MONEY)) {
    const before = text.slice(Math.max(0, m.index - 20), m.index);
    if (BALANCE_BEFORE.test(before)) continue;
    const value = rupees(m[1]!);
    if (value && value !== '0.00') return value;
  }
  return null;
}

function kindOf(text: string): BankSms['kind'] {
  const credit = CREDIT.exec(text);
  const debit = DEBIT.exec(text);
  if (credit && (!debit || credit.index < debit.index)) return 'CREDIT';
  if (debit) return 'DEBIT';
  return 'UNKNOWN';
}

export function readBankSms(message: string): BankSms {
  const text = message.replace(/\s+/g, ' ').trim();
  const railRef = RAIL_REF.exec(text);
  const labelled = LABELLED_REF.exec(text);
  const reference = (labelled?.[1] ?? railRef?.[1] ?? BARE_RRN.exec(text)?.[1] ?? null)?.toUpperCase() ?? null;
  let senderName = cleanName(railRef?.[2]) ?? cleanName(NAME_AFTER_MOBILE.exec(text)?.[1]);
  if (!senderName) {
    for (const m of text.matchAll(NAME_AFTER)) {
      senderName = cleanName(m[1]);
      if (senderName) break;
    }
  }
  const account = ACCOUNT.exec(text);
  const rail = RAIL.exec(text)?.[1]?.toUpperCase() as BankSmsRail | undefined;
  return {
    kind: kindOf(text),
    amount: firstAmount(text),
    reference,
    senderName,
    senderVpa: VPA.exec(text)?.[1]?.toLowerCase() ?? null,
    accountTail: account?.[1] ?? account?.[2] ?? null,
    rail: rail ?? null,
  };
}

export type BankSmsVerdict = 'MATCH' | 'NOT_A_CREDIT' | 'NO_AMOUNT' | 'AMOUNT_DIFFERS';

export interface BankSmsCheck {
  readonly verdict: BankSmsVerdict;
  readonly sms: BankSms;
  /** The reference the payer gave and the one the bank wrote: true, false, or null when either is missing. */
  readonly referenceMatches: boolean | null;
  /** The deal's account and the one the message is about, by their last digits; null when either is missing. */
  readonly accountMatches: boolean | null;
}

const alnum = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** One reference is the other, or the end of it (a payer often gives the last digits only). */
function sameReference(a: string, b: string): boolean {
  const x = alnum(a);
  const y = alnum(b);
  if (x.length < 6 || y.length < 6) return false;
  return x === y || x.endsWith(y) || y.endsWith(x);
}

/**
 * Whether the message says what the deal expects: money in, the exact amount to the paisa. The reference and the
 * account are compared too and reported beside the verdict — a payer types its reference by hand, and a bank masks most
 * of the account — but only the amount decides.
 */
export function checkBankSms(sms: BankSms, expect: { readonly amount: string; readonly reference?: string | null; readonly accountTail?: string | null }): BankSmsCheck {
  const want = rupees(expect.amount.trim());
  const referenceMatches = sms.reference && expect.reference ? sameReference(sms.reference, expect.reference) : null;
  const wantTail = expect.accountTail?.replace(/\D/g, '') ?? '';
  const accountMatches = sms.accountTail && wantTail.length >= 3 ? wantTail.endsWith(sms.accountTail) || sms.accountTail.endsWith(wantTail) : null;
  const verdict: BankSmsVerdict = sms.kind !== 'CREDIT' ? 'NOT_A_CREDIT' : !sms.amount ? 'NO_AMOUNT' : sms.amount === want ? 'MATCH' : 'AMOUNT_DIFFERS';
  return { verdict, sms, referenceMatches, accountMatches };
}
