/** The enamel of a window's frame. */
export type Frame = 'orange' | 'blue' | 'amber' | 'pink' | 'green';

const COLOURS = ['blue', 'amber', 'pink', 'green'] as const;

/** A window's colour comes with its number: Desk №1 is blue, №2 amber, and so on round; one with no number yet is INRP2P's own. */
export const frameOf = (deskNo: number | null): Frame => (deskNo === null ? 'orange' : COLOURS[(deskNo - 1) % COLOURS.length]!);
