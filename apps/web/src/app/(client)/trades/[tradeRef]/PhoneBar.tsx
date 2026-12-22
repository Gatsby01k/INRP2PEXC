import Link from 'next/link';
import { BackIcon, ChatIcon } from '../../_workspace/icons.tsx';
import { PhoneHelp } from './PhoneHelp.tsx';
import styles from './phone-bar.module.css';

/**
 * A trader's order on a phone is a page of its own, the way a phone opens one thing: its own bar replaces the
 * workspace's — back to where it belongs, the reference, and its chat and Bhai's help under the thumb — and the section
 * bar steps aside for the order's one action. On a desk the bar is not drawn; the workspace's own masthead stays.
 *
 * `waiting` counts what the other side said since the viewer last wrote: the chat's badge.
 */
export function PhoneBar({ tradeRef, chat, waiting, back }: { tradeRef: string; chat: boolean; waiting: number; back: { readonly href: string; readonly label: string } }) {
  return (
    <nav className={styles.bar} data-phone-bar="" aria-label="Trade">
      <Link href={back.href} className={styles.button} aria-label={`Back to ${back.label}`}>
        <BackIcon />
      </Link>
      <span className={styles.ref}>{tradeRef}</span>
      {chat ? (
        <>
          <a href="#deal-chat" className={styles.button} aria-label={waiting > 0 ? `Chat, ${waiting} new` : 'Chat'}>
            <ChatIcon />
            {waiting > 0 ? <em className={styles.badge}>{waiting}</em> : null}
          </a>
          <PhoneHelp className={styles.button} />
        </>
      ) : null}
    </nav>
  );
}
