'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Elsewhere, Ticks } from '../../../components/door/Side.tsx';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { dotsWide } from '../../../components/window/Dots.tsx';
import { Serial, Slip } from '../../../components/window/Slip.tsx';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { MessageWords } from '../../../content/window/messages.ts';
import { clock, dayMonth, daysBetween, hourOf } from '../../../i18n/clock.ts';
import { type Lang, say } from '../../../i18n/lang.ts';
import { markNotificationsReadAction } from '../../../server/actions/client.ts';
import { BhaiSlip } from '../_window/BhaiSlip.tsx';
import { Board } from '../_window/Board.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import type { PrintedMessage } from './printed.ts';
import r from './roll.module.css';

/** The visor holds four or five letters: past that the number is said alone. */
const GLASS = 26;

/**
 * What Bhai has written to this person, as one printed roll: a day, and under it each message on its line with the sum it
 * was about. One not opened yet carries the clerk's ink in the margin; a tap on any line opens what it is about.
 */
export function MessageRoll({ messages, full, now, offerTelegram, words: x }: { messages: readonly PrintedMessage[]; full: boolean; now: string; offerTelegram: boolean; words: MessageWords }) {
  const { lang, inKit } = useWindow();
  const fresh = messages.filter((m) => !m.read);
  const count = fresh.length;
  const says = messages.length === 0 ? x.says.none : count === 0 ? x.says.read : count === 1 ? x.says.one : x.says.many;
  const told = `${count} NEW`;
  const router = useRouter();
  const [marking, setMarking] = useState<'no' | 'busy' | 'failed'>('no');

  async function markAll() {
    setMarking('busy');
    try {
      await markNotificationsReadAction(fresh.map((m) => m.id));
      router.refresh();
      setMarking('no');
    } catch {
      setMarking('failed');
    }
  }

  return (
    <Board
      picture={<Window face={messages.length === 0 ? 'smile' : 'down'} words={count === 0 ? null : dotsWide(told) <= GLASS ? told : String(count)} inKit={inKit} />}
      left={offerTelegram ? <Elsewhere title={x.telegram.title} body={x.telegram.body} href="/account#telegram" label={x.telegram.key} /> : <Ticks title={x.about.title} lines={x.about.lines} />}
      right={<BhaiSlip says={{ led: say(says.led, { count }), line: says.line }} />}
    >
      <Slip aria-label={x.title}>
        <div className={w.head}>
          <p className={w.title} aria-hidden="true">
            {x.title}
          </p>
          {count > 0 ? (
            <button type="button" className={`${w.text} ${r.mark}`} disabled={marking === 'busy'} aria-busy={marking === 'busy' || undefined} onClick={markAll}>
              {marking === 'busy' ? x.marking : x.mark}
            </button>
          ) : null}
        </div>
        {marking === 'failed' ? <Trouble>{x.unmarked}</Trouble> : null}
        {messages.length === 0 ? (
          <div className={r.empty}>
            <p>
              <b>{x.empty.title}</b>
              {x.empty.body}
            </p>
            <Link className={w.key} href="/exchange">
              {x.empty.key}
            </Link>
          </div>
        ) : (
          <>
            {byDay(messages, now, lang, x).map(([day, items]) => (
              <section key={day} className={r.day} aria-label={day}>
                <h2>{day}</h2>
                <ul>
                  {items.map((m) => (
                    <Row key={m.id} message={m} words={x} />
                  ))}
                </ul>
              </section>
            ))}
            <p className={r.foot}>{full ? say(x.footFull, { count: messages.length }) : x.foot}</p>
          </>
        )}
      </Slip>
    </Board>
  );
}

function Row({ message: m, words: x }: { message: PrintedMessage; words: MessageWords }) {
  const { lang } = useWindow();
  const title = (
    <>
      {m.title}
      {m.read ? null : <span className="ix-visually-hidden"> {x.fresh}</span>}
    </>
  );
  return (
    <li className={r.row} data-new={m.read ? undefined : ''} title={m.whole}>
      {m.read ? null : <Ink />}
      <time dateTime={m.at}>
        {lang === 'hi' ? <small>{hourOf(m.at, 'hi').split(' ')[0]}</small> : null}
        {clock(m.at, lang)}
      </time>
      {m.href ? (
        <Link className={r.what} href={m.href} {...english(m.title, lang)}>
          {title}
        </Link>
      ) : (
        <span className={r.what} {...english(m.title, lang)}>
          {title}
        </span>
      )}
      {m.figure ? <b className={w.num}>{m.figure}</b> : null}
      {m.ref || m.note ? (
        <p className={r.under}>
          {m.ref ? <Serial of={m.ref} /> : null}
          {m.note ? <span {...english(m.note, lang)}>{m.note}</span> : null}
        </p>
      ) : null}
    </li>
  );
}

/** A stroke of the clerk's pen in the margin: this one has not been opened. */
function Ink() {
  return (
    <svg className={r.ink} viewBox="0 0 10 60" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      <path d="M6.6 1.6C4.4 12 7.2 21 5.4 31S3.2 50 5.6 58.4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Words still in English on a page in Hindi say so, or they are read out with Hindi sounds. */
const english = (text: string, lang: Lang): { lang?: 'en' } => (lang === 'hi' && !/[\u0900-\u097F]/.test(text) ? { lang: 'en' } : {});

/** The messages under the day in India each was written on, as a person says that day. */
function byDay(messages: readonly PrintedMessage[], now: string, lang: Lang, x: MessageWords): readonly (readonly [string, readonly PrintedMessage[]])[] {
  const out = new Map<string, PrintedMessage[]>();
  for (const m of messages) {
    const ago = daysBetween(m.at, now);
    const day = ago <= 0 ? x.today : ago === 1 ? x.yesterday : dayMonth(m.at, lang);
    const at = out.get(day);
    if (at) at.push(m);
    else out.set(day, [m]);
  }
  return [...out];
}
