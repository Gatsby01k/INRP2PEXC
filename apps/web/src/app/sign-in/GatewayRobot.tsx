'use client';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import small from '../(public)/_landing/robot/poster/robot-720.webp';
import medium from '../(public)/_landing/robot/poster/robot-1080.webp';
import large from '../(public)/_landing/robot/poster/robot-1600.webp';
import { liveRobotAllowed, whenSettled } from '../(public)/_landing/robot/live.ts';
import stage from '../(public)/_landing/robot/robot.module.css';

const RobotCanvas = lazy(() => import('../(public)/_landing/robot/RobotCanvas.tsx'));

/** The width the gateway stands the robot beside the access surface from. */
const WIDE = '(min-width: 1200px)';
const POSTER_SRCSET = `${small.src} 720w, ${medium.src} 1080w, ${large.src} 1600w`;
/** The width the figure is drawn at there, so a desktop fetches the poster it needs and no larger. */
const POSTER_SIZES = 'min(max(487px, calc(76vh - 55px)), 654px, 46vw)';
/** One transparent pixel: what a narrow screen is given instead of the poster, so it fetches nothing. */
const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Bhai, standing by the workspace's access surface: the still image, and over it the live scene where the device can
 * afford one. He holds position, settles now and then, and glances at the surface's action while the visitor is on it.
 *
 * Only on a desktop. A phone signing in needs the form, not a figure above it: there the still image is swapped for
 * a single transparent pixel before anything is fetched, and three.js is never loaded.
 */
export function GatewayRobot() {
  const box = useRef<HTMLDivElement>(null);
  const [scope, setScope] = useState<HTMLElement | null>(null);
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setScope(box.current?.closest<HTMLElement>('[data-robot-scope]') ?? null);
    const wide = window.matchMedia(WIDE);
    let cancel = () => {};
    const start = () => {
      if (!wide.matches || !liveRobotAllowed()) return;
      wide.removeEventListener('change', start);
      cancel = whenSettled(() => setLive(true));
    };
    wide.addEventListener('change', start);
    start();
    return () => {
      wide.removeEventListener('change', start);
      cancel();
    };
  }, []);

  return (
    <div ref={box} className={stage.stage} data-state={ready ? 'live' : 'still'}>
      <picture>
        <source media="(max-width: 1199px)" srcSet={NOTHING} />
        <img
          className={stage.poster}
          src={medium.src}
          srcSet={POSTER_SRCSET}
          sizes={POSTER_SIZES}
          width={medium.width}
          height={medium.height}
          alt=""
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      {live ? (
        <Suspense fallback={null}>
          {/* Always drawing while it is here: the gateway is one screen, so the robot is never scrolled away. */}
          <RobotCanvas
            className={stage.canvas}
            scope={scope}
            active
            onReady={() => setReady(true)}
            onLost={() => {
              setReady(false);
              setLive(false);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
