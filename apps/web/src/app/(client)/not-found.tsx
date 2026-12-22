import { dayOf } from '@inrp2p/robot/super-over';
import { currentLang } from '../../i18n/server.ts';
import { pageNow } from '../../server/page-now.ts';
import { matchOn } from './_play/match.ts';
import { Lost } from './_window/Lost.tsx';

/**
 * An address of the workspace nothing answers: a mistyped number, a desk that has left, a deal that is somebody else's
 * (said as "not here", never as "not yours"). An address nobody holds outside the workspace gets the page of every host
 * (`app/not-found.tsx`).
 */
export default async function NotFound() {
  return <Lost lang={await currentLang()} inKit={matchOn(dayOf(pageNow())) !== null} />;
}
