'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { LazyMotion, MotionConfig, domMax, m } from 'framer-motion';
import { useDeskNow } from './clock.tsx';
import { CommandGlyph, Icon } from './icons.tsx';
import { Glyph } from './glyphs.tsx';
import { openPalette, openShortcuts } from './events.ts';
import { type NavEntry, type NavGroup, within } from './sections.ts';
import sh from '../shell.module.css';

/** The pill under the current area slides to the next one on a spring — the client workspace's own motion. */
const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.9 } as const;

/** The passkeys sheet (ADR 0044) loads when the operator opens it, never with the page. */
const PasskeySheet = dynamic(() => import('./Passkeys.tsx').then((mod) => mod.PasskeySheet), { ssr: false });

const IST_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });

const waitingIn = (entries: readonly NavEntry[]) => entries.reduce((n, e) => n + (e.tone && e.count ? e.count : 0), 0);
const blockedIn = (entries: readonly NavEntry[]) => entries.some((e) => e.tone === 'alert' && (e.count ?? 0) > 0);

/**
 * The console's masthead. Five areas across the top, each a question an operator comes with; the area you are in sits
 * on a pill of the mark's orange, and its pages are the row under it. Pointing at an area opens what is inside it —
 * every page with its picture, its name and what it is for — so nobody has to learn where things live. On a phone the
 * areas are a bar at the thumb and the pages scroll under the title.
 *
 * Pages the operator's roles cannot reach are not rendered — a courtesy rather than the control: every page re-checks
 * and every command authorizes itself.
 */
