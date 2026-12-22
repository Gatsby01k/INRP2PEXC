import type { HistoryRow } from '@inrp2p/portal';
import { dayOf } from '@inrp2p/robot/super-over';
import anek from '../../../../../../packages/ui/fonts/AnekLatin-Variable.woff2';
import { DEAL_WORDS } from '../../../content/window/deal.ts';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { currentLang } from '../../../i18n/server.ts';
import { publicOrigin } from '../../../server/site.ts';
import type { AssistantState } from '../_assistant/model.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../_window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { DealScreen } from './DealScreen.tsx';
import type { DealFacts } from './facts.ts';
import { tell } from './print.ts';

/** A deal's page under the window, whichever of its two clients opened it: the words in the language they read, and the slip. */
export async function DealPage({ facts, status, canAct, recent, opened = false }: { facts: DealFacts; status: AssistantState; canAct: boolean; recent: readonly HistoryRow[]; opened?: boolean }) {
  const [lang, site] = await Promise.all([currentLang(), publicOrigin()]);
  const words = DEAL_WORDS[lang];
  return (
    <>
      <link rel="preload" href={anek} as="font" type="font/woff2" crossOrigin="anonymous" />
      <PageHead title={tell(facts, words.page[facts.side])} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(Date.parse(facts.deal.now))) !== null}>
        <DealScreen facts={facts} words={words} status={status} canAct={canAct} recent={recent} site={site} opened={opened} />
      </WindowLang>
    </>
  );
}
