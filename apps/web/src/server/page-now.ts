import 'server-only';
import { optionalEnv } from './env.ts';

/**
 * The moment a public page that follows India's calendar is drawn for (ADR 0050): the home page dresses for India's match
 * days, and its SuperCricket card names a prize day in the week before it. That is the clock — except under the test
 * harness (`INRP2P_ENV=e2e`), which may pin it (`INRP2P_FIXED_NOW`, an ISO time) so that a page captured for a visual
 * baseline on the fixture world's frozen day looks the same whatever the calendar says when the baselines are compared.
 * Anywhere else the setting is ignored.
 */
export function pageNow(): number {
  const fixed = optionalEnv('INRP2P_FIXED_NOW');
  if (!fixed || (optionalEnv('INRP2P_ENV') ?? '').toLowerCase() !== 'e2e') return Date.now();
  const at = Date.parse(fixed);
  return Number.isFinite(at) ? at : Date.now();
}
