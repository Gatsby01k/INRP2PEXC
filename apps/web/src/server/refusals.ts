import type { CommandResult } from './command.ts';

/**
 * Refusals the operator's desk words as work for itself (`command.ts`), as a client or a trader reads them: what INRP2P has
 * to resolve is not theirs to resolve.
 */
const TO_PERSON: Readonly<Record<string, string>> = {
  TRADE_ON_HOLD: 'INRP2P is checking this deal. Nothing is lost, and nothing is asked of you until the check is done.',
  DESTINATION_CHANGED: 'The account this deal pays has changed since. Reload the page before you do anything else.',
};

export function toPerson<R>(out: CommandResult<R>): CommandResult<R> {
  const said = out.ok ? undefined : TO_PERSON[out.code];
  return said && !out.ok ? { ...out, message: said } : out;
}
