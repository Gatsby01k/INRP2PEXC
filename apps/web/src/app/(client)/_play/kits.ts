/**
 * The sides Bhai bats for in SuperCricket: India and ten cities, each in the colours its fans wear, with a crest of our
 * own. A batter picks one; Bhai wears its shirt and helmet (`scripts/robot-batting.ts` draws him in each), the crowd
 * comes in its colours, and the pick is remembered on the phone.
 *
 * The crests are ours — a shape of the city on a shield — and the names are the cities' own. No league's or board's mark
 * is drawn anywhere: those belong to the teams and boards that own them.
 */

export interface Kit {
  readonly id: KitId;
  /** As the picker and the board say it. */
  readonly name: string;
  /** Three letters, for the LED board and a narrow chip. */
  readonly short: string;
  /** The shirt, and the helmet unless `helmet` says otherwise. */
  readonly primary: string;
  /** The helmet, for a side whose shirt is another side's colour too. */
  readonly helmet?: string;
  /** The collar, the crest's rim, the trim. */
  readonly secondary: string;
  /** The shape on the crest. */
  readonly emblem: string;
  /** The words over the primary colour. */
  readonly ink: string;
  /** What the crest shows: paths in a 100 × 120 box, over the shield's field. */
  readonly crest: readonly CrestMark[];
}

export interface CrestMark {
  readonly d: string;
  /** Filled with the emblem's colour; or drawn as a line this wide. */
  readonly line?: number;
  /** An SVG transform for the mark, as `rotate(…)`. */
  readonly transform?: string;
  /** Drawn in another of the side's colours than the emblem's. */
  readonly tone?: 'primary' | 'secondary';
}

export const KIT_IDS = ['india', 'mumbai', 'chennai', 'bengaluru', 'kolkata', 'delhi', 'hyderabad', 'punjab', 'rajasthan', 'gujarat', 'lucknow'] as const;
export type KitId = (typeof KIT_IDS)[number];

/** The shield: the rim, and the field inside it. */
export const SHIELD = 'M50 3 L94 15 V58 C94 87 75 106 50 118 C25 106 6 87 6 58 V15 Z';
export const FIELD = 'M50 12 L86 22 V58 C86 82 70 97 50 108 C30 97 14 82 14 58 V22 Z';

