'use client';

import { useState } from 'react';
import type { AutoPricingView } from '@inrp2p/desk';
import { setPricingPolicyAction } from '../../../server/actions/pricing.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { TextField } from '../_desk/fields.tsx';
import { dateTime, usdt } from '../_desk/format.ts';
import { Figures, Notice, Section, SwitchCard } from '../_desk/ui.tsx';
import d from '../_desk/desk.module.css';

const whole = (v: string) => (/^\d{1,4}$/.test(v) ? Number.parseInt(v, 10) : null);
/** Basis points as a person reads them: 25 → 0.25%. */
const percent = (bps: number | null) => (bps === null ? '' : `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`);
const minutes = (seconds: number | null) => (seconds === null ? '' : seconds < 120 ? `${seconds} seconds` : `${Math.round(seconds / 60)} minutes`);

/** ADR 0028: why a request closed without a price, in the desk's words. */
const UNPRICED: Record<string, string> = {
  NO_MARKET: 'with the market stale',
  NETWORK_UNKNOWN: 'with network fees unknown',
  NO_OFFER: 'too large or small for any firm offer',
  NOT_COMPETITIVE: 'no firm offer at the market',
  NO_BID: 'no bid in time',
  OUTSIDE_LIMIT: 'only past the client’s own price',
};

/**
 * Automatic prices (ADR 0025): whether clients of the exchange get a firm price at once, whether a request nothing
 * prices is put to traders, what the last day did, and the limits both work inside. Every change is a person's, with
 * the reason and a fresh authenticator code; switching on is refused while either market reading is stale.
 */
