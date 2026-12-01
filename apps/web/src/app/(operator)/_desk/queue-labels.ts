import type { QueueGroupKey } from '@inrp2p/desk';

/** The queue's lanes by name, as the queue's own group headings say them (Today's lanes carry the same words). */
export const GROUP_TITLE: Record<QueueGroupKey, string> = {
  needs_action: 'Your move',
  exception: 'Stuck',
  settlement: 'Paying out',
  waiting_client: 'Client’s move',
  processing: 'In motion',
};
