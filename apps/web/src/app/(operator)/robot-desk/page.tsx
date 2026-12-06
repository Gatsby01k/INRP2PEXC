import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DEMAND_MATCH, PLAYBOOKS, PRIZE_DAYS, bhaiDesk, playDesk, prizeDesk, robotIntel } from '@inrp2p/robot';
import { dayOf } from '@inrp2p/robot/super-over';
import { can, operatorPage } from '../../../server/operator.ts';
import { robotMind } from '../../../server/robot.ts';
import { RobotFace } from '../../(client)/_robot/RobotFace.tsx';
import { Glyph } from '../_desk/glyphs.tsx';
import { Icon } from '../_desk/icons.tsx';
import { telegramWebhookState } from '../../../server/telegram-webhook.ts';
import { Empty, KpiBand, Page, PageBody, PageHeader, Section } from '../_desk/ui.tsx';
import { RobotActivity, RobotCases, RobotControls, RobotFunnel, RobotPlaybooks, TelegramReach } from './RobotDesk.tsx';
import { BringABhaiDesk } from './BringABhaiDesk.tsx';
import { SuperCricketDesk } from './SuperCricketDesk.tsx';
import r from './robot-desk.module.css';

export const dynamic = 'force-dynamic';

/**
 * The robot (ADR 0034) as INRP2P's desk sees it: what to do now, the questions it passed to a person, who is stuck
 * where and for how long, demand nobody served and the liquidity online, what it sent and what came of it — and what
 * it may do on its own. Everything here is read from the rows; nothing on this page acts by itself.
 */
