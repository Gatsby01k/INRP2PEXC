import { crestSvg, type Kit } from '../../../(client)/_play/kits.ts';
import type { Dress } from './figure.ts';
import { teamKit } from './kit.ts';

/**
 * The robot in a side's kit (ADR 0050): its colours on shirt, sleeves and helmet, its crest on the helmet and the chest,
 * and the bat in the waving hand — so his one wave on arrival raises the bat. The crest is drawn from the side's own
 * shield (`_play/kits.ts`), the same one the game's picker shows.
 */
export async function sideDress(kit: Kit): Promise<Dress> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(crestSvg(kit, 512))}`;
  await img.decode();
  const crest = document.createElement('canvas');
  crest.width = 512;
  crest.height = 614;
  crest.getContext('2d')?.drawImage(img, 0, 0, 512, 614);
  return teamKit(kit, crest);
}
