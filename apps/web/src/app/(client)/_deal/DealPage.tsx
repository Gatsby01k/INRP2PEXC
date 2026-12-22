import type { ReactNode } from 'react';
import { dayOf } from '@inrp2p/robot/super-over';
import { DEAL_WORDS } from '../../../content/window/deal.ts';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { currentLang } from '../../../i18n/server.ts';
import type { Recent } from '../../../server/live-deal.ts';
import { publicOrigin } from '../../../server/site.ts';
import type { AssistantState } from '../_assistant/model.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { DealScreen } from './DealScreen.tsx';
import type { DealFacts } from './facts.ts';
import { tell } from './print.ts';

const NONE: Recent = { rows: [], yours: [] };

/**
 * A deal's page under the window, whichever of its sides opened it: the words in the language they read, and the slip. A
 * desk's page is named after its client (`title`), and `left` takes the passbook's place.
 */
export async function DealPage({ facts, status, canAct, recent = NONE, left, title, opened = false }: {
  facts: DealFacts;
  status: AssistantState;
  canAct: boolean;
  recent?: Recent;
  left?: ReactNode;
  title?: string;
  opened?: boolean;
}) {
  const [lang, site] = await Promise.all([currentLang(), publicOrigin()]);
  const words = DEAL_WORDS[lang];
  return (
    <>
      <PageHead title={title ?? tell(facts, words.page[facts.side])} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(Date.parse(facts.deal.now))) !== null}>
        <DealScreen facts={facts} words={words} status={status} canAct={canAct} recent={recent} left={left} site={site} opened={opened} />
      </WindowLang>
    </>
  );
}