export function Masthead({
  groups,
  operator,
  mark,
  held,
}: {
  groups: readonly NavGroup[];
  operator: { name: string; roles: string; economics: boolean };
  mark: string;
  /** Outgoing payments are held (RUNBOOKS `restore-fence`): the pulse says so on every page. */
  held: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [account, setAccount] = useState(false);
  const [passkeys, setPasskeys] = useState(false);
  // An area whose panel was just used stays shut until the pointer comes back to it: a page opened from the panel is
  // not left standing under it.
  const [shut, setShut] = useState<string | null>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const now = useDeskNow();

  const here = groups.find((g) => g.entries.some((e) => within(pathname, e.href)));
  const section = here?.entries.find((e) => within(pathname, e.href));

  useEffect(() => {
    setAccount(false);
  }, [pathname]);
  useEffect(() => {
    if (!account) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccount(false);
    };
    const onDown = (e: MouseEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) setAccount(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [account]);

  const signOut = async () => {
    setLeaving(true);
    try {
      await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    } finally {
      router.push('/sign-in');
      router.refresh();
    }
  };

  const count = (n: number, alert: boolean, className: string | undefined) =>
    n > 0 ? (
      <span className={className} data-tone={alert ? 'alert' : 'action'} aria-label={`${n} ${alert ? 'blocked' : 'waiting'}`}>
        {n}
      </span>
    ) : null;

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <header className={sh.masthead}>
          <Link href="/" className={sh.brand} aria-label="INRP2P console">
            <img src={mark} alt="" width={36} height={36} className={sh.brandMark} />
            <span className={sh.brandText}>
              <span className={sh.brandName}>INRP2P</span>
              <span className={sh.brandSub}>{section && section.href !== '/' ? section.label : 'Console'}</span>
            </span>
          </Link>

          <nav className={sh.areas} aria-label="Desk sections">
            {groups.map((g) => {
              const on = g === here;
              const first = g.entries[0]!;
              const single = g.entries.length === 1;
              return (
                <div key={g.id} className={sh.area} data-area={g.id} {...(shut === g.id ? { 'data-shut': '' } : {})} onMouseLeave={() => setShut((s) => (s === g.id ? null : s))}>
                  <Link
                    href={first.href}
                    className={sh.areaLink}
                    {...(single ? { title: `${first.label} (g then ${first.key})` } : {})}
                    {...(on ? (single ? { 'aria-current': 'page' as const } : { 'aria-current': 'true' as const }) : {})}
                    onMouseEnter={() => setShut((s) => (s === g.id ? null : s))}
                    onClick={() => setShut(g.id)}
                  >
                    {on ? <m.span layoutId="ix-console-area" className={sh.areaPill} transition={SPRING} aria-hidden="true" /> : null}
                    <Glyph name={g.icon} size={20} className={sh.areaGlyph} />
                    <span className={sh.areaLabel}>{g.label}</span>
                    {count(waitingIn(g.entries), blockedIn(g.entries), sh.areaCount)}
                  </Link>
                  {single ? null : (
                    <div className={sh.flyout} role="group" aria-label={`${g.label} pages`}>
                      {g.entries.map((e) => {
                        const current = within(pathname, e.href);
                        return (
                          <Link
                            key={e.href}
                            href={e.href}
                            className={sh.flyItem}
                            title={`${e.label} (g then ${e.key})`}
                            {...(current ? { 'aria-current': 'page' as const } : {})}
                            onClick={(ev) => {
                              setShut(g.id);
                              ev.currentTarget.blur();
                            }}
                          >
                            <span className={sh.flyTile}>
                              <Glyph name={e.icon} size={22} />
                            </span>
                            <span className={sh.flyText}>
                              <span className={sh.flyName}>
                                {e.label}
                                {count(e.count ?? 0, e.tone === 'alert', sh.flyCount)}
                              </span>
                              <span className={sh.flyBlurb}>{e.blurb}</span>
                            </span>
                            <span className={sh.flyKeys} aria-hidden="true">
                              <kbd>G</kbd>
                              <kbd>{e.key.toUpperCase()}</kbd>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className={sh.tools}>
            <span className={sh.pulse} data-state={held ? 'held' : 'live'} title={held ? 'Outgoing payments are held' : 'The page refreshes itself; times are IST'}>
              <span className={sh.pulseDot} aria-hidden="true" />
              <span className={sh.pulseText}>{held ? 'Payouts held' : 'Live'}</span>
              <time className={sh.pulseTime} suppressHydrationWarning>
                {now ? IST_TIME.format(now) : ''} IST
              </time>
            </span>
            <button type="button" className={sh.search} onClick={() => openPalette()} aria-label="Search and jump (Command K)">
              <Icon name="search" size={16} />
              <span className={sh.searchText}>Search</span>
              <span className={sh.searchKeys} aria-hidden="true">
                <CommandGlyph size={10} />K
              </span>
            </button>
            <div className={sh.account} ref={accountRef}>
              <button type="button" className={sh.avatar} onClick={() => setAccount((v) => !v)} aria-label={`Account: ${operator.name}`} aria-expanded={account} aria-haspopup="menu">
                {operator.name.slice(0, 1).toUpperCase()}
              </button>
              {account ? (
                <div className={sh.accountMenu} role="menu" aria-label="Account">
                  <div className={sh.accountWho}>
                    <span className={sh.operatorName}>{operator.name}</span>
                    <span className={sh.operatorRoles}>
                      {operator.roles}
                      {operator.economics ? '' : ' · economics hidden'}
                    </span>
                  </div>
                  <button type="button" role="menuitem" className={sh.accountItem} onClick={() => (setAccount(false), setPasskeys(true))}>
                    <Icon name="faceId" size={16} />
                    <span>Face ID &amp; passkeys</span>
                  </button>
                  <button type="button" role="menuitem" className={sh.accountItem} onClick={() => (setAccount(false), openShortcuts())}>
                    <Icon name="keyboard" size={16} />
                    <span>Keyboard shortcuts</span>
                    <kbd>?</kbd>
                  </button>
                  <button type="button" role="menuitem" className={sh.accountItem} disabled={leaving} onClick={signOut}>
                    <Icon name="signOut" size={16} />
                    <span>Sign out</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {here && here.entries.length > 1 ? (
          <nav className={sh.pages} aria-label={`${here.label} pages`}>
            <div className={sh.pagesRow}>
              {here.entries.map((e) => {
                const current = within(pathname, e.href);
                return (
                  <Link key={e.href} href={e.href} className={sh.page} {...(current ? { 'aria-current': 'page' as const } : {})}>
                    {current ? <m.span layoutId="ix-console-page" className={sh.pageLine} transition={SPRING} aria-hidden="true" /> : null}
                    <Glyph name={e.icon} size={18} className={sh.pageGlyph} />
                    <span>{e.label}</span>
                    {count(e.count ?? 0, e.tone === 'alert', sh.pageCount)}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}

        <nav className={sh.dock} aria-label="Areas">
          {groups.map((g) => {
            const on = g === here;
            return (
              <Link key={g.id} href={g.entries[0]!.href} className={sh.dockItem} {...(on ? { 'aria-current': 'true' as const } : {})}>
                <span className={sh.dockGlyph}>
                  <Glyph name={g.icon} size={22} />
                  {count(waitingIn(g.entries), blockedIn(g.entries), sh.dockCount)}
                </span>
                <span className={sh.dockLabel}>{g.label}</span>
              </Link>
            );
          })}
        </nav>
        {/* Outside the masthead: its backdrop blur would hold a fixed sheet inside it. */}
        {passkeys ? <PasskeySheet onClose={() => setPasskeys(false)} /> : null}
      </MotionConfig>
    </LazyMotion>
  );
}
