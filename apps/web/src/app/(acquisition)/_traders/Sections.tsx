import { groupDigits } from '@inrp2p/ui/format';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import { SignLights } from '../../../components/window/Sign.tsx';
import { Tick } from '../../../components/window/Slip.tsx';
import { Stamp } from '../../../components/window/Stamp.tsx';
import w from '../../../components/window/window.module.css';
import { OWN_DESK, type OwnDeskFeature, plainTerms, withTerms } from '../../../content/site.ts';
import { TRADERS_PAGE, faqItems } from '../../../content/traders.ts';
import { SEGMENTS } from '../../../server/acquisition.ts';
import { Earnings } from './Earnings.tsx';
import { Cross, TelegramGlyph } from './glyphs.tsx';
import { Head } from './Head.tsx';
import { LiveLights, LivePrice } from './LiveLights.tsx';
import { OwnFront } from './OwnFront.tsx';
import t from './traders.module.css';

/** The day, as the ink stamp has it: `22 DEC 2026`, in India. */
const today = (): string => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).toUpperCase();

/** A deal from its first line to its stamp, and four facts for the visitor who is deciding whether to believe the rest. */
export function Proof({ ceoHref, ceoHandle }: { ceoHref: string; ceoHandle: string }) {
  const { deal } = TRADERS_PAGE.hero;
  return (
    <section className={`${t.part} ${t.proof}`} aria-label="Why it is safe">
      <div className={`${w.slip} ${t.deal}`}>
        <h2>{deal.title}</h2>
        {SEGMENTS.map((seg) => (
          <ol key={seg} data-seg={seg}>
            {deal.steps[seg].map((step) => (
              <li key={step}>
                {step}
                <Tick />
              </li>
            ))}
          </ol>
        ))}
        <Stamp word="PAID" date={today()} className={t.stamp} />
        <span className={w.zig} aria-hidden="true" />
      </div>
      <ul className={t.facts}>
        {TRADERS_PAGE.proof.map((p) => (
          <li key={p.key}>
            <h3>{p.title}</h3>
            <p>
              {p.body}
              {p.key === 'ceo' ? (
                <>
                  {' '}
                  <a href={ceoHref} target="_blank" rel="noopener" data-contact="ceo_proof">
                    @{ceoHandle}
                  </a>
                </>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The money: the margin and INRP2P's fee on a board of lights, the two ways deals reach a trader, and the earnings
 * example to set at their own figures.
 */
export function Money() {
  const { money, hero } = TRADERS_PAGE;
  return (
    <section id="money" className={`${t.part} ${t.money}`} aria-labelledby="money-title">
      <Head id="money-title" title={money.heading} lede={money.lede} />
      <dl className={t.board}>
        {hero.terms.map((term) => {
          const lit = plainTerms(term.figure).replace('–', '-');
          return (
            <div key={term.figure}>
              <dd>
                <Dots text={lit} cols={dotsWide(lit) + 3} rows={9} unlit />
                <span className="ix-visually-hidden">{withTerms(term.figure)}</span>
              </dd>
              <dt>{term.label}</dt>
            </div>
          );
        })}
      </dl>
      <Earnings copy={OWN_DESK.earnings} />
      <div className={t.streams}>
        {money.streams.map((s) => (
          <div key={s.title}>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Why INRP2P, as the trader would put it: what a P2P board costs them, and what changes here — one form, two columns. */
export function Compare() {
  const { compare } = TRADERS_PAGE;
  return (
    <section id="why" className={t.part} aria-labelledby="why-title">
      <Head id="why-title" title={compare.heading} lede={compare.lede} />
      <div className={t.compare} role="table" aria-labelledby="why-title">
        <div className={t.compareHead} role="row">
          <span role="columnheader">
            <span className="ix-visually-hidden">Topic</span>
          </span>
          <span role="columnheader">{compare.them}</span>
          <span role="columnheader">{compare.us}</span>
        </div>
        {compare.rows.map((r) => (
          <div key={r.topic} role="row">
            <span role="rowheader">{r.topic}</span>
            <span role="cell" className={t.them}>
              <Cross />
              <span>{r.them}</span>
            </span>
            <span role="cell" className={t.us}>
              <Tick />
              <span>{r.us}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** How to start: four steps on one strip of tickets, what to have ready, and the way in — the qualification, said before the application. */
export function Start({ entryHref, open = false }: { entryHref: string; open?: boolean }) {
  // ADR 0040: with no reserve to start, the steps, what to have ready and the note under the way in say so.
  const base = TRADERS_PAGE.start;
  const o = TRADERS_PAGE.open;
  const start = open ? { ...base, lede: o.start.lede, steps: o.start.steps, ready: { ...base.ready, items: o.start.ready } } : base;
  const note = open ? o.stickyNote : TRADERS_PAGE.sticky.note;
  return (
    <section id="start" className={t.part} aria-labelledby="start-title">
      <Head id="start-title" title={start.heading} lede={start.lede} />
      <ol className={t.steps}>
        {start.steps.map((s, i) => (
          <li key={s.title}>
            <span aria-hidden="true">{i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
          </li>
        ))}
      </ol>
      <div className={t.ready}>
        <div className={t.list}>
          <h3>{start.ready.title}</h3>
          <ul>
            {start.ready.items.map((item) => (
              <li key={item}>
                <Tick />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className={t.go}>
          <a className={w.key} data-tone="black" href={entryHref} data-cta="start">
            {start.cta}
          </a>
          <p>{note}</p>
        </div>
      </div>
    </section>
  );
}

const FEATURE = Object.fromEntries(OWN_DESK.features.map((f) => [f.key, f])) as Record<OwnDeskFeature, (typeof OWN_DESK.features)[number]>;
/** The example a deal link is drawn with: an amount, never a rate of ours — and the word its line ends on without one, "USDT at market". */
const LINK_USDT = '5000';
const LINK_PRICE = 'market';

function Words({ feature }: { feature: OwnDeskFeature }) {
  return (
    <div className={t.words}>
      <h3>{FEATURE[feature].title}</h3>
      <p>{FEATURE[feature].body}</p>
    </div>
  );
}

/**
 * The exchange a trader gets, as it stands on their counter: the window with its address and what a client sees in it, the
 * price board, a deal link, the alerts, the team. Every price on it is the market's own, never one of ours.
 */
export function Product({ host, entryHref, signInHref }: { host: string; entryHref: string; signInHref: string }) {
  const { product } = TRADERS_PAGE;
  const { mock, cta } = OWN_DESK;
  return (
    <section id="exchange" className={`${t.part} ${t.product}`} aria-labelledby="exchange-title">
      <Head id="exchange-title" title={product.heading} lede={product.lede} />

      <article className={t.shop}>
        <div className={t.shopFront} aria-hidden="true">
          <div className={t.shopSign}>
            <SignLights text={mock.deskName.toUpperCase()} />
          </div>
          <OwnFront frame="amber" />
          <div className={t.counter}>
            <span className={t.address}>
              {host}/<b>{mock.handle}</b>
            </span>
          </div>
          <div className={t.quote}>
            <p>
              <span>{mock.sell}</span>
              <b>
                <LivePrice direction="SELL_USDT" fallback={mock.market} />
              </b>
            </p>
            <p>
              <span>{mock.buy}</span>
              <b>
                <LivePrice direction="BUY_USDT" fallback={mock.market} />
              </b>
            </p>
            <span className={w.key} data-size="sm">
              {mock.ask}
            </span>
            <span className={w.zig} />
          </div>
        </div>
        <Words feature="page" />
      </article>

      <article className={t.prices}>
        <div className={t.priceBoard} aria-hidden="true">
          <p>
            <span>{mock.youBuy}</span>
            <LiveLights direction="SELL_USDT" fallback={mock.market} cols={46} />
          </p>
          <p>
            <span>{mock.youSell}</span>
            <LiveLights direction="BUY_USDT" fallback={mock.market} cols={46} />
          </p>
          <ul>
            <li>{mock.holdFor}</li>
            {mock.holds.map((h, i) => (
              <li key={h} data-on={i === 1 || undefined}>
                {h}
              </li>
            ))}
          </ul>
        </div>
        <Words feature="prices" />
      </article>

      <div className={t.papers}>
        <article>
          <div className={t.chat} aria-hidden="true">
            <p>{mock.chat}</p>
            <div>
              <b>{mock.linkTitle}</b>
              <span>
                <strong>{groupDigits(LINK_USDT)}</strong> {mock.linkMeta} <LivePrice direction="BUY_USDT" fallback={LINK_PRICE} />
              </span>
              <em>{mock.held}</em>
              <span className={w.key} data-size="sm">
                {mock.take}
              </span>
            </div>
          </div>
          <Words feature="link" />
        </article>
        <article>
          <ul className={t.alerts} aria-hidden="true">
            {mock.alerts.map((a) => (
              <li key={a.title}>
                <TelegramGlyph size={26} />
                <span>
                  <b>{a.title}</b>
                  {a.body}
                </span>
              </li>
            ))}
          </ul>
          <Words feature="alerts" />
        </article>
        <article>
          <ul className={t.team} aria-hidden="true">
            {mock.team.map((m) => (
              <li key={m.name}>
                <i>{m.name[0]}</i>
                <b>{m.name}</b>
                {m.role}
              </li>
            ))}
          </ul>
          <Words feature="team" />
        </article>
      </div>

      <div className={t.close}>
        <h3>{product.closing}</h3>
        <div className={t.go}>
          <a className={w.key} data-tone="black" href={entryHref} data-cta="product">
            {cta.label}
          </a>
          <a href={signInHref}>{cta.signedIn}</a>
        </div>
      </div>
    </section>
  );
}

/** The questions a trader asks before giving anyone their email, and a person to ask the rest. */
export function Faq({ ceoHref, open = false }: { ceoHref: string; open?: boolean }) {
  const { faq } = TRADERS_PAGE;
  return (
    <section id="questions" className={`${t.part} ${t.faq}`} aria-labelledby="questions-title">
      <div>
        <Head id="questions-title" title={faq.heading} lede={faq.lede} />
        <div className={t.ask}>
          <h3>{faq.ask.title}</h3>
          <p>{faq.ask.body}</p>
          <a className={w.key} data-tone="paper" data-size="md" href={ceoHref} target="_blank" rel="noopener" data-contact="ceo_faq">
            <TelegramGlyph className={t.telegram} size={22} />
            {faq.ask.label}
          </a>
        </div>
      </div>
      <div className={`${w.slip} ${t.questions}`}>
        {faqItems(open).map((item, i) => (
          <details key={item.question} name="traders-faq" data-faq={`q${i + 1}`}>
            <summary>{item.question}</summary>
            <p>{withTerms(item.answer)}</p>
          </details>
        ))}
        <span className={w.zig} aria-hidden="true" />
      </div>
    </section>
  );
}

/** The last word: the way in, once more, and whose move it is, on the visor. */
export function Closing({ entryHref, signInHref, channelHref, open = false }: { entryHref: string; signInHref: string; channelHref: string; open?: boolean }) {
  const closing = open ? { ...TRADERS_PAGE.closing, body: TRADERS_PAGE.open.closingBody } : TRADERS_PAGE.closing;
  const [your = '', move = ''] = closing.robot.toUpperCase().split(' ');
  return (
    <section id="closing" className={`${t.part} ${t.closing}`} aria-labelledby="closing-title">
      <div className={t.closingWords}>
        <Head id="closing-title" title={closing.heading} lede={closing.body} />
        <div className={t.closingKeys}>
          <a className={w.key} data-tone="black" href={entryHref} data-cta="closing">
            {closing.cta}
          </a>
          <a className={w.key} data-tone="paper" href={channelHref} target="_blank" rel="noopener" data-contact="channel_closing">
            <TelegramGlyph className={t.telegram} size={24} />
            {TRADERS_PAGE.footer.channel}
          </a>
        </div>
        <a className={t.signIn} href={signInHref} data-signin="closing">
          {closing.signIn}
        </a>
      </div>
      <OwnFront frame="pink" words={[your, move]} className={t.closingWindow} />
      <div className={t.counter} />
    </section>
  );
}
