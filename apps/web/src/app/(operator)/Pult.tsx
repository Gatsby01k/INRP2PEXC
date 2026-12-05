import Link from 'next/link';
import type { ReactNode } from 'react';
import type { WaitItem, WaitKind } from '@inrp2p/desk';
import { MarkArt } from '../../components/MarkArt.tsx';
import { Ago } from './_desk/clock.tsx';
import { Glyph, type GlyphName } from './_desk/glyphs.tsx';
import { Icon } from './_desk/icons.tsx';
import type { LampView, PullView, ReleaseView } from './_desk/pult.ts';
import p from './pult.module.css';

/**
 * The owner's Pult (ADR 0045): the top of the desk home. On the mark's orange, what waits for the owner — the three most
 * urgent things, each one tap from where it is done; beside it the system's four lamps, the real business with the test
 * accounts left out, and what Claude is building. Every line is read from live state; nothing here is kept by hand.
 */

const WAIT_GLYPH: Record<WaitKind, GlyphName> = {
  alarm: 'problems',
  release: 'check',
  stuck: 'problems',
  price: 'prices',
  bhai: 'bhai',
  approve: 'shield',
  send: 'send',
  trader: 'traders',
  trader_change: 'wallet',
  desk: 'desks',
  merge: 'document',
  release_red: 'problems',
  ci_red: 'problems',
};

/** A link that leaves the desk (GitHub) opens beside it. */
function Go({ href, external, className, children, label }: { href: string; external: boolean; className: string | undefined; children: ReactNode; label?: string }) {
  return external ? (
    <a href={href} className={className} target="_blank" rel="noreferrer" {...(label ? { 'aria-label': label } : {})}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className} scroll={false} {...(label ? { 'aria-label': label } : {})}>
      {children}
    </Link>
  );
}

function WaitRow({ item }: { item: WaitItem }) {
  return (
    <li>
      <Go href={item.href} external={item.external} className={p.wait} {...(item.external ? { label: `${item.title}: ${item.detail} (opens GitHub)` } : {})}>
        <span className={p.waitGlyph} data-tone={item.tone} aria-hidden="true">
          <Glyph name={WAIT_GLYPH[item.kind]} size={18} />
        </span>
        <span className={p.waitText}>
          <span className={p.waitTitle}>{item.title}</span>
          <span className={p.waitDetail}>{item.detail}</span>
        </span>
        <span className={p.waitEnd}>
          {item.since ? (
            <span className={p.waitAge}>
              <Ago at={item.since} />
            </span>
          ) : null}
          <Icon name={item.external ? 'arrowUpRight' : 'arrowRight'} size={14} />
        </span>
      </Go>
    </li>
  );
}

/** What waits for the owner, most urgent first: three in view, the rest a tap away. Nothing waiting is said plainly. */
export function Waiting({ items }: { items: readonly WaitItem[] }) {
  const shown = items.slice(0, 3);
  const rest = items.slice(3);
  const calm = items.length === 0;
  const alert = items.some((i) => i.tone === 'alert');
  return (
    <section className={p.waiting} aria-label="Waiting for you" data-testid="desk-focus" {...(calm ? { 'data-calm': '' } : {})}>
      <MarkArt className={p.waitingArt} stages={calm ? 3 : alert ? 1 : 2} hub={false} />
      <header className={p.waitingHead}>
        <span className={p.waitingLabel}>{calm ? 'All clear' : 'Waiting for you'}</span>
        <span className={p.waitingFigure}>
          <span className={p.waitingCount}>{items.length}</span>
          <span className={p.waitingWords}>{items.length === 1 ? 'thing to do' : 'things to do'}</span>
        </span>
      </header>
      {calm ? (
        <p className={p.waitingNote}>New work shows up here by itself.</p>
      ) : (
        <ol className={p.waits}>
          {shown.map((i) => (
            <WaitRow key={`${i.kind}:${i.href}`} item={i} />
          ))}
        </ol>
      )}
      {rest.length > 0 ? (
        <details className={p.more}>
          <summary className={p.moreSummary}>
            {rest.length} more
            <Icon name="chevronDown" size={14} />
          </summary>
          <ol className={p.waits}>
            {rest.map((i) => (
              <WaitRow key={`${i.kind}:${i.href}`} item={i} />
            ))}
          </ol>
        </details>
      ) : null}
    </section>
  );
}

