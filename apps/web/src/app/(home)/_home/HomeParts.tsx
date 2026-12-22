import type { ReactNode } from 'react';
import Link from 'next/link';
import { MarkSign } from '../../../components/window/Stamp.tsx';
import { LangKey } from '../../../components/window/LangSwitch.tsx';
import street from '../../../components/window/img/street.webp';
import streetWide from '../../../components/window/img/street-wide.webp';
import w from '../../../components/window/window.module.css';
import { APP_PATHS, OWN_ACCOUNTS, SITE_PAGES, TELEGRAM, telegramUrl, withTerms } from '../../../content/site.ts';
import type { HomeWords } from '../../../content/window/home.ts';
import type { Lang } from '../../../i18n/lang.ts';
import { STEP_GLYPHS } from '../../(public)/_landing/app/glyphs.tsx';
import { IOS_SHEET_ID } from '../../(public)/_landing/app/ids.ts';
import { NetworkIcon } from '../../(public)/_landing/icons.tsx';
import type { Rates } from './HomeHero.tsx';
import h from './home.module.css';

/** Over the window: whose it is, the page's four parts on a computer, the language and the way in. */
export function HomeTop({ words, lang, signIn }: { words: HomeWords['nav']; lang: Lang; signIn: string }) {
  return (
    <header className={h.top}>
      <Link href="/" className={h.brand} prefetch={false}>
        <MarkSign />
        INRP2P
      </Link>
      <nav className={h.nav} aria-label={words.label}>
        <a href="#how-it-works">{words.how}</a>
        <a href="#rate">{words.prices}</a>
        <a href="#own-desk">{words.own}</a>
        <a href="#faq">{words.questions}</a>
      </nav>
      <LangKey lang={lang} label={words.language} className={h.tool} />
      <a className={h.tool} href={signIn}>
        {words.signIn}
      </a>
    </header>
  );
}

/** One deal, as its slip prints it: four lines, with the times of a deal that began a moment ago. */
export function How({ words, times }: { words: HomeWords['how']; times: readonly { readonly iso: string; readonly text: string }[] }) {
  return (
    <section className={`${h.part} ${h.how}`} id="how-it-works" aria-labelledby="how-title">
      {/* The old address of the home page's reasons, still linked from the guides: the same promise, kept here. */}
      <span id="why" />
      <h2 id="how-title">{words.title}</h2>
      <ol className={h.steps}>
        {words.lines.map(([title, body], i) => (
          <li key={title}>
            <time dateTime={times[i]?.iso}>{times[i]?.text}</time>
            <div>
              <b>{title}</b>
              <span>{body}</span>
            </div>
          </li>
        ))}
      </ol>
      <p className={h.quiet}>{words.note}</p>
    </section>
  );
}

/** The street of windows: Bhai's, and the ones with nobody's name on them yet. */
export function OwnWindow({ words, href, margin, rate }: { words: HomeWords['own']; href: string; margin: string; rate: string | null }) {
  return (
    <section className={`${h.part} ${h.own}`} id="own-desk" aria-labelledby="own-title">
      <div>
        <h2 id="own-title">{words.title}</h2>
        <p>{withTerms(words.body)}</p>
      </div>
      <Link href={href} className={`${w.key} ${h.key}`} data-tone="black" prefetch={false}>
        {words.key}
      </Link>
      <div className={h.street} aria-hidden="true">
        <picture>
          <source media="(min-width: 1024px)" srcSet={streetWide.src} width={2880} height={880} />
          <img src={street.src} width={1360} height={704} alt="" loading="lazy" decoding="async" />
        </picture>
        <span className={h.offer} data-of="bhai">₹{rate}</span>
        <span className={h.offer}>{margin}</span>
      </div>
    </section>
  );
}

/**
 * One of the small parts. On a phone it is a line of the roll that opens as a question does; on a computer there is room
 * for it, and it is open. An address that points at it (`/#rate`, `/app`) finds it open on both.
 */
function Small({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className={`${h.part} ${h.small}`} id={id} aria-labelledby={`${id}-title`}>
      <details className={h.tuck}>
        <summary>
          <h2 id={`${id}-title`}>{title}</h2>
        </summary>
        {children}
      </details>
    </section>
  );
}

