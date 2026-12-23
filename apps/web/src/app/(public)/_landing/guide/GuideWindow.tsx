import type { Direction } from '@inrp2p/kernel';
import { Dots } from '../../../../components/window/Dots.tsx';
import heroWideMatch from '../../../../components/window/img/hero-wide-match.webp';
import heroWide from '../../../../components/window/img/hero-wide.webp';
import kit from '../../../../components/window/img/window-kit.webp';
import smile from '../../../../components/window/img/window-smile.webp';
import wideKit from '../../../../components/window/img/window-wide-kit.webp';
import wideSmile from '../../../../components/window/img/window-wide-smile.webp';
import type { OpenedMarket } from '../market.ts';
import { RateLights } from './MarketNow.tsx';
import g from './guide.module.css';

const COLS = 106;
const ROWS = 11;

/**
 * Bhai at his window over a guide, and what the page is about in lights on his sign ("SELL", "NO SCAMS") — on a rate
 * page (`direction`), the rate itself while there is one (`opened`). In the hand it is the workspace's cut of the
 * picture, on a computer the home page's: files a visitor who goes on to either will not fetch twice. On a guide about
 * the game (`inKit`) he is dressed for the match. All of it is said again in words on the paper.
 */
export function GuideWindow({ say, direction, opened, inKit = false }: { say: string; direction?: Direction | undefined; opened?: OpenedMarket | undefined; inKit?: boolean | undefined }) {
  const [phone, tablet, computer] = inKit ? [kit, wideKit, heroWideMatch] : [smile, wideSmile, heroWide];
  return (
    <div className={g.scene} aria-hidden="true" data-own-rate={direction ? '' : undefined}>
      <span className={g.sill} />
      <picture>
        <source media="(min-width: 1024px)" srcSet={computer.src} width={1000} height={600} />
        <source media="(min-width: 640px)" srcSet={tablet.src} width={900} height={380} />
        <img className={g.picture} src={phone.src} width={390} height={200} alt="" fetchPriority="high" />
      </picture>
      <span className={g.sign}>
        {direction && opened ? <RateLights direction={direction} opened={opened} cols={COLS} rows={ROWS} /> : <Dots text={say} cols={COLS} rows={ROWS} />}
      </span>
    </div>
  );
}
