'use client';

import { Money } from '@inrp2p/kernel';
import { formatInr } from '@inrp2p/ui/format';
import styles from './bank-sms.module.css';
import { type BankSmsQuestion, useBankSms } from './useBankSms.ts';

const rupees = (amount: string): string => formatInr(Money.parse(amount, 'INR'), { fraction: 'always' });

function BhaiMark() {
  return (
    <span className={styles.bhai} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <rect x="4" y="6" width="16" height="12" rx="4" />
        <circle cx="9.5" cy="12" r="1.4" />
        <circle cx="14.5" cy="12" r="1.4" />
        <path d="M12 6V3.5" />
      </svg>
    </span>
  );
}

/**
 * What Bhai read in the bank's own SMS (`useBankSms`, ADR 0036), as a card: money in or not, the amount against the
 * deal's to the paisa, who sent it, the reference against the buyer's, the account against the deal's. It decides
 * nothing: the person still confirms. An Android phone without the app is sent to get it; elsewhere it is not drawn.
 */
export function BankSmsCheck(question: BankSmsQuestion) {
  const sms = useBankSms(question);
  if (!sms) return null;
  const { check, unasked, watch } = sms;
  const { amount } = question;

  if (!check && unasked) {
    return (
      <div className={styles.card} data-tone="danger" role="status" data-testid="bank-sms">
        <BhaiMark />
        <div className={styles.text}>
          <strong>Bhai can’t vouch for this SMS</strong>
          <span>It didn’t come from a watch you started here. Check the money in your bank app before you release. Using the INRP2P app? Update it, then watch again.</span>
        </div>
        {watch ? (
          <a className={styles.again} href={watch.href} onClick={watch.onClick}>
            Watch for the SMS
          </a>
        ) : null}
      </div>
    );
  }

  if (!check) {
    return (
      <div className={styles.card} data-tone="idle" data-testid="bank-sms">
        <BhaiMark />
        <div className={styles.text}>
          <strong>Let Bhai read your bank’s SMS</strong>
          <span>Start before the money comes. When your bank’s SMS arrives, Android asks first — tap Allow, and Bhai checks the amount and who sent it.</span>
        </div>
        {watch ? (
          <a className={styles.watch} href={watch.href} onClick={watch.onClick} data-testid="bank-sms-watch">
            Watch for the SMS
          </a>
        ) : null}
      </div>
    );
  }

  const { verdict, sms: read, referenceMatches, accountMatches } = check;
  const from = read.senderName ?? read.senderVpa;
  return (
    <div className={styles.card} data-tone={verdict === 'MATCH' ? 'match' : verdict === 'AMOUNT_DIFFERS' ? 'danger' : 'idle'} role="status" data-testid="bank-sms">
      <BhaiMark />
      <div className={styles.text}>
        {verdict === 'MATCH' ? (
          <strong>
            Your bank’s SMS: {rupees(read.amount!)} received{read.rail ? ` by ${read.rail}` : ''}
          </strong>
        ) : verdict === 'AMOUNT_DIFFERS' ? (
          <strong>
            Your bank says {rupees(read.amount!)}, not {rupees(amount)}. Don’t release.
          </strong>
        ) : (
          <strong>That SMS is not money in for this deal.</strong>
        )}
        {verdict === 'MATCH' || verdict === 'AMOUNT_DIFFERS' ? (
          <dl className={styles.facts}>
            {from ? (
              <div>
                <dt>From</dt>
                <dd>{from}</dd>
              </div>
            ) : null}
            {read.reference ? (
              <div>
                <dt>Reference</dt>
                <dd>
                  <span className={styles.mono}>{read.reference}</span>
                  {referenceMatches === true ? <em data-ok="">same as the buyer’s</em> : referenceMatches === false ? <em data-bad="">not the buyer’s</em> : null}
                </dd>
              </div>
            ) : null}
            {read.accountTail ? (
              <div>
                <dt>To</dt>
                <dd>
                  account ••{read.accountTail}
                  {accountMatches === true ? <em data-ok="">this deal’s</em> : accountMatches === false ? <em data-bad="">another account</em> : null}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <span className={styles.small}>Count it only if it came from your bank’s name (like HDFCBK or SBIUPI), never from a phone number.</span>
      </div>
      {watch ? (
        <a className={styles.again} href={watch.href} onClick={watch.onClick}>
          Read another SMS
        </a>
      ) : null}
    </div>
  );
}