function Card({ label, title, glyph, aside, children, testId }: { label: string; title: string; glyph: GlyphName; aside?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <section className={p.card} aria-label={label} data-testid={testId}>
      <header className={p.cardHead}>
        <span className={p.cardTitle}>
          <Glyph name={glyph} size={16} />
          {title}
        </span>
        {aside ? <span className={p.cardAside}>{aside}</span> : null}
      </header>
      {children}
    </section>
  );
}

/** Site, worker, TRON and money: one lamp each, worst signal first, every lamp the way to System health. */
export function Health({ lamps }: { lamps: readonly LampView[] }) {
  const worst = lamps.some((l) => l.state === 'alarm') ? 'alarm' : lamps.some((l) => l.state === 'warn') ? 'warn' : 'ok';
  return (
    <Card label="Health" title="Health" glyph="system" testId="pult-health" aside={<span className={p.verdict} data-state={worst}>{worst === 'ok' ? 'all fine' : worst === 'warn' ? 'look' : 'alarm'}</span>}>
      <ul className={p.lamps}>
        {lamps.map((l) => (
          <li key={l.id}>
            <Link href="/system" className={p.lamp} data-state={l.state} title={`${l.name}: ${l.reading}`}>
              <i className={p.lampDot} aria-hidden="true" />
              <span className={p.lampName}>{l.name}</span>
              <span className={p.lampReading}>
                {l.reading}
                {l.since ? (
                  <>
                    {' '}
                    <Ago at={l.since} />
                  </>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export interface BusinessView {
  readonly traders: number;
  readonly dealsWeek: number;
  readonly dealsEver: number;
  readonly askingWeek: number;
  /** INRP2P's take today, compact, when the operator may see earnings. */
  readonly earnedToday: string | null;
  readonly test: { readonly accounts: number; readonly traders: number; readonly trashed: number };
}

/** The real business, test accounts left out: real traders first — the goal — then deals, demand and what the day earned. */
export function Business({ view }: { view: BusinessView }) {
  const figure = (value: ReactNode, label: string, sub?: string) => (
    <span className={p.fig}>
      <span className={p.figValue}>{value}</span>
      <span className={p.figLabel}>{label}</span>
      {sub ? <span className={p.figSub}>{sub}</span> : null}
    </span>
  );
  return (
    <Card
      label="Real business"
      title="Real business"
      glyph="earnings"
      testId="pult-business"
    >
      <Link href="/trader-desk" className={p.goal} data-zero={view.traders === 0 ? '' : undefined}>
        <span className={p.goalValue}>{view.traders}</span>
        <span className={p.goalText}>
          <span className={p.goalLabel}>real trader{view.traders === 1 ? '' : 's'}</span>
          <span className={p.goalSub}>{view.traders === 0 ? 'the first one is the goal' : 'approved, not test accounts'}</span>
        </span>
      </Link>
      <div className={p.figs}>
        {figure(view.dealsWeek, view.dealsWeek === 1 ? 'deal this week' : 'deals this week', `${view.dealsEver} ever`)}
        {figure(view.askingWeek, view.askingWeek === 1 ? 'client asking' : 'clients asking', 'this week')}
        {view.earnedToday !== null ? figure(view.earnedToday, 'USDT earned', 'today') : null}
      </div>
      {/* What is left out, and where: the trash (ADR 0046) first, then the marked test accounts; nothing yet, the client book. */}
      <Link href={view.test.trashed > 0 ? '/clients?view=trash' : view.test.accounts > 0 ? '/clients?view=test' : '/clients'} className={p.cardFoot}>
        {leftOut(view.test)}
        <Icon name="arrowRight" size={12} />
      </Link>
    </Card>
  );
}

/** "12 in the trash · 2 test accounts left out", in the order the footer's link goes; nothing left out yet, the way to. */
function leftOut(test: { readonly accounts: number; readonly trashed: number }): string {
  const parts = [
    ...(test.trashed > 0 ? [`${test.trashed} in the trash`] : []),
    ...(test.accounts > 0 ? [`${test.accounts} test account${test.accounts === 1 ? '' : 's'} left out`] : []),
  ];
  return parts.length ? parts.join(' · ') : 'Move your test accounts to the trash';
}

export interface BuildView {
  /** When GitHub last read itself for the desk; null before the first word. */
  readonly heardAt: string | null;
  readonly stale: boolean;
  readonly release: ReleaseView;
  /** main's checks, when they failed: the required jobs that did, and the run. */
  readonly mainRed: { readonly failed: readonly string[]; readonly url: string | null } | null;
  readonly pulls: readonly PullView[];
  readonly repoUrl: string;
}

const RELEASE_WORDS: Record<ReleaseView['state'], string> = {
  waiting: 'Release waits for your Approve',
  running: 'Releasing now',
  red: 'The last release stopped',
  live: 'Last release went live',
  none: '',
};

/** What Claude is building: the release in one line, then the open pull requests, the ones that need the owner first. */
export function Build({ view }: { view: BuildView }) {
  const r = view.release;
  return (
    <Card
      label="Claude at work"
      title="Claude at work"
      glyph="pulse"
      testId="pult-build"
      aside={
        view.heardAt ? (
          <span className={p.heard} {...(view.stale ? { 'data-stale': '' } : {})}>
            GitHub <Ago at={view.heardAt} />
          </span>
        ) : null
      }
    >
      {view.heardAt === null ? (
        <p className={p.quiet}>GitHub has not reported yet. It does with the next CI run, or Actions → desk-pulse → Run workflow.</p>
      ) : (
        <>
          {r.state !== 'none' && r.url ? (
            <a href={r.url} className={p.release} data-state={r.state} target="_blank" rel="noreferrer">
              <i className={p.lampDot} aria-hidden="true" />
              <span className={p.releaseText}>
                <span className={p.releaseWords}>{RELEASE_WORDS[r.state]}</span>
                <span className={p.releaseTitle}>{r.title}</span>
              </span>
              <span className={p.releaseEnd}>
                {r.at ? <Ago at={r.at} /> : null}
                <Icon name="arrowUpRight" size={12} />
              </span>
            </a>
          ) : null}
          {view.mainRed ? (
            <a href={view.mainRed.url ?? `${view.repoUrl}/actions`} className={p.release} data-state="red" target="_blank" rel="noreferrer">
              <i className={p.lampDot} aria-hidden="true" />
              <span className={p.releaseText}>
                <span className={p.releaseWords}>main is red</span>
                <span className={p.releaseTitle}>{view.mainRed.failed.length > 0 ? `${view.mainRed.failed.join(', ')} failed` : 'a required check failed'}</span>
              </span>
              <span className={p.releaseEnd}>
                <Icon name="arrowUpRight" size={12} />
              </span>
            </a>
          ) : null}
          {view.pulls.length === 0 ? (
            <p className={p.quiet}>No pull request open.</p>
          ) : (
            <ul className={p.pulls}>
              {view.pulls.slice(0, 3).map((x) => (
                <li key={x.number}>
                  <a href={x.url} className={p.pull} data-state={x.state} target="_blank" rel="noreferrer" title={x.title}>
                    <span className={p.pullNumber}>#{x.number}</span>
                    <span className={p.pullTitle}>{x.title}</span>
                    <span className={p.pullState}>
                      <i className={p.lampDot} aria-hidden="true" />
                      {x.note}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <a href={`${view.repoUrl}/pulls`} className={p.cardFoot} target="_blank" rel="noreferrer">
            {view.pulls.length > 3 ? `${view.pulls.length - 3} more on GitHub` : 'Open on GitHub'}
            <Icon name="arrowUpRight" size={12} />
          </a>
        </>
      )}
    </Card>
  );
}

/** The three cards beside what waits: the operator sees those their permissions allow. */
export function PultCards({ health, business, build }: { health: ReactNode; business: ReactNode; build: ReactNode }) {
  return (
    <div className={p.cards} aria-label="The exchange right now">
      {health}
      {business}
      {build}
    </div>
  );
}
