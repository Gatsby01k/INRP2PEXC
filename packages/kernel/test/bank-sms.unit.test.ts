import { describe, expect, it } from 'vitest';
import { checkBankSms, readBankSms } from '../src/bank-sms.ts';

/**
 * ADR 0036: credit messages in the shapes India's banks send them (made-up account, people and references). What each
 * must yield is what the seller is shown beside the deal.
 */
const CREDITS: readonly { readonly bank: string; readonly text: string; readonly want: Partial<ReturnType<typeof readBankSms>> }[] = [
  {
    bank: 'HDFC, UPI',
    text: 'Money Received - INR 10,000.00 in your A/c XX8219 on 29-11-26 from VPA rahul.kumar@okaxis (UPI Ref No 432112345678). Not you? Call 18002586161 - HDFC Bank',
    want: { amount: '10000.00', reference: '432112345678', senderVpa: 'rahul.kumar@okaxis', senderName: null, accountTail: '8219', rail: 'UPI' },
  },
  {
    bank: 'SBI, UPI',
    text: 'Dear UPI user A/C X8219 credited by Rs10000.00 on date 29Nov26 trf from RAHUL KUMAR Refno 432112345678. If not u? call 1800111109. -SBI',
    want: { amount: '10000.00', reference: '432112345678', senderName: 'RAHUL KUMAR', accountTail: '8219', rail: 'UPI' },
  },
  {
    bank: 'SBI, IMPS',
    text: 'Your a/c no. XXXXXXXX8219 is credited by Rs.10,000.00 on 29-11-26 by a/c linked to mobile 9XXXXXX123-RAHUL KUMAR (IMPS Ref no 432112345678).',
    want: { amount: '10000.00', reference: '432112345678', senderName: 'RAHUL KUMAR', accountTail: '8219', rail: 'IMPS' },
  },
  {
    bank: 'ICICI, UPI',
    text: 'Dear Customer, Acct XX219 is credited with Rs 10,000.00 on 29-Nov-26 from RAHUL KUMAR. UPI:432112345678-ICICI Bank.',
    want: { amount: '10000.00', reference: '432112345678', senderName: 'RAHUL KUMAR', accountTail: '219', rail: 'UPI' },
  },
  {
    bank: 'Axis, UPI',
    text: 'INR 10000.00 credited to A/c no. XX8219 on 29-11-26 at 14:32:10 IST. Info- UPI/P2A/432112345678/RAHUL KUMAR/Axis Bank. Avl Bal- INR 52,310.55 - Axis Bank',
    want: { amount: '10000.00', reference: '432112345678', senderName: 'RAHUL KUMAR', accountTail: '8219', rail: 'UPI' },
  },
  {
    bank: 'Kotak, UPI',
    text: 'Received Rs.10000.00 in your Kotak Bank A/c X8219 from rahul.kumar@ybl on 29-11-26.UPI Ref:432112345678.',
    want: { amount: '10000.00', reference: '432112345678', senderVpa: 'rahul.kumar@ybl', senderName: null, accountTail: '8219' },
  },
  {
    bank: 'HDFC, IMPS',
    text: 'Update! INR 10,000.00 deposited in HDFC Bank A/c XX8219 on 29-NOV-26 for IMPS P2A 432112345678 RAHUL KUMAR.Avl bal INR 61,200.10. Cheque deposits in A/C are subject to clearing',
    want: { amount: '10000.00', reference: '432112345678', senderName: 'RAHUL KUMAR', accountTail: '8219', rail: 'IMPS' },
  },
  {
    bank: 'PNB, UPI',
    text: 'Your A/c XX8219 credited INR 10,000.00 on 29-11-26 through UPI. Ref No 432112345678. Avl Bal INR 15,000.00. -PNB',
    want: { amount: '10000.00', reference: '432112345678', senderName: null, accountTail: '8219', rail: 'UPI' },
  },
  {
    bank: 'Bank of Baroda, UPI',
    text: 'Rs.10000.00 Credited to A/c ...8219 thru UPI/432112345678 by rahul.kumar@okicici. Total Bal:Rs.40000.00CR. Avlbl Amt:Rs.40000.00(29-11-2026 14:32:10) - Bank of Baroda',
    want: { amount: '10000.00', reference: '432112345678', senderVpa: 'rahul.kumar@okicici', senderName: null, accountTail: '8219', rail: 'UPI' },
  },
  {
    bank: 'NEFT with an Indian grouping and a UTR',
    text: 'INR 2,50,000.00 credited to your A/c XX8219 on 29-11-26 by NEFT from RAHUL KUMAR, UTR HDFCN52026112912345678. Avl Bal INR 3,10,000.00',
    want: { amount: '250000.00', reference: 'HDFCN52026112912345678', senderName: 'RAHUL KUMAR', accountTail: '8219', rail: 'NEFT' },
  },
  {
    bank: 'a payments bank, rupee sign, mixed case',
    text: '₹10,000 received from Rahul Kumar on UPI. Ref 432112345678. -Paytm Payments Bank',
    want: { amount: '10000.00', reference: '432112345678', senderName: 'Rahul Kumar', rail: 'UPI' },
  },
];

