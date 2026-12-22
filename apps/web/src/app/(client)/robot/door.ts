import type { PersonDoor } from '@inrp2p/robot';
import type { TalkWords } from '../../../content/window/talk.ts';
import { say } from '../../../i18n/lang.ts';

/** The door's words in the page's language; a state it does not know is said as the server says it. */
export function doorWords(door: PersonDoor, x: TalkWords): readonly [string, string] {
  const said = (door.kind === 'DEAL' ? (x.door.deal as Partial<Record<PersonDoor['state'], readonly [string, string]>>) : (x.door.desk as Partial<Record<PersonDoor['state'], readonly [string, string]>>))[door.state];
  if (!said) return [door.title, door.detail];
  const where = Object.keys(x.door.reach).find((k) => door.detail.endsWith(` ${k}.`));
  const vars = { ref: door.ref ?? '', reach: where ? x.door.reach[where]! : '' };
  return said[1].includes('{reach}') && !where ? [door.title, door.detail] : [say(said[0], vars), say(said[1], vars)];
}
