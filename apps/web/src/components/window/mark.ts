/**
 * INRP2P's mark on its own 512 grid: three arcs, three spokes with their nodes, and the rupee in the hub. Drawn by
 * `Mark` (`Stamp.tsx`) and by the page of a phone with no connection (`server/offline-page.ts`), which has no React.
 */
export const MARK = {
  ring: 'M108.3 276A150 150 0 0 1 185.6 117.6M326.4 117.6A150 150 0 0 1 403.7 276M339.9 374.4A150 150 0 0 1 172.1 374.4',
  spokes: 'M256 180V128M194 286 150 312M318 286 362 312',
  nodes: [
    [256, 128],
    [150, 312],
    [362, 312],
  ],
  hub: { cx: 256, cy: 250, r: 57 },
  rupee: 'M8.5 7.5h7M8.5 10.5h7M10 7.5c2.6 0 3.9 1.1 3.9 2.9 0 1.9-1.4 3-3.9 3H9l4.8 3.6',
  rupeeAt: 'translate(256 250) scale(4.8) translate(-12.2 -12.3)',
} as const;

/** How thick each part is drawn: `heavy` for a small print, or an uneven one. */
export const MARK_INK = {
  plain: { ring: 26, spokes: 18, node: 25, hub: 13, rupee: 3 },
  heavy: { ring: 32, spokes: 22, node: 28, hub: 14, rupee: 3.1 },
} as const;
