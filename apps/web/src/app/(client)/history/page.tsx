import { clientHistory, historyCounts, historyMonths } from '@inrp2p/portal';
import { businessNow } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { PASSBOOK_WORDS } from '../../../content/window/passbook.ts';
import { monthOf } from '../../../i18n/clock.ts';
import { currentLang } from '../../../i18n/server.ts';
import { clientPage } from '../../../server/client.ts';
import { clientMoves } from '../../../server/live-deal.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { PassbookScreen } from './PassbookScreen.tsx';

export const dynamic = 'force-dynamic';

/** What one page of the passbook prints; the rest is in its file. */
const PAGE_ROWS = 100;

/**
 * The passbook (Validation/Client "History"): the client's own deals, newest first, and what came of them month by
 * month. Nothing is aggregated across clients and nothing is recomputed — each line carries the figures its deal was
 * written with. Bhai reports on what is still running whatever the filter shows, so he is given those separately.
 */
export default async function PassbookPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter } = await searchParams;
  const ctx = await clientPage();
  const selected = filter === 'open' || filter === 'completed' ? filter : undefined;
  const [rows, open, counts, months, { moves }, now, lang] = await Promise.all([
    clientHistory(ctx.db, ctx.access.clientId, { limit: PAGE_ROWS, ...(selected ? { filter: selected } : {}) }),
    clientHistory(ctx.db, ctx.access.clientId, { limit: 200, filter: 'open' }),
    historyCounts(ctx.db, ctx.access.clientId),
    historyMonths(ctx.db, ctx.access.clientId),
    clientMoves(ctx.db, ctx.access.clientId),
    businessNow(ctx.db),
    currentLang(),
  ]);

  return (
    <>
      <PageHead title={PASSBOOK_WORDS[lang].title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <PassbookScreen rows={rows} open={open} yours={moves.map((m) => m.ref)} counts={counts} months={months} filter={selected ?? 'all'} month={monthOf(now)} words={PASSBOOK_WORDS[lang]} />
      </WindowLang>
    </>
  );
}
