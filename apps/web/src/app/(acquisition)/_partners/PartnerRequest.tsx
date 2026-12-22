'use client';

import { useEffect, useId, useState } from 'react';
import { groupDigits } from '@inrp2p/ui/format';
import { report } from '../../../components/acquisition-beacon.ts';
import { monthlyUsdtOf, partnerRef, partnerTier } from '../../../components/partner-request.ts';
import { PARTNER_ACCOUNTS, PARTNER_KINDS, PARTNER_RAILS, PARTNER_SIDES, type PartnerAccount, type PartnerKind, type PartnerRail, type PartnerSide, type PartnersPageCopy } from '../../../content/partners.ts';
import { SignLights } from '../../../components/window/Sign.tsx';
import w from '../../../components/window/window.module.css';
import { TelegramGlyph } from '../_traders/glyphs.tsx';
import { OwnFront } from '../_traders/OwnFront.tsx';
import t from '../_traders/traders.module.css';
import p from './partners.module.css';

/** USDT, in thousands (D-11). */
const grouped = (n: number): string => groupDigits(String(n));

/** One question of the form: a row of boxes, one of them marked (or several, for the rails). */
function Choice<T extends string>({
  label,
  options,
  words,
  chosen,
  onPick,
  many = false,
  half = false,
}: {
  label: string;
  options: readonly T[];
  words: Record<T, string>;
  chosen: readonly T[];
  onPick: (value: T) => void;
  many?: boolean;
  /** Beside the next one, where the form is wide enough for two. */
  half?: boolean;
}) {
  return (
    <fieldset className={half ? `${p.question} ${p.half}` : p.question}>
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <button key={o} type="button" role={many ? 'checkbox' : 'radio'} aria-checked={chosen.includes(o)} onClick={() => onPick(o)}>
            {words[o]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The partner page's request (ADR 0052), on the slip out of Bhai's window: five answers that say what a business settles,
 * written out as a message to the founder and opened in Telegram — where the conversation is going to happen anyway.
 * Nothing is stored: INRP2P receives the request when the partner presses send in Telegram, and the page records only that
 * a request was written, of which kind and how large (`LEAD`, with the tier in its placement), against the campaign that
 * brought the visitor.
 */
export function PartnerRequest({ copy, ceoHandle }: { copy: PartnersPageCopy['request']; ceoHandle: string }) {
  const id = useId();
  const [kind, setKind] = useState<PartnerKind | null>(null);
  const [side, setSide] = useState<PartnerSide | null>(null);
  const [typed, setTyped] = useState('');
  const [rails, setRails] = useState<readonly PartnerRail[]>([]);
  const [account, setAccount] = useState<PartnerAccount | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    report('PARTNERS', 'VIEW');
  }, []);

  const monthly = monthlyUsdtOf(typed);
  const ready = kind !== null && side !== null && monthly > 0;
  const facts = ready ? { kind, side, monthlyUsdt: monthly, rails, account } : null;
  const message = facts
    ? [
        copy.message.head,
        `${copy.message.who}: ${copy.who.options[facts.kind]}`,
        `${copy.message.bring}: ${copy.bring.options[facts.side]}`,
        `${copy.message.volume}: ${grouped(facts.monthlyUsdt)} ${copy.volume.unit}`,
        ...(facts.rails.length ? [`${copy.message.rails}: ${facts.rails.map((r) => copy.rails.options[r]).join(', ')}`] : []),
        ...(facts.account ? [`${copy.message.account}: ${copy.account.options[facts.account]}`] : []),
        `${copy.message.ref}: ${partnerRef(facts)}`,
      ].join('\n')
    : '';
  const href = `https://t.me/${ceoHandle}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
  const lead = () => {
    if (!facts) return;
    report('PARTNERS', 'LEAD', { placement: `${facts.kind}_${partnerTier(facts).toLowerCase()}`, segment: facts.kind === 'otc' ? 'otc' : facts.side === 'inr' ? 'inr' : 'usdt' });
  };

  return (
    <>
      <div className={p.front}>
        <p className={t.shopSign} aria-hidden="true">
          <SignLights text={copy.plate} />
        </p>
        <OwnFront frame="orange" />
      </div>
      <div className={t.counter} />
      <form className={`${w.slip} ${p.request}`} id="request" onSubmit={(e) => e.preventDefault()} aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`}>{copy.title}</h2>
        <p className={p.requestLede}>{copy.lede}</p>

        <Choice label={copy.who.label} options={PARTNER_KINDS} words={copy.who.options} chosen={kind ? [kind] : []} onPick={setKind} />
        <Choice label={copy.bring.label} options={PARTNER_SIDES} words={copy.bring.options} chosen={side ? [side] : []} onPick={setSide} />
        <div className={p.question}>
          <label htmlFor={`${id}-volume`}>{copy.volume.label}</label>
          <div className={p.amount}>
            <input id={`${id}-volume`} value={monthly ? grouped(monthly) : ''} onChange={(e) => setTyped(e.target.value)} placeholder={copy.volume.placeholder} inputMode="numeric" autoComplete="off" maxLength={16} />
            <span>{copy.volume.unit}</span>
          </div>
        </div>
        <Choice
          label={copy.rails.label}
          options={PARTNER_RAILS}
          words={copy.rails.options}
          chosen={rails}
          onPick={(r) => setRails((now) => (now.includes(r) ? now.filter((x) => x !== r) : [...now, r]))}
          many
          half
        />
        <Choice label={copy.account.label} options={PARTNER_ACCOUNTS} words={copy.account.options} chosen={account ? [account] : []} onPick={setAccount} half />

        <a
          className={`${w.key} ${p.send}`}
          href={href}
          target="_blank"
          rel="noopener"
          aria-disabled={!ready}
          onClick={(e) => {
            if (!ready) e.preventDefault();
            else lead();
          }}
        >
          <TelegramGlyph size={24} className={t.telegram} />
          {copy.send}
        </a>
        <p className={p.note} aria-live="polite">
          {ready ? copy.note : copy.missing}
        </p>
        <button
          type="button"
          className={p.copy}
          disabled={!ready}
          onClick={() => {
            // The press is the signal, whether or not this browser lets the page write to the clipboard.
            report('PARTNERS', 'CONTACT', { placement: 'copy' });
            void navigator.clipboard
              ?.writeText(message)
              .then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2400);
              })
              .catch(() => undefined);
          }}
        >
          {copied ? copy.copied : copy.copy}
        </button>
        <span className={w.zig} aria-hidden="true" />
      </form>
    </>
  );
}
