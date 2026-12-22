'use client';

import { Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DealChatMessage } from '@inrp2p/settlement';
import { useCommand } from '../../../components/useCommand.tsx';
import w from '../../../components/window/window.module.css';
import { clock, dayMonth, daysBetween } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { openRobot } from '../_robot/open.ts';
import { Go } from '../_window/BhaiSlip.tsx';
import { Lights } from '../_window/Lights.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import b from '../_window/board.module.css';
import { ATTACH_ACCEPT, prepareAttachment } from '../_workspace/attach.ts';
import { chatRisk } from './chat-risk.ts';
import { useDeal } from './deal.tsx';
import type { DealFacts } from './facts.ts';
import { type BhaiLine, bhaiLines } from './moment.ts';
import { printed } from './print.ts';
import d from './deal.module.css';

/** Where the chat is reached from anywhere else: Bhai's answers link here, and on a phone the link opens it. */
const CHAT_ID = 'deal-chat';
const HASH = `#${CHAT_ID}`;
/** From here on the chat hangs beside or under the slip; narrower, it takes the whole screen when it is opened. */
const WIDE = '(min-width: 800px)';

const read = (key: string): number => {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};

/**
 * Whether the chat is open on a phone, and how much in it has not been read. Open, it is a place of its own: the phone's
 * back button closes it and leaves the deal on the screen.
 */