export default async function RobotDeskPage() {
  const ctx = await operatorPage();
  if (!can(ctx, 'robot:view')) notFound();
  // SuperCricket's prize days of the fortnight either side of today (ADR 0050).
  const today = Date.parse(dayOf(Date.now()));
  const prizeDays = PRIZE_DAYS.map((p) => p.day).filter((day) => Math.abs(Date.parse(day) - today) <= 14 * 86_400_000);
  const [intel, bhai, play, prizes, telegram] = await Promise.all([
    robotIntel(ctx.db, { aiConfigured: robotMind() !== null, canSeeTraders: can(ctx, 'traders:view') }),
    bhaiDesk(ctx.db),
    playDesk(ctx.db),
    prizeDesk(ctx.db, prizeDays),
    telegramWebhookState(),
  ]);
  const { demand, liquidity } = intel;
  const playbooks = [...PLAYBOOKS.map((p) => ({ key: p.key, label: p.label })), { key: DEMAND_MATCH.key, label: DEMAND_MATCH.label }];
  const reasons = Object.entries(demand.unpriced7d.byReason).map(([k, n]) => `${n} ${k.toLowerCase().replace(/_/g, ' ')}`).join(' · ');

  const outreach = intel.policy.outreach;
  const todo = intel.recommendations.length + intel.openCases.length;
  const stuck = intel.funnel.reduce((n, f) => n + f.people, 0);

  return (
    <Page>
      <PageHeader section="bhai" />
      <PageBody>
        {/* Bhai himself, and what he would say about his own day: the page's one orange field. */}
        <section className={r.stage} aria-label="Bhai right now">
          <div className={r.stageWords}>
            <span className={r.stageEyebrow}>Bhai right now</span>
            <h2 className={r.stageTitle}>
              {intel.openCases.length > 0
                ? `${intel.openCases.length} question${intel.openCases.length === 1 ? '' : 's'} I could not answer`
                : intel.recommendations.length > 0
                  ? `${intel.recommendations.length} thing${intel.recommendations.length === 1 ? '' : 's'} I would fix first`
                  : 'Nothing I need you for'}
            </h2>
            <p className={r.stageLine}>
              {stuck > 0 ? `${stuck} ${stuck === 1 ? 'person is' : 'people are'} stuck on the way in.` : 'Nobody is stuck on the way in.'}{' '}
              {outreach === 'ON' ? 'I write to them myself.' : outreach === 'DRY_RUN' ? 'I am on a dry run: I note what I would send, and send nothing.' : 'I write to nobody — outreach is off.'}
            </p>
            <div className={r.stageChips}>
              <span className={r.glass} data-lamp={outreach === 'ON' ? 'on' : outreach === 'DRY_RUN' ? 'dry' : 'off'}>
                <i aria-hidden="true" />
                Outreach · {outreach === 'ON' ? 'on' : outreach === 'DRY_RUN' ? 'dry run' : 'off'}
              </span>
              <span className={r.glass} data-lamp={intel.policy.answers === 'AI' && intel.aiConfigured ? 'on' : 'off'}>
                <i aria-hidden="true" />
                Answers · {intel.policy.answers === 'AI' ? 'rules, then a model' : 'rules, then a person'}
              </span>
              <span className={r.glass} data-lamp={bhai.policy.programme === 'ON' ? 'on' : 'off'}>
                <i aria-hidden="true" />
                Bring a bhai · {bhai.policy.programme === 'ON' ? 'on' : 'off'}
              </span>
              <span className={r.glass} data-lamp={play.policy.board === 'ON' ? 'on' : 'off'}>
                <i aria-hidden="true" />
                SuperCricket table · {play.policy.board === 'ON' ? 'on' : 'off'}
              </span>
            </div>
          </div>
          <RobotFace face={intel.openCases.length > 0 ? 'alert' : todo > 0 ? 'look' : 'happy'} size={148} className={r.stageFace} />
        </section>

        {/* Said only when Telegram cannot reach the bot (ADR 0041) or it is not set up as this release expects (ADR 0042): one press sets it. */}
        <TelegramReach state={telegram} canSet={can(ctx, 'robot:configure')} />

        {intel.recommendations.length > 0 ? (
          <Section icon="bolt" title="What to do" count={intel.recommendations.length} hint="What he would fix first, from the facts below. Each says where it is done.">
            <ul className={r.todo}>
              {intel.recommendations.map((x) => (
                <li key={x.key} className={r.todoItem} data-severity={x.severity}>
                  <span className={r.todoTile} aria-hidden="true">
                    <Glyph name={x.severity === 'ACT' ? 'bolt' : 'clock'} size={20} />
                  </span>
                  <span className={r.todoWords}>
                    <strong>{x.title}</strong>
                    <span>{x.detail}</span>
                  </span>
                  {x.href ? (
                    <Link href={x.href} className={r.todoGo}>
                      Open
                      <Icon name="arrowRight" size={14} />
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        <KpiBand
          label="Demand and liquidity"
          items={[
            { key: 'ws', icon: 'clock', label: 'Waiting to sell', value: String(demand.waiting.SELL_USDT.requests), sub: `≈ ${demand.waiting.SELL_USDT.usdt} USDT · ${liquidity.SELL_USDT.sidesOnline} buying side${liquidity.SELL_USDT.sidesOnline === 1 ? '' : 's'} online`, ...(demand.waiting.SELL_USDT.requests > 0 && liquidity.SELL_USDT.sidesOnline === 0 ? { tone: 'warning' as const } : {}) },
            { key: 'wb', icon: 'clock', label: 'Waiting to buy', value: String(demand.waiting.BUY_USDT.requests), sub: `≈ ${demand.waiting.BUY_USDT.usdt} USDT · ${liquidity.BUY_USDT.sidesOnline} selling side${liquidity.BUY_USDT.sidesOnline === 1 ? '' : 's'} online`, ...(demand.waiting.BUY_USDT.requests > 0 && liquidity.BUY_USDT.sidesOnline === 0 ? { tone: 'warning' as const } : {}) },
            { key: 'un', icon: 'problems', label: 'No price, 7 days', value: String(demand.unpriced7d.requests), sub: reasons || 'every request got one', ...(demand.unpriced7d.requests > 0 ? { tone: 'warning' as const } : {}) },
            { key: 'ask', icon: 'deals', label: 'Asked, 7 days', value: String(demand.asked7d.SELL_USDT.requests + demand.asked7d.BUY_USDT.requests), sub: `sell ≈ ${demand.asked7d.SELL_USDT.usdt} · buy ≈ ${demand.asked7d.BUY_USDT.usdt} USDT` },
            { key: 'q', icon: 'bhai', label: 'Questions, 7 days', value: String(intel.answers7d.rule + intel.answers7d.ai + intel.answers7d.toPerson), sub: `${intel.answers7d.rule} by rule · ${intel.answers7d.ai} by model · ${intel.answers7d.toPerson} to a person` },
          ]}
        />

        <Section icon="inbox" title="Questions for a person" count={intel.openCases.length} hint="Someone asked Bhai something he could not answer, or asked for a person. Your answer reaches them where they asked.">
          {intel.openCases.length === 0 ? <Empty icon="check" title="No open questions" body="Answered questions reach the person where they asked." /> : <RobotCases cases={intel.openCases} canAnswer={can(ctx, 'robot:answer')} />}
        </Section>

        <RobotControls policy={intel.policy} canSet={can(ctx, 'robot:configure')} aiConfigured={intel.aiConfigured} playbooks={playbooks} />

        <BringABhaiDesk desk={bhai} canConfigure={can(ctx, 'robot:configure')} canPay={can(ctx, 'referral:pay')} />

        <SuperCricketDesk desk={play} prizes={prizes} canConfigure={can(ctx, 'robot:configure')} canStrike={can(ctx, 'robot:answer')} canPay={can(ctx, 'referral:pay')} />

        <Section icon="people" title="Who is stuck where" hint="People on their way in, right now. A row in orange has waited a day or more." flush>
          <RobotFunnel steps={intel.funnel} />
        </Section>
        <Section icon="send" title="What he sent" hint="Thirty days: each playbook’s messages, and how many people then did the thing." flush>
          <RobotPlaybooks rows={intel.playbooks} />
        </Section>
        <Section icon="document" title="Activity" hint="The latest of what he decided — sent, or in a dry run, would have." flush>
          <RobotActivity rows={intel.recent} />
        </Section>
      </PageBody>
    </Page>
  );
}
