import Link from 'next/link';
import { TRADER_TERMS, feeText } from '../../../../content/site.ts';
import { Scout } from '../../../../components/FieldDepth.tsx';
import { TronMark, UsdtOnTron } from '../../../../components/PayMarks.tsx';
import { RobotFigure } from '../../_assistant/RobotFigure.tsx';
import { RobotSays } from '../../_robot/RobotSays.tsx';
import type { Speech } from '../../_robot/speech.ts';
import { ArrowIcon, BankIcon, BoltIcon, InfoIcon, RateIcon, ShieldIcon, UserIcon } from '../../_workspace/icons.tsx';
import { StateRing } from '../../_workspace/StateRing.tsx';
import type { LevelView } from '@inrp2p/traders';
import { usdt } from './format.ts';
import { levelAsk, startTermsOf } from './levels.ts';
import shell from '../../shell.module.css';
import stage from '../../exchange/stage.module.css';
import ds from '../../trades/[tradeRef]/deal-stage.module.css';
import styles from './pitch.module.css';

const HELLO: Speech = { key: 'traders:pitch', tone: 'happy', lines: ['Four steps to your first order.', 'Applying takes two minutes.'] };
/** ADR 0040: where the programme asks for no reserve to start. */
const HELLO_OPEN: Speech = { key: 'traders:pitch:open', tone: 'happy', lines: ['No deposit to start.', 'Applying takes two minutes.'] };

/**
 * First visit: what trading on INRP2P pays, said as the landing says it — the margin as the monument on the mark's
 * orange, INRP2P's fee beside it, Bhai and the one way in — then the four steps to a first order as a path, with the
 * Security Reserve named with its amount before anyone starts, and what to have at hand. The margin band and the fee
 * are the programme's own (`TRADER_TERMS`), never typed here.
 *
 * ADR 0040: where the programme asks for no reserve to start, the path says so in its place — apply, prices, online,
 * and the fourth stop is how the limit grows: the size of a first deal, what completed deals make it, and the reserve as
 * the way to more at once, never as the way in.
 */
export function Onboarding({ canApply, reserve, levels }: { canApply: boolean; reserve: string | null; levels: readonly LevelView[] | null }) {
  const amount = reserve && /[1-9]/.test(reserve) ? usdt(reserve) : null;
  const start = startTermsOf(levels, reserve);
  const open = start.noReserve && start.startDeal !== null;
  const { low, high } = TRADER_TERMS.margin;
  return (
    <>
      <section className={`${shell.brandField} ${stage.stage} ${ds.stage} ${styles.pitch}`} aria-labelledby="onboard-title" data-robot-target="panel">
        <div className={`${stage.halo} ${ds.halo}`} aria-hidden="true">
          <i />
          <svg className={stage.haloArcs} viewBox="0 0 400 400" focusable="false">
            <path d="M 27.6 230.4 A 175 175 0 0 1 117.8 45.5" />
            <path d="M 282.2 45.5 A 175 175 0 0 1 372.4 230.4" />
            <path d="M 297.9 345 A 175 175 0 0 1 102.1 345" />
          </svg>
          <svg className={stage.haloOrbit} viewBox="0 0 400 400" focusable="false">
            <circle cx="200" cy="200" r="194" />
            <circle className={stage.haloNode} cx="32" cy="297" r="6" />
            <circle className={stage.haloNode} cx="368" cy="297" r="6" />
          </svg>
          <Scout className={stage.scout} />
        </div>
        <RobotFigure mood="ready" className={`${stage.robot} ${ds.robot}`} />

        <header className={ds.head}>
          <span className={`${stage.chip} ${ds.chip}`}>
            <StateRing state="live" className={ds.chipRing} />
            Trade on INRP2P
          </span>
        </header>

        <div className={styles.say}>
          <h2 id="onboard-title" className={styles.monument}>
            <span className={styles.lead}>Earn</span>{' '}
            <span className={styles.figure}>
              {low}
              <i>–</i>
              {high}
              <sup>%</sup>
            </span>{' '}
            <span className={styles.tail}>on every USDT you sell.</span>
          </h2>
          <p className={styles.terms}>
            INRP2P takes <b>{feeText()}</b> of a deal. The rest is yours.
          </p>
          <p className={styles.line}>Orders come to you while you are online. The escrow holds every deal.</p>
        </div>

        <div className={styles.go}>
          {canApply ? (
            <Link className={stage.accept} href="/traders/apply" data-robot-target="cta">
              Apply now
              <ArrowIcon className={shell.actionIcon} />
            </Link>
          ) : (
            <p className={styles.blocked}>
              <InfoIcon className={shell.infoIcon} />
              <span>An administrator of your account can apply for you.</span>
            </p>
          )}
          <RobotSays speech={open ? HELLO_OPEN : HELLO} className={styles.hello} />
        </div>
      </section>

      <section className={`${shell.card} ${styles.path}`} aria-label={open ? 'Three steps to your first order, and how your limit grows' : 'Four steps to your first order'}>
        <ol className={styles.steps}>
          <li data-now="">
            <span className={styles.node}>1</span>
            <span className={styles.glyph}>
              <UserIcon />
            </span>
            <strong>Apply</strong>
            <span>
              Two minutes: who you are, your bank account and your TRC20 wallet.{open ? ' No deposit: you are approved as soon as they check out.' : ''}
            </span>
          </li>
          {open ? null : (
            <li>
              <span className={styles.node}>2</span>
              <span className={styles.glyph}>
                <ShieldIcon />
              </span>
              <strong>Send your reserve</strong>
              <span>{amount ? `${amount} from that wallet.` : 'USDT from that wallet.'} It proves the wallet is yours, and it stays yours.</span>
            </li>
          )}
          <li>
            <span className={styles.node}>{open ? 2 : 3}</span>
            <span className={styles.glyph}>
              <RateIcon />
            </span>
            <strong>Set your prices</strong>
            <span>Follow the market by your own margin, and say how much you take on.</span>
          </li>
          <li>
            <span className={styles.node}>{open ? 3 : 4}</span>
            <span className={styles.glyph}>
              <BoltIcon />
            </span>
            <strong>Go online</strong>
            <span>Orders arrive at your prices. Each deal’s USDT waits in escrow until the rupees are confirmed.</span>
          </li>
          {open ? (
            <li>
              <span className={styles.node}>4</span>
              <span className={styles.glyph}>
                <ShieldIcon />
              </span>
              <strong>Grow your limit</strong>
              <span>
                Your first deals go up to {usdt(start.startDeal!)} each.
                {start.next ? ` After ${levelAsk(start.next.deals, start.next.days)}: ${usdt(start.next.deal)}.` : ''} A reserve raises it at once, whenever you
                want.
              </span>
            </li>
          ) : null}
        </ol>
        <div className={styles.ready}>
          <span className={styles.readyLabel}>Have ready</span>
          <span className={styles.readyItem}>
            <span className={styles.chain}>
              <BankIcon />
            </span>
            A bank account in your name
          </span>
          <span className={styles.readyItem}>
            <span className={styles.chain}>
              <TronMark size={13} />
              TRC20
            </span>
            A wallet you hold the key to
          </span>
          {amount ? (
            <span className={styles.readyItem}>
              <UsdtOnTron size={26} />
              {amount} for the reserve
            </span>
          ) : null}
          {open ? (
            <span className={styles.readyItem}>
              <span className={styles.chain}>
                <ShieldIcon />
              </span>
              No deposit to start
            </span>
          ) : null}
        </div>
      </section>
    </>
  );
}