export function Prices({ words, rates }: { words: HomeWords['prices']; rates: Rates | null }) {
  const rows = [
    [words.sell, rates?.SELL_USDT],
    [words.buy, rates?.BUY_USDT],
  ] as const;
  const known = rows.filter(([, r]) => r);
  return (
    <Small id="rate" title={words.title}>
      {known.length > 0 ? (
        <dl className={h.prices}>
          {known.map(([label, r]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={w.wide}>₹{r}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p className={h.quiet}>{known.length > 0 ? words.note : words.none}</p>
      <Link href="/usdt-to-inr" className={h.more} prefetch={false}>
        {words.more}
      </Link>
    </Small>
  );
}

export function Large({ words }: { words: HomeWords['large'] }) {
  return (
    <Small id="otc" title={words.title}>
      <p>{words.body}</p>
      <Link href="/usdt-otc-india" className={h.more} prefetch={false}>
        {words.more}
      </Link>
    </Small>
  );
}

/** The app (ADR 0035): Android's file, and the iPhone's two steps in the sheet the whole site shares. */
export function PhoneApp({ words }: { words: HomeWords['app'] }) {
  return (
    <Small id="app" title={words.title}>
      <p>{words.body}</p>
      <div className={h.phones}>
        <a className={w.key} data-tone="paper" data-size="sm" href={APP_PATHS.apk} download="INRP2P.apk" data-app-get="home-android">
          {words.android}
        </a>
        <button type="button" className={w.key} data-tone="paper" data-size="sm" popoverTarget={IOS_SHEET_ID} data-app-get="home-iphone">
          {words.iphone}
        </button>
      </div>
    </Small>
  );
}

/** How Bhai gets onto an iPhone: Safari adds the workspace to the home screen. A native popover, so it opens with no script. */
export function IphoneSteps({ words, workspace }: { words: HomeWords['app']['steps']; workspace: string }) {
  return (
    <div id={IOS_SHEET_ID} popover="auto" className={h.sheet} role="dialog" aria-labelledby={`${IOS_SHEET_ID}-title`}>
      <p id={`${IOS_SHEET_ID}-title`}>{words.title}</p>
      <ol>
        {words.lines.map((line, i) => {
          const Glyph = STEP_GLYPHS[i];
          return (
            <li key={line}>
              {Glyph && <Glyph />}
              {line}
            </li>
          );
        })}
      </ol>
      <a className={w.key} href={workspace}>
        {words.open}
      </a>
      <button type="button" className={w.text} popoverTarget={IOS_SHEET_ID} popoverTargetAction="hide">
        {words.close}
      </button>
    </div>
  );
}

/** How many questions a phone's roll shows before the rest are asked for. */
const FIRST = 3;

export function Questions({ words }: { words: HomeWords['faq'] }) {
  const one = ([question, answer]: readonly [string, string]) => (
    <details key={question} name="ask">
      <summary>{withTerms(question)}</summary>
      <p>{withTerms(answer)}</p>
    </details>
  );
  return (
    <section className={`${h.part} ${h.faq}`} id="faq" aria-labelledby="faq-title">
      <h2 id="faq-title">{words.title}</h2>
      <div className={h.questions}>
        {words.items.slice(0, FIRST).map(one)}
        <details className={h.rest}>
          <summary>{words.all}</summary>
          {words.items.slice(FIRST).map(one)}
        </details>
      </div>
      <a className={h.more} href={telegramUrl(TELEGRAM.ceo.handle)} target="_blank" rel="noopener noreferrer">
        {words.ask}
      </a>
    </section>
  );
}

export function Last({ words, go, href }: { words: HomeWords['last']; go: string; href: string }) {
  return (
    <section className={`${h.part} ${h.last}`} aria-labelledby="last-title">
      <h2 id="last-title">
        <span>{words[0]} </span>
        <span>{words[1]}</span>
      </h2>
      <a className={`${w.key} ${h.key}`} href={href} data-testid="home-last">
        {go}
      </a>
    </section>
  );
}

/** Every published page, INRP2P's own accounts, and the small print: on the wall, under the roll. */
export function HomeFoot({ words, app, contacts }: { words: HomeWords['footer']; app: string; contacts: readonly { readonly label: string; readonly href: string }[] }) {
  const more = [{ label: words.signIn, href: `${app}/sign-in` }, ...contacts];
  return (
    <footer className={h.foot}>
      {/* On a phone the guides are folded under their name; on a computer there is room for them all. */}
      <nav className={h.guides} aria-label={words.guides}>
        <details className={h.fold}>
          <summary>{words.guides}</summary>
          {/* Each guide by its own name, in the language it is written in. */}
          <ul lang="en">
            {SITE_PAGES.filter((p) => p.path !== '/').map((p) => (
              <li key={p.path}>
                <Link href={p.path} prefetch={false}>
                  {withTerms(p.h1)}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      </nav>
      <div className={h.follow}>
        <h2>{words.follow}</h2>
        <ul>
          {OWN_ACCOUNTS.map((a, i) => (
            <li key={a.url}>
              <a href={a.url} target="_blank" rel="noopener noreferrer">
                <NetworkIcon network={a.network} label={words.accounts[i] ?? a.label} className={h.net} />
                {words.accounts[i] ?? a.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div className={h.also}>
        <h2>{words.more}</h2>
        <ul>
          {more.map((l) => (
            <li key={l.label}>
              <a href={l.href}>{l.label}</a>
            </li>
          ))}
        </ul>
      </div>
      <div className={h.notes}>
        {words.notes.map((note) => (
          <small key={note}>{note}</small>
        ))}
      </div>
    </footer>
  );
}
