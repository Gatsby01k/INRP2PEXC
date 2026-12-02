import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { getImageProps } from 'next/image';
import { deskBadges } from '@inrp2p/desk';
import mark from '../../../../../brand/inrp2p-mark.png';
import { DESK_METADATA, DESK_VIEWPORT } from '../../server/app-frame.ts';
import { can, operatorPage } from '../../server/operator.ts';
import { ClockProvider } from './_desk/clock.tsx';
import { CommandPalette } from './_desk/CommandPalette.tsx';
import { holdOf, nowOf, queueOf } from './_desk/reads.ts';
import { GlobalKeys, Toaster } from './_desk/Keyboard.tsx';
import { Masthead } from './_desk/Masthead.tsx';
import { AREAS, type NavGroup, SECTIONS, type SectionId } from './_desk/sections.ts';
import styles from './shell.module.css';

export const dynamic = 'force-dynamic';

/** ADR 0044: the desk installs as an app of its own ("Desk"), on a phone and on a computer. */
export const metadata: Metadata = DESK_METADATA;
export const viewport: Viewport = DESK_VIEWPORT;

const ROLE_WORD: Record<string, string> = {
  OWNER: 'Owner',
  DEALER: 'Dealer',
  SETTLEMENT_OPERATOR: 'Settlement',
  FINANCE: 'Finance',
  SUPPORT: 'Support',
  READ_ONLY: 'Read only',
};

/**
 * The operator shell. Everything inside it has already been through `operatorPage()`, so a page never has to ask
 * whether someone is signed in — only what they are allowed to see. The navigation is the console's map
 * (`_desk/sections.ts`) cut to the same permissions the pages check, so a page an operator cannot open is not offered
 * (Earnings without `pnl:view`, Traders without `traders:view`, System health without `economics:view`).
 */
export default async function OperatorLayout({ children }: { children: ReactNode }) {
  const ctx = await operatorPage();
  const [groups, badges, now, hold] = await Promise.all([queueOf(ctx), deskBadges(ctx.db), nowOf(ctx), holdOf(ctx)]);
  const me = ctx.operator;
  const actionable = groups.filter((g) => g.key === 'needs_action' || g.key === 'exception').reduce((n, g) => n + g.rows.length, 0);
  const onHold = groups.find((g) => g.key === 'exception')?.rows.length ?? 0;
  const approver = can(ctx, 'adjustment:approve') || can(ctx, 'refund:approve');
  const caseCount = badges.openCases + (approver ? badges.approvals : 0);

  // What is waiting in each page, and how loudly it says so.
  const waiting: Partial<Record<SectionId, { count: number; tone: 'alert' | 'action' }>> = {
    today: { count: actionable, tone: onHold > 0 ? 'alert' : 'action' },
    exceptions: { count: caseCount, tone: badges.blockingCases > 0 ? 'alert' : 'action' },
    // ADR 0034: the questions the robot passed to a person.
    bhai: { count: badges.robotCases, tone: 'action' },
    network: { count: badges.sendsWaiting, tone: badges.sendsBlocked > 0 ? 'alert' : 'action' },
    desks: { count: badges.desksToReview, tone: 'action' },
  };
  // A page that is not found without a permission is not offered either: a settlement operator who can see a link to
  // the exchange's margin has already been told it has one, and a trader's rate is a route rate.
  const allowed: Partial<Record<SectionId, boolean>> = {
    network: can(ctx, 'network:view'),
    traders: can(ctx, 'traders:view'),
    desks: can(ctx, 'desks:view'),
    pnl: can(ctx, 'pnl:view'),
    revenue: can(ctx, 'pnl:view'),
    system: can(ctx, 'economics:view'),
  };
  const nav: NavGroup[] = AREAS.map((a) => ({
    ...a,
    entries: SECTIONS.filter((s) => s.area === a.id && allowed[s.id] !== false).map((s) => {
      const w = waiting[s.id];
      return w && w.count > 0 ? { ...s, ...w } : s;
    }),
  })).filter((g) => g.entries.length > 0);

  const roles = ctx.actor.roles.map((r) => ROLE_WORD[r] ?? r).join(' · ') || 'No role';
  const { props: markProps } = getImageProps({ src: mark, alt: '', width: 36, height: 36 });
  return (
    <ClockProvider serverNow={now}>
      <div className={styles.shell}>
        {/* The client workspace's own room: light from above, a fine grid of points fading into the paper, one warm
            glow of the mark's orange, and a grain. */}
        <div className={styles.backdrop} aria-hidden="true">
          <span className={styles.glow} />
        </div>
        <Masthead groups={nav} operator={{ name: me.name || me.email || 'Operator', roles, economics: ctx.access.economics }} mark={markProps.src} held={hold.held} />
        <main className={styles.workspace}>
          {hold.held ? (
            // Every page, not only System: whoever is about to pay someone must see this first (RUNBOOKS `restore-fence`).
            <p className={styles.holdBanner} role="alert" data-testid="payouts-held">
              <strong>Outgoing payments are held{hold.ref ? ` (${hold.ref})` : ''}.</strong> The database was recovered, failed over or moved: check every payment since against the
              bank and the chain before anything is sent again. Recording a payment already made is still open.{' '}
              {can(ctx, 'economics:view') ? <Link href="/system">Reconcile and release on System health</Link> : null}
            </p>
          ) : null}
          {children}
        </main>
        <CommandPalette groups={nav} />
        <GlobalKeys groups={nav} />
        <Toaster />
      </div>
    </ClockProvider>
  );
}
