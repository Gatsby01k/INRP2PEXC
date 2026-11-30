import { addTransitionType } from 'react';
import { PAGE_MOVE } from './app/(client)/_workspace/page-move.ts';

/**
 * Every move the router makes — a link, `router.push`, back and forward — is named as one. Next.js calls this inside
 * the move's own transition, so the type travels with it and with nothing else: the workspace animates a page leaving
 * for the next (`PageTransition.tsx`) and never a load, a page arriving into its loading shape, or a page's own update.
 * (Back and forward are committed at once by React, as a browser's own back gesture expects, so they do not animate.)
 */
export function onRouterTransitionStart(): void {
  addTransitionType(PAGE_MOVE);
}