export function AutoPricing({ view, canSet }: { view: AutoPricingView; canSet: boolean }) {
  const cmd = useCommand();
  const p = view.policy;
  const [premium, setPremium] = useState(String(p.maxPremiumBps));
  const [maxAge, setMaxAge] = useState(String(p.referenceMaxAgeSeconds));
  const [window, setWindow] = useState(String(p.rfqWindowSeconds));
  const [traders, setTraders] = useState(String(p.rfqMaxTraders));
  const stale = view.references.some((r) => !r.fresh);
  const set = (label: string, change: Omit<Parameters<typeof setPricingPolicyAction>[0], 'expectedPolicyId' | 'reason'>) => async (reason: string) =>
    (await cmd.run(label, (k) => setPricingPolicyAction({ expectedPolicyId: p.id, ...change, reason }, k))).ok;
  const limits = { premium: whole(premium), maxAge: whole(maxAge), window: whole(window), traders: whole(traders) };
  const limitsChanged = limits.premium !== p.maxPremiumBps || limits.maxAge !== p.referenceMaxAgeSeconds || limits.window !== p.rfqWindowSeconds || limits.traders !== p.rfqMaxTraders;
  const limitsValid = Object.values(limits).every((v) => v !== null);
  const day = view.lastDay;

  return (
    <>
      {cmd.dialog}
      <SwitchCard
        id="automatic-prices"
        icon="prices"
        title="Automatic prices"
        about="A client who asks gets a firm price at once — from the traders’ own offers, never worse than the market. Off, every request waits for a person."
        on={p.autoQuote}
        note={`Last changed ${dateTime(p.setAt)} by ${p.setBy}: ${p.reason}`}
        action={
          canSet ? (
            <GuardedAction
              label={p.autoQuote ? 'Switch automatic prices off' : 'Switch automatic prices on'}
              tone={p.autoQuote ? 'danger' : 'neutral'}
              trigger={p.autoQuote ? 'secondary' : 'primary'}
              stepUp
              reasonLabel="Reason"
              minReason={10}
              disabled={!p.autoQuote && stale}
              disabledReason={!p.autoQuote && stale ? 'Needs a fresh market reading first.' : null}
              consequence={p.autoQuote
                ? 'New requests wait for a person again. Prices already given keep their terms until they run out.'
                : 'Clients get a firm 60-second price the moment they ask, from the traders’ firm offers, never worse than the market reference, the deal’s network as their own line. A request nothing prices is answered at once — nothing waits for a person. Nothing is priced when the reference is stale.'}
              busy={cmd.busy}
              onConfirm={set(p.autoQuote ? 'Switch automatic prices off' : 'Switch automatic prices on', { autoQuote: !p.autoQuote })}
            />
          ) : null
        }
      >
        {stale ? (
          <Notice tone="warning" icon="clock">
            There is no market reading newer than {minutes(p.referenceMaxAgeSeconds)}. Nothing is priced automatically until the worker reads the market again.
          </Notice>
        ) : null}
        <p className={d.eyebrowLine}>The last 24 hours</p>
        <Figures
          label="The last 24 hours"
          items={[
            { key: 'q', label: 'requests priced', value: day.quoted },
            { key: 'a', label: 'prices accepted', value: day.accepted },
            { key: 'n', label: 'earned on them', value: usdt(day.acceptedNetUsdt), ...(day.accepted > 0 ? { tone: 'success' as const } : {}) },
            { key: 'r', label: 'priced by asking traders', value: day.fromRfq },
            { key: 'u', label: 'left without a price', value: day.unpriced, ...(day.unpriced > 0 ? { tone: 'warning' as const } : {}) },
          ]}
        />
        {day.unpriced > 0 ? (
          <p className={d.fieldHint}>
            Without a price: {Object.entries(day.unpricedBy).map(([why, n]) => `${n} ${UNPRICED[why] ?? why}`).join(', ')}.
          </p>
        ) : null}
      </SwitchCard>

      <SwitchCard
        icon="send"
        title="Ask traders for a price"
        about={`When no standing offer fits a request, it goes to up to ${p.rfqMaxTraders} traders for ${minutes(p.rfqWindowSeconds)}; the best answer becomes the client’s firm price.`}
        on={p.rfq}
        action={
          canSet ? (
            <GuardedAction
              label={p.rfq ? 'Stop price requests' : 'Start price requests'}
              stepUp
              reasonLabel="Reason"
              minReason={10}
              consequence={p.rfq
                ? 'A request no firm offer prices is answered at once: there is no price for it now.'
                : `A request no firm offer prices is put to up to ${p.rfqMaxTraders} traders for ${p.rfqWindowSeconds} seconds; the best bid becomes the client’s firm price.`}
              busy={cmd.busy}
              onConfirm={set(p.rfq ? 'Stop price requests' : 'Start price requests', { rfq: !p.rfq })}
            />
          ) : null
        }
      />

      {canSet ? (
        <Section icon="shield" title="Limits" hint="What automatic prices may never go past. They apply to every price from now on; prices already given keep theirs.">
          <div className={d.settings}>
            <TextField
              label="Worse than the market by, at most"
              aside="basis points"
              value={premium}
              onChange={setPremium}
              mono
              hint={limits.premium === 0 ? '0 — never worse for the client than the market.' : `${percent(limits.premium)} of the price. 100 basis points = 1%.`}
            />
            <TextField label="A market reading is fresh for" aside="seconds" value={maxAge} onChange={setMaxAge} mono hint={limits.maxAge ? `${minutes(limits.maxAge)}. Older than this, nothing is priced.` : ''} />
            <TextField label="Traders have to answer within" aside="seconds" value={window} onChange={setWindow} mono hint={limits.window ? `${minutes(limits.window)} per request.` : ''} />
            <TextField label="Traders asked per request" aside="at most" value={traders} onChange={setTraders} mono />
          </div>
          <div className={d.settingsFoot}>
            <GuardedAction
              label="Save guard-rails"
              stepUp
              reasonLabel="Reason"
              minReason={10}
              disabled={!limitsChanged || !limitsValid}
              disabledReason={!limitsValid ? 'Whole numbers only.' : !limitsChanged ? 'Nothing changed.' : null}
              consequence="Applies to every price from now on. Prices already given keep the policy they were made with."
              busy={cmd.busy}
              onConfirm={set('Save guard-rails', { maxPremiumBps: limits.premium!, referenceMaxAgeSeconds: limits.maxAge!, rfqWindowSeconds: limits.window!, rfqMaxTraders: limits.traders! })}
            />
          </div>
        </Section>
      ) : null}
    </>
  );
}
