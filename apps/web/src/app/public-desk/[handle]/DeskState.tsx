import s from '../desk.module.css';

/** `away`: the desk is live and has no price up at the moment. */
export type DeskIs = 'open' | 'away' | 'paused';
const WORDS: Record<DeskIs, string> = { open: 'Taking deals', away: 'Back soon', paused: 'Paused' };

/** Whether the desk is taking deals, and its number: the first line of its slip, open or shut. */
export function DeskState({ is, no }: { is: DeskIs; no: string | null }) {
  return (
    <p className={s.state} data-tone={is === 'open' ? undefined : 'paused'}>
      <span>{WORDS[is]}</span>
      {no ? <span>{no}</span> : null}
    </p>
  );
}
