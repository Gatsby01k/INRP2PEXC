'use client';

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { RobotBrief, RobotFace as Face } from '@inrp2p/robot';
import type { Lang } from '../../../i18n/lang.ts';
import { type RobotCue, type RobotMood, robotCues } from '../../(public)/_landing/robot/cues.ts';
import { markRobotSeenAction } from '../../../server/actions/robot.ts';
import { Sheet } from '../_workspace/Sheet.tsx';
import { RobotFace } from './RobotFace.tsx';
import { ROBOT_OPEN_EVENT, ROBOT_WARM_EVENT, type RobotOpenDetail, focusOfPath, takeReopen } from './open.ts';
import styles from './robot.module.css';

/**
 * The conversation is fetched when it is first opened — or a moment before, as the pointer reaches his head — so the
 * masthead on every page carries only his small face, never his figure, his LEDs or the dialogue's code.
 */
const loadDialogue = () => import('../robot/TalkSheet.tsx');
const TalkSheet = lazy(() => loadDialogue().then((m) => ({ default: m.TalkSheet })));

/** The page's own state, as the small robot's face, while the robot itself has nothing more pressing to show. */
const MOOD_FACE: Partial<Record<RobotMood, Face>> = { focused: 'look', waiting: 'dots', verifying: 'dots', success: 'happy', alert: 'alert' };

/** His name and what he is, on the button and over the conversation it opens. */
const WHO: Record<Lang, { readonly name: string; readonly what: string; readonly resting: string; readonly ask: string }> = {
  en: { name: 'Bhai', what: 'Your INRP2P robot', resting: 'Bhai, your INRP2P robot', ask: 'Ask Bhai' },
  hi: { name: 'भाई', what: 'आपका INRP2P रोबोट', resting: 'भाई, आपका INRP2P रोबोट', ask: 'भाई से पूछें' },
  hg: { name: 'Bhai', what: 'Aapka INRP2P robot', resting: 'Bhai, aapka INRP2P robot', ask: 'Bhai se poochein' },
};

/** How long a reaction to something the person just did holds the face before it rests again. */
const REACTION_MS = 1800;
/** Moving between pages reads the brief again at most this often; coming back to the tab always does. */
const REREAD_MS = 60_000;

/**
 * The robot in the masthead, on every page of the workspace (ADR 0034 §2.7). It never pops up and never interrupts: it
 * makes a face — the one its brief calls for, or the page's own state while it rests — reacts to what the person does on
 * the page (a hop and `^ ^` when something went through, wide eyes when something needs fixing), and lights its antenna
 * when it has something new to say. Opened, it says it.
 *
 * It reads its brief after the page has drawn (`/api/client/robot`), again when the tab comes back and — at most once a
 * minute — on a move between pages, so no page waits for it and browsing costs nothing; before that it is simply calm.
 * Opened, it is the conversation (`TalkSheet`, ADR 0041), about the deal on the page when the page is a deal.
 */
export function RobotPresence({ lang = 'en' }: { lang?: Lang }) {
  const pathname = usePathname();
  const [brief, setBrief] = useState<RobotBrief | null>(null);
  const [open, setOpen] = useState(false);
  const [pageMood, setPageMood] = useState<RobotMood>(() => robotCues.mood());
  const [reaction, setReaction] = useState<Face | null>(null);
  // A stage's "Ask me" (`openRobot`): open the conversation with the question box ready, reading the brief first if
  // there is none yet.
  const [askFirst, setAskFirst] = useState(false);
  // What the person typed to him on the page itself: the conversation opens answering it.
  const [asked, setAsked] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const lastRead = useRef(0);

  const read = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    lastRead.current = Date.now();
    try {
      const res = await fetch('/api/client/robot', { cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) return;
      const body = (await res.json()) as { brief: RobotBrief | null };
      setBrief(body.brief);
    } catch {
      // A missed read leaves the robot as it was; the next page or the tab coming back reads again.
    }
  }, []);

  useEffect(() => {
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [read]);
  useEffect(() => {
    if (Date.now() - lastRead.current >= REREAD_MS) void read();
  }, [pathname, read]);

  // What the person does on the page reaches the robot as the landing's cues; it answers in its face, briefly.
  useEffect(() => {
    const react = (face: Face) => {
      setReaction(face);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setReaction(null), REACTION_MS);
    };
    const off = robotCues.subscribe((cue: RobotCue) => {
      if (cue.kind === 'mood') setPageMood(cue.mood);
      else if (cue.kind === 'submitted' || cue.kind === 'lock') react('happy');
      else if (cue.kind === 'problem') react('alert');
      else if (cue.kind === 'rate') react('star');
      else if (cue.kind === 'wait') setReaction(cue.on ? 'dots' : null);
    });
    return () => {
      off();
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  // A stage's "Ask" or a deal's "Help" (`openRobot`): the conversation opens with the box ready. It reads what he says
  // by itself, so it never waits for the masthead's own brief.
  useEffect(() => {
    const onAsk = (e: Event) => {
      setAskFirst(true);
      setAsked((e as CustomEvent<RobotOpenDetail | undefined>).detail?.text ?? null);
      show();
    };
    const onWarm = () => void loadDialogue();
    window.addEventListener(ROBOT_OPEN_EVENT, onAsk);
    window.addEventListener(ROBOT_WARM_EVENT, onWarm);
    return () => {
      window.removeEventListener(ROBOT_OPEN_EVENT, onAsk);
      window.removeEventListener(ROBOT_WARM_EVENT, onWarm);
    };
  });

  // A page he reloaded himself — INRP2P was released while his conversation was open — opens it again where it was.
  useEffect(() => {
    if (takeReopen()) setOpen(true);
  }, []);

  const resting = !brief || brief.kind === 'REST';
  const face: Face = reaction ?? (resting ? (MOOD_FACE[pageMood] ?? brief?.face ?? 'calm') : brief.face);
  const news = Boolean(brief?.isNew) && !open && brief!.kind !== 'REST';

  function show() {
    setOpen(true);
    if (brief?.isNew) {
      setBrief({ ...brief, isNew: false });
      void markRobotSeenAction({ key: brief.key }).catch(() => {});
    }
  }

  const who = WHO[lang];
  const label = brief && brief.kind !== 'REST' ? `${who.name}: ${brief.title}` : who.resting;
  return (
    <>
      <button
        type="button"
        className={styles.presence}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={show}
        onPointerEnter={() => void loadDialogue()}
        onFocus={() => void loadDialogue()}
        {...(reaction === 'happy' || reaction === 'alert' ? { 'data-react': '' } : {})}
      >
        <RobotFace face={face} news={news} size={36} />
        {/* What the head is for, in words — where the bar has the room. The name read aloud stays the button's own. */}
        <span className={styles.presenceLabel} aria-hidden="true">
          {who.ask}
        </span>
      </button>
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
          setAskFirst(false);
          setAsked(null);
          // What was said or done in the conversation may have changed what the masthead shows.
          void read();
        }}
        title={who.name}
        eyebrow={who.what}
      >
        <Suspense fallback={<div className={styles.opening} aria-busy="true" />}>
          <TalkSheet lang={lang} focus={focusOfPath(pathname)} asked={asked} onNavigate={() => setOpen(false)} focusAsk={askFirst} />
        </Suspense>
      </Sheet>
    </>
  );
}