export const KITS: Readonly<Record<KitId, Kit>> = {
  india: {
    id: 'india', name: 'India', short: 'IND', primary: '#1f55c4', secondary: '#ff8a1f', emblem: '#ffffff', ink: '#ffffff',
    // A ball, its seam stitched in the trim.
    crest: [
      { d: 'M50 60 m-25 0 a25 25 0 1 0 50 0 a25 25 0 1 0 -50 0 Z' },
      { d: 'M31 44 Q50 58 69 76', line: 3, tone: 'primary' },
      { d: 'M30 51 Q48 64 64 80', line: 3, tone: 'primary' },
      ...[0.2, 0.35, 0.5, 0.65, 0.8].map((t) => {
        const x = 31 + 37 * t;
        const y = 46 + 32 * t;
        return { d: `M${(x - 3.5).toFixed(1)} ${(y + 3.5).toFixed(1)} l7 -7`, line: 2.6, tone: 'secondary' as const };
      }),
    ],
  },
  mumbai: {
    id: 'mumbai', name: 'Mumbai', short: 'MUM', primary: '#1a4fa3', secondary: '#e3b23c', emblem: '#e3b23c', ink: '#ffffff',
    // The sea, three waves.
    crest: [
      { d: 'M23 44 q6.75 -9 13.5 0 t13.5 0 t13.5 0 t13.5 0', line: 7 },
      { d: 'M23 61 q6.75 -9 13.5 0 t13.5 0 t13.5 0 t13.5 0', line: 7 },
      { d: 'M27 78 q5.75 -8 11.5 0 t11.5 0 t11.5 0 t11.5 0', line: 7 },
    ],
  },
  chennai: {
    id: 'chennai', name: 'Chennai', short: 'CHE', primary: '#f6c512', secondary: '#1e2e6e', emblem: '#1e2e6e', ink: '#1e2e6e',
    // The sun over the coast.
    crest: [
      { d: 'M50 60 m-15 0 a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0 Z' },
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        const x = (r: number) => (50 + Math.cos(a) * r).toFixed(1);
        const y = (r: number) => (60 + Math.sin(a) * r).toFixed(1);
        return { d: `M${x(22)} ${y(22)} L${x(31)} ${y(31)}`, line: 6 };
      }),
    ],
  },
  bengaluru: {
    id: 'bengaluru', name: 'Bengaluru', short: 'BLR', primary: '#d4202f', secondary: '#16171b', helmet: '#1b1c21', emblem: '#f1c75b', ink: '#ffffff',
    // A chip, its pins out on every side.
    crest: [
      { d: 'M36 44 h28 a4 4 0 0 1 4 4 v28 a4 4 0 0 1 -4 4 h-28 a4 4 0 0 1 -4 -4 v-28 a4 4 0 0 1 4 -4 Z' },
      ...[42, 50, 58].flatMap((t) => [
        { d: `M${t + 0} 44 V36`, line: 4 },
        { d: `M${t + 0} 80 V88`, line: 4 },
        { d: `M32 ${t + 10} H24`, line: 4 },
        { d: `M68 ${t + 10} H76`, line: 4 },
      ]),
    ],
  },
  kolkata: {
    id: 'kolkata', name: 'Kolkata', short: 'KOL', primary: '#4a2a8c', secondary: '#d6a83c', emblem: '#d6a83c', ink: '#ffffff',
    // The bridge: two towers, the deck, the span between them.
    crest: [
      { d: 'M33 36 V84', line: 7 },
      { d: 'M67 36 V84', line: 7 },
      { d: 'M20 70 H80', line: 6 },
      { d: 'M33 40 Q50 70 67 40', line: 4 },
      { d: 'M20 56 Q27 66 33 46', line: 4 },
      { d: 'M80 56 Q73 66 67 46', line: 4 },
    ],
  },
  delhi: {
    id: 'delhi', name: 'Delhi', short: 'DEL', primary: '#1c3f94', secondary: '#e03a3e', helmet: '#d9353a', emblem: '#ffffff', ink: '#ffffff',
    // A great gate.
    crest: [{ d: 'M25 34 H75 V43 H25 Z' }, { d: 'M30 88 V46 H70 V88 H60 V66 a10 10 0 0 0 -20 0 V88 Z' }],
  },
  hyderabad: {
    id: 'hyderabad', name: 'Hyderabad', short: 'HYD', primary: '#f26522', secondary: '#16171b', emblem: '#16171b', ink: '#16171b',
    // Four minarets round an arch.
    crest: [
      { d: 'M27 40 h7 v48 h-7 Z' },
      { d: 'M66 40 h7 v48 h-7 Z' },
      { d: 'M30.5 35 m-4.5 0 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0 Z' },
      { d: 'M69.5 35 m-4.5 0 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0 Z' },
      { d: 'M36 56 H64 V88 H57 V75 a7 7 0 0 0 -14 0 V88 H36 Z' },
      { d: 'M36 48 H64 V53 H36 Z' },
    ],
  },
  punjab: {
    id: 'punjab', name: 'Punjab', short: 'PUN', primary: '#d71920', secondary: '#c9ccd1', emblem: '#f3c64e', ink: '#ffffff',
    // A stalk of wheat.
    crest: [
      { d: 'M50 94 V34', line: 5 },
      ...[40, 52, 64, 76].flatMap((y) => [
        { d: `M50 ${y} q-14 -2 -16 -12 q12 0 16 12 Z` },
        { d: `M50 ${y} q14 -2 16 -12 q-12 0 -16 12 Z` },
      ]),
      { d: 'M50 30 q-5 -8 0 -12 q5 4 0 12 Z' },
    ],
  },
  rajasthan: {
    id: 'rajasthan', name: 'Rajasthan', short: 'RAJ', primary: '#e5197e', secondary: '#243b8f', emblem: '#ffffff', ink: '#ffffff',
    // A fort's wall and its gate.
    crest: [{ d: 'M24 88 V50 h7 v-9 h7 v9 h8 v-9 h8 v9 h8 v-9 h7 v9 h7 V88 H58 V72 a8 8 0 0 0 -16 0 V88 Z' }],
  },
  gujarat: {
    id: 'gujarat', name: 'Gujarat', short: 'GUJ', primary: '#1b2a4a', secondary: '#cba557', emblem: '#cba557', ink: '#ffffff',
    // A kite in the January sky, and its tail.
    crest: [
      { d: 'M50 28 L71 56 L50 84 L29 56 Z' },
      { d: 'M50 84 q-6 6 0 10 t0 10', line: 3.5 },
    ],
  },
  lucknow: {
    id: 'lucknow', name: 'Lucknow', short: 'LKO', primary: '#2aa7df', secondary: '#f47b20', emblem: '#ffffff', ink: '#ffffff',
    // A pointed arch.
    crest: [{ d: 'M29 90 V58 C29 45 41 37 50 27 C59 37 71 45 71 58 V90 H61 V64 C61 56 55 51 50 46 C45 51 39 56 39 64 V90 Z' }],
  },
};

export const DEFAULT_KIT: KitId = 'india';
export const isKitId = (v: unknown): v is KitId => typeof v === 'string' && (KIT_IDS as readonly string[]).includes(v);

/** The crest as a whole picture, for the robot's helmet and for anything that wants it as an image. */
export function crestSvg(kit: Kit, size = 100): string {
  const marks = kit.crest
    .map((m) => {
      const turned = m.transform ? ` transform="${m.transform}"` : '';
      const colour = m.tone ? kit[m.tone] : kit.emblem;
      return m.line
        ? `<path d="${m.d}"${turned} fill="none" stroke="${colour}" stroke-width="${m.line}" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="${m.d}"${turned} fill="${colour}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${(size * 1.2).toFixed(0)}" viewBox="0 0 100 120"><path d="${SHIELD}" fill="${kit.secondary}"/><path d="${FIELD}" fill="${kit.primary}"/>${marks}</svg>`;
}

const KEY = 'inrp2p.superover.kit';

/** The side this phone bats for. */
export const keptKit = {
  read(): KitId {
    try {
      const v = window.localStorage.getItem(KEY);
      return isKitId(v) ? v : DEFAULT_KIT;
    } catch {
      return DEFAULT_KIT;
    }
  },
  save(id: KitId): void {
    try {
      window.localStorage.setItem(KEY, id);
    } catch {
      // A private window keeps nothing: the pick lasts as long as the game is open.
    }
  },
};
