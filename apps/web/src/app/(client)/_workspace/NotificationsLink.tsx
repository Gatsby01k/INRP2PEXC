'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { MenuWords } from '../../../content/window/menu.ts';
import { say } from '../../../i18n/lang.ts';
import { BellIcon } from './icons.tsx';

/** The bell in the masthead: how many messages are new, and — while the inbox is open — that this is where you are. */
export function NotificationsLink({ words, unread, className, iconClassName, badgeClassName }: {
  words: Pick<MenuWords, 'bell' | 'unread'>;
  unread: number;
  className: string | undefined;
  iconClassName: string | undefined;
  badgeClassName: string | undefined;
}) {
  const here = usePathname() === '/notifications';
  return (
    <Link href="/notifications" className={className} title={words.bell} {...(here ? { 'aria-current': 'page' as const } : {})}>
      <BellIcon className={iconClassName} />
      <span className="ix-visually-hidden">{words.bell}</span>
      {unread > 0 ? (
        <span className={badgeClassName} aria-label={say(words.unread, { count: unread })}>
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}