export function useChat(f: DealFacts): { readonly open: boolean; readonly fresh: number; readonly show: () => void; readonly hide: () => void } {
  const [open, setOpen] = useState(false);
  const pushed = useRef(false);
  const key = `inrp2p:chat-seen:${f.ref}`;
  const [seen, setSeen] = useState<number | null>(null);
  const { messages } = f.deal.chat;
  const last = messages.at(-1)?.at ?? null;

  useEffect(() => {
    const look = () => {
      const here = window.location.hash === HASH;
      if (!here) pushed.current = false;
      setOpen(here);
    };
    look();
    window.addEventListener('popstate', look);
    window.addEventListener('hashchange', look);
    return () => {
      window.removeEventListener('popstate', look);
      window.removeEventListener('hashchange', look);
    };
  }, []);
  useEffect(() => setSeen(read(key)), [key]);
  useEffect(() => {
    if (!last || (!open && !window.matchMedia(WIDE).matches)) return;
    const at = Date.parse(last);
    setSeen(at);
    try {
      localStorage.setItem(key, String(at));
    } catch {
      // A browser that keeps nothing counts them again next time.
    }
  }, [open, last, key]);

  const show = useCallback(() => {
    if (window.matchMedia(WIDE).matches) {
      document.getElementById(CHAT_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (window.location.hash !== HASH) {
      window.history.pushState(null, '', HASH);
      pushed.current = true;
    }
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
    pushed.current = false;
    setOpen(false);
  }, []);

  // What the other side or INRP2P wrote since this person last wrote or looked.
  const fresh = seen === null ? 0 : messages.slice(messages.findLastIndex((m) => m.from === 'YOU') + 1).filter((m) => Date.parse(m.at) > seen).length;
  return { open, fresh, show, hide };
}

type Said = { readonly key: string; readonly at: string | null; readonly line?: BhaiLine; readonly message?: DealChatMessage };

/** The people's messages and Bhai's lines as one conversation, each at its own time. */
function talk(messages: readonly DealChatMessage[], lines: readonly BhaiLine[]): Said[] {
  const all: Said[] = [...lines.map((line) => ({ key: line.key, at: line.at, line })), ...messages.map((message) => ({ key: message.id, at: message.at, message }))];
  const when = (s: Said) => (s.at ? Date.parse(s.at) : Number.POSITIVE_INFINITY);
  return all.sort((a, c) => (when(a) === when(c) ? 0 : when(a) - when(c)));
}

/**
 * The deal's chat (ADR 0023): the two people, INRP2P when it is called in, and Bhai, who says each step in his own light
 * as it happens, so his words are never taken for the other person's. Nothing written here moves the money.
 *
 * He also guards it (ADR 0034): a message that takes the deal outside, or asks to cancel it, gets one line of his under
 * it — and so does the person's own draft before it is sent. A warning, never a block.
 */
export function Chat({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { f, x, moment, acts } = useDeal();
  const { lang, frame } = useWindow();
  const { chat } = f.deal;
  const cmd = useCommand();
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const thread = useRef<HTMLOListElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const near = useRef(true);
  const usdt = printed(f).usdt;
  const said = talk(chat.messages, bhaiLines(f, moment, x.bhai));
  const flagged = chat.messages.findLast((m) => (m.from === 'BUYER' || m.from === 'SELLER') && m.body !== null && chatRisk(m.body) !== null);
  const draft = body.trim() ? chatRisk(body) : null;
  const warn = (risk: 'contact' | 'cancel', of: 'them' | 'you') => (risk === 'contact' ? x.bhai.leaves : x.bhai.cancels)[of];

  // It follows the conversation as it grows, unless the person went up to read something earlier.
  useLayoutEffect(() => {
    const el = thread.current;
    if (el && near.current) el.scrollTop = el.scrollHeight;
  }, [said.length, open]);
  useEffect(() => {
    const el = thread.current;
    if (!el) return;
    const onScroll = () => {
      near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);
  useWholeScreen(open, root, title, onClose);

  const pick = async (chosen: File | undefined) => {
    setFileError(null);
    if (!chosen) return;
    const ready = await prepareAttachment(chosen);
    if (ready.ok) setFile(ready.file);
    else setFileError(ready.error);
  };
  const send = async () => {
    const text = body.trim();
    if ((!text && !file) || cmd.busy) return;
    near.current = true;
    const out = await cmd.run(x.chat.write[f.side], (key) => {
      const form = new FormData();
      form.set('key', key);
      if (text) form.set('body', text);
      if (file) form.set('file', file);
      return acts.post(form);
    });
    if (!out.ok) return;
    setBody('');
    setFile(null);
  };

  return (
    <section id={CHAT_ID} ref={root} className={`${b.slip} ${d.chat}`} data-tilt="right" data-chat="" data-open={open || undefined} aria-labelledby="chat-title">
      <div className={d.chatHead}>
        <button type="button" className={d.chatBack} onClick={onClose} aria-label={frame.back}>
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16.5 4.5L8 13l8.5 8.5" />
          </svg>
        </button>
        <h2 id="chat-title" className={b.slipTitle} ref={title} tabIndex={-1}>
          {x.chat.title[f.side]}
        </h2>
        <button type="button" className={b.more} onClick={() => openRobot()} aria-haspopup="dialog">
          {frame.askBhai}
        </button>
      </div>
      {chat.support === 'NONE' ? null : (
        <p className={d.support} role="status">
          {chat.support === 'JOINED' ? x.chat.joined : x.chat.called}
        </p>
      )}

      <ol ref={thread} className={d.thread} aria-live="polite" tabIndex={0} aria-labelledby="chat-title">
        <li className={d.rules}>{x.chat.rule}</li>
        {said.map((s, i) => {
          const before = said[i - 1]?.at ?? null;
          return (
            <Fragment key={s.key}>
              {s.at && before && daysBetween(before, s.at) !== 0 ? <li className={d.day}>{dayMonth(s.at, lang)}</li> : null}
              {s.line ? (
                <li>
                  <Lights led={say(s.line.says.led, { usdt })} lang={lang}>
                    {say(s.line.says.line, { usdt })}
                  </Lights>
                </li>
              ) : (
                <Message m={s.message!} />
              )}
              {s.message && s.message === flagged ? (
                <li>
                  <Lights led={warn(chatRisk(flagged.body!)!, 'them').led} lang={lang}>
                    {warn(chatRisk(flagged.body!)!, 'them').line}
                  </Lights>
                </li>
              ) : null}
            </Fragment>
          );
        })}
      </ol>

      {chat.canPost ? (
        <form
          className={d.compose}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {draft ? (
            <Lights led={warn(draft, 'you').led} lang={lang} live>
              {warn(draft, 'you').line}
            </Lights>
          ) : null}
          {file ? (
            <p className={d.photo}>
              <span>{file.name}</span>
              <button type="button" className={w.text} onClick={() => setFile(null)}>
                {x.chat.remove}
              </button>
            </p>
          ) : null}
          {fileError ? <Bad>{fileError}</Bad> : null}
          {cmd.error ? <Bad>{cmd.error}</Bad> : null}
          <div className={d.box}>
            <button type="button" onClick={() => picker.current?.click()} aria-label={x.chat.attach} title={x.chat.attach}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19.5 11.5l-7.6 7.6a4.7 4.7 0 0 1-6.7-6.7l8-8a3.2 3.2 0 0 1 4.5 4.5l-7.8 7.8a1.6 1.6 0 0 1-2.3-2.3l7-7" />
              </svg>
            </button>
            <input
              ref={picker}
              type="file"
              accept={ATTACH_ACCEPT}
              hidden
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <textarea
              rows={1}
              maxLength={2000}
              value={body}
              placeholder={x.chat.write[f.side]}
              aria-label={x.chat.write[f.side]}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends on a keyboard; on a phone it is a new line, and the arrow sends.
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button type="submit" disabled={cmd.busy || (!body.trim() && !file)} aria-busy={cmd.busy || undefined} aria-label={frame.send}>
              <Go />
            </button>
          </div>
        </form>
      ) : (
        <p className={d.support}>{x.chat.closed}</p>
      )}
      {cmd.dialog}
    </section>
  );
}

const Bad = ({ children }: { children: ReactNode }) => (
  <p className={d.trouble} role="alert">
    {children}
  </p>
);

function Message({ m }: { m: DealChatMessage }) {
  const { f, x } = useDeal();
  const { lang } = useWindow();
  const time = <time dateTime={m.at}>{clock(m.at, lang)}</time>;
  if (m.kind === 'SUPPORT_JOINED' || m.kind === 'SUPPORT_CALLED') {
    const why = m.kind === 'SUPPORT_CALLED' && m.body && !/asked INRP2P support to join\.$/.test(m.body) ? m.body : null;
    return (
      <li className={d.event}>
        {m.kind === 'SUPPORT_JOINED' ? x.chat.joined : m.from === 'YOU' ? x.chat.youCalled : x.chat.theyCalled[f.side]} {time}
        {why ? <q>{why}</q> : null}
      </li>
    );
  }
  const who = m.from === 'YOU' ? x.chat.you : m.from === 'INRP2P' ? x.chat.inrp2p : x.chat.them[f.side];
  return (
    <li className={d.message} data-from={m.from === 'YOU' ? 'you' : m.from === 'INRP2P' ? 'inrp2p' : 'them'}>
      <span className={m.from === 'INRP2P' ? d.who : 'ix-visually-hidden'}>{who}</span>
      {m.kind === 'RECEIPT' ? <b>{x.chat.receipt}</b> : null}
      {m.file ? <Attached file={m.file} /> : null}
      {m.body ? <span className={d.body}>{m.body}</span> : null}
      {m.kind === 'RECEIPT' && m.from !== 'YOU' ? <small>{x.chat.picture}</small> : null}
      {time}
    </li>
  );
}

/** A file somebody sent, served with its own headers to the people of this deal alone: never through an image optimiser. */
function Attached({ file }: { file: NonNullable<DealChatMessage['file']> }) {
  const { x } = useDeal();
  const href = `/api/deal-files/${file.id}`;
  const label = say(x.chat.file, { name: file.name });
  return file.type.startsWith('image/') ? (
    <a href={href} target="_blank" rel="noreferrer noopener" aria-label={label}>
      <img src={href} alt="" loading="lazy" />
    </a>
  ) : (
    <a href={href} rel="noreferrer noopener" download={file.name}>
      {label}
    </a>
  );
}

/**
 * Open on a phone the chat has the whole screen: the page under it does not move, the keyboard leaves its box in sight
 * (iOS lays a page out as if it were not there, so its height is read from what is seen), and Escape or the arrow leaves.
 */
function useWholeScreen(open: boolean, root: React.RefObject<HTMLElement | null>, title: React.RefObject<HTMLElement | null>, onClose: () => void): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = root.current;
    if (!open || !el || window.matchMedia(WIDE).matches) return;
    const from = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = 'hidden';
    title.current?.focus({ preventScroll: true });
    const seen = window.visualViewport;
    const fit = () => {
      el.style.setProperty('--seen', `${seen!.height}px`);
      el.style.setProperty('--from', `${seen!.offsetTop}px`);
    };
    if (seen) {
      fit();
      seen.addEventListener('resize', fit);
      seen.addEventListener('scroll', fit);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.style.overflow = overflow;
      seen?.removeEventListener('resize', fit);
      seen?.removeEventListener('scroll', fit);
      document.removeEventListener('keydown', onKey);
      from?.focus({ preventScroll: true });
    };
  }, [open, root, title]);
}
