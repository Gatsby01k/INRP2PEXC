import Link from 'next/link';
import type { TraderHome } from '@inrp2p/traders';
import { InfoIcon } from '../../_workspace/icons.tsx';
import { toSendUsdt } from './format.ts';
import { showStartChecklist } from './standing.ts';
import shell from '../../shell.module.css';

/** What stops orders, in the trader's words, and the one thing to do about it where there is one. */
export function Issue({ home }: { home: TraderHome }) {
  const reserve = home.reserve;
  // Until its first order can come, the way to it says the same with its key.
  if (home.issues.includes('RESERVE_SHORT') && reserve && showStartChecklist(home)) return null;
  if (home.issues.includes('RESERVE_SHORT') && reserve) {
    return (
      <p className={shell.info} data-tone="warning" role="status">
        <InfoIcon className={shell.infoIcon} />
        <span>
          Your Security Reserve needs {toSendUsdt(reserve.shortfall)} more before new orders can be assigned.{' '}
          <Link className={shell.textAction} href="/traders/reserve">
            Add to your reserve
          </Link>
        </span>
      </p>
    );
  }
  if (home.issues.includes('DESTINATIONS_INACTIVE')) {
    return (
      <p className={shell.info} data-tone="warning" role="status">
        <InfoIcon className={shell.infoIcon} />
        <span>
          Your registered bank account or wallet is no longer active.{' '}
          <Link className={shell.textAction} href="/traders/settlement">
            Submit new settlement details
          </Link>{' '}
          — the desk reviews them before orders resume.
        </span>
      </p>
    );
  }
  return null;
}