describe('reading a bank’s credit SMS (ADR 0036)', () => {
  it.each(CREDITS)('$bank', ({ text, want }) => {
    const sms = readBankSms(text);
    expect(sms.kind).toBe('CREDIT');
    expect(sms).toMatchObject(want);
  });

  it('never reads the balance as the amount, wherever the bank puts it', () => {
    expect(readBankSms('Avl Bal INR 61,200.10. INR 500.00 credited to A/c XX8219 by UPI Ref 432112345678').amount).toBe('500.00');
  });

  it('tells money out and other messages from money in', () => {
    expect(readBankSms('Sent Rs.10000.00 From HDFC Bank A/C x8219 To rahul.kumar@okaxis On 29/11/26 Ref 432112345678 Not You? Call 18002586161').kind).toBe('DEBIT');
    expect(readBankSms('Rs 10,000.00 debited from A/c XX8219 on 29-11-26 to VPA rahul@okaxis UPI Ref 432112345678').kind).toBe('DEBIT');
    const otp = readBankSms('482913 is your OTP to log in. Do not share it with anyone.');
    expect(otp).toMatchObject({ kind: 'UNKNOWN', amount: null });
  });

  it('takes no phone number, helpline or masked account for a reference', () => {
    expect(readBankSms('Rs 500.00 credited to A/c XX8219. Call 18002586161 or 9876543210.').reference).toBeNull();
  });
});

describe('checking it against the deal', () => {
  const sbi = readBankSms(CREDITS[1]!.text);

  it('matches the exact amount, to the paisa, however the deal writes it', () => {
    expect(checkBankSms(sbi, { amount: '10000.00' }).verdict).toBe('MATCH');
    expect(checkBankSms(sbi, { amount: '10000' }).verdict).toBe('MATCH');
    expect(checkBankSms(sbi, { amount: '10000.01' }).verdict).toBe('AMOUNT_DIFFERS');
    expect(checkBankSms(sbi, { amount: '9500.00' }).verdict).toBe('AMOUNT_DIFFERS');
  });

  it('says when the message is not money in, or names no amount', () => {
    expect(checkBankSms(readBankSms('Sent Rs.10000.00 From A/C x8219 To rahul@okaxis Ref 432112345678'), { amount: '10000.00' }).verdict).toBe('NOT_A_CREDIT');
    expect(checkBankSms(readBankSms('Your A/c XX8219 has been credited. Ref 432112345678'), { amount: '10000.00' }).verdict).toBe('NO_AMOUNT');
  });

  it('compares the reference the payer gave, whole or its last digits, and the account by its last digits', () => {
    expect(checkBankSms(sbi, { amount: '10000.00', reference: '432112345678' }).referenceMatches).toBe(true);
    expect(checkBankSms(sbi, { amount: '10000.00', reference: '12345678' }).referenceMatches).toBe(true);
    expect(checkBankSms(sbi, { amount: '10000.00', reference: '999912345670' }).referenceMatches).toBe(false);
    expect(checkBankSms(sbi, { amount: '10000.00' }).referenceMatches).toBeNull();
    expect(checkBankSms(sbi, { amount: '10000.00', accountTail: '••8219' }).accountMatches).toBe(true);
    expect(checkBankSms(sbi, { amount: '10000.00', accountTail: '7731' }).accountMatches).toBe(false);
  });
});
