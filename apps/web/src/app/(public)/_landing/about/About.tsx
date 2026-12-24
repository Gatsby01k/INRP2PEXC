import type { StaticImageData } from 'next/image';
import type { ReactNode } from 'react';
import { Mark, MarkSign } from '../../../../components/window/Stamp.tsx';
import w from '../../../../components/window/window.module.css';
import { ABOUT_WORDS, ACTIONS, type OwnAccount, SOCIAL, TELEGRAM, type TelegramContact, telegramAccount, telegramUrl } from '../../../../content/site.ts';
import { botName } from '../../../../server/bot-name.ts';
import { NetworkIcon } from '../icons.tsx';
import g from '../guide/guide.module.css';
import s from './about.module.css';
import arjunFace from './arjun.webp';
import bhaiFace from './bhai.webp';

const { sides, answers, accounts, slip } = ABOUT_WORDS;

/** One side of a deal, at its node of the mark. */
function Side({ words, at }: { words: { readonly who: string; readonly what: string }; at: 'top' | 'left' | 'right' }) {
  return (
    <p className={s.side} data-at={at}>
      <b>{words.who}</b> <span>{words.what}</span>
    </p>
  );
}

/**
 * Whoever answers for INRP2P, on a card of theirs and stamped as what they are. `face` is a photograph of that very
 * person, or Bhai's own picture; without one the card carries INRP2P's mark, never a stand-in for somebody.
 */
function Card({ name, stamp, kind, note, face, photo = '', children }: { name: string; stamp: string; kind: 'robot' | 'person'; note: string; face?: StaticImageData; photo?: string; children?: ReactNode }) {
  return (
    <li className={s.card}>
      <span className={s.face}>
        {face ? <img src={face.src} width={face.width} height={face.height} alt={photo} loading="lazy" decoding="async" /> : <MarkSign />}
      </span>
      <div className={s.said}>
        <div className={s.who}>
          <h3>{name}</h3>
          <span className={s.stamp} data-kind={kind}>
            {stamp}
          </span>
        </div>
        <p>{note}</p>
        {children}
      </div>
    </li>
  );
}

/** The way to write to somebody, under what their card says. */
const Write = ({ to }: { to: TelegramContact }) => (
  <a href={telegramUrl(to.handle)} target="_blank" rel="noopener noreferrer">
    @{to.handle}
  </a>
);

/**
 * What `/about` prints before its article: who answers for INRP2P, the people first; the three sides of a deal, drawn by
 * INRP2P's own mark; and every account that is ours, to open from here.
 */
export function AboutFirst() {
  const bot = botName();
  const ours: readonly OwnAccount[] = [
    ...[...TELEGRAM.channels, TELEGRAM.ceo, TELEGRAM.director].map(telegramAccount),
    ...SOCIAL.accounts,
    ...(bot ? [{ network: 'telegram', url: telegramUrl(bot), label: accounts.bot.label, handle: `@${bot}`, note: accounts.bot.note } as const] : []),
  ];
  return (
    <>
      <section className={g.part} aria-labelledby="about-answers">
        <h2 id="about-answers">{answers.title}</h2>
        <ul className={s.cards}>
          <Card name={answers.arjun.name} stamp={answers.arjun.stamp} kind="person" note={answers.arjun.note} face={arjunFace} photo={answers.arjun.photo}>
            <Write to={TELEGRAM.director} />
          </Card>
          <Card name={answers.ceo.name} stamp={answers.ceo.stamp} kind="person" note={answers.ceo.note}>
            <Write to={TELEGRAM.ceo} />
          </Card>
          <Card name={answers.bhai.name} stamp={answers.bhai.stamp} kind="robot" note={answers.bhai.note} face={bhaiFace} />
        </ul>
      </section>

      <section className={g.part} aria-labelledby="about-sides">
        <h2 id="about-sides">{sides.title}</h2>
        <p className={s.sub}>{sides.sub}</p>
        <div className={s.sides}>
          <Side words={sides.bhai} at="top" />
          <svg className={s.mark} viewBox="42 30 428 388" aria-hidden="true" focusable="false">
            <path className={s.lead} d="M256 128V36M150 312 61 364V412M362 312 451 364V412" />
            <Mark />
          </svg>
          <Side words={sides.you} at="left" />
          <Side words={sides.other} at="right" />
        </div>
      </section>

      <section className={g.part} aria-labelledby="about-accounts">
        <h2 id="about-accounts">{accounts.title}</h2>
        <p className={s.sub}>{accounts.sub}</p>
        <ul className={s.ours}>
          {ours.map((a) => (
            <li key={a.url}>
              <a href={a.url} target="_blank" rel="noopener noreferrer">
                <NetworkIcon network={a.network} label={a.label} className={s.net} />
                <span>{a.label}</span> <b>{a.handle}</b>
              </a>
            </li>
          ))}
        </ul>
        <p className={s.unsure}>
          <b>{accounts.unsure.title}</b> {accounts.unsure.body}
        </p>
      </section>
    </>
  );
}

/** The slip out of the window on `/about`: a person first, then the exchange's two keys. `into` leads into the client app. */
export function AboutSlip({ into }: { into: (path: string) => string }) {
  return (
    <>
      <p className={g.offer}>{slip.title}</p>
      <div className={g.keys}>
        <a className={w.key} href={telegramUrl(TELEGRAM.ceo.handle)} target="_blank" rel="noopener noreferrer">
          {slip.key}
        </a>
      </div>
      <p className={g.fine}>@{TELEGRAM.ceo.handle}, Telegram</p>
      <p className={g.offer}>{slip.deal}</p>
      <div className={g.rest}>
        {ACTIONS.slice(0, 2).map((a) => (
          <a key={a.appPath} className={w.key} data-tone="paper" data-size="md" href={into(a.appPath)}>
            {a.label}
          </a>
        ))}
      </div>
    </>
  );
}
