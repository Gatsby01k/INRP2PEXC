import type { ReactNode, SVGProps } from 'react';

/**
 * The console's pictures: one for every place and every kind of thing in it. Drawn on a 24 grid in two layers — a soft
 * body in the colour around it and the line on top — so the same glyph reads at 18px in a tab and at 28px on a page's
 * tile. The small 16px `Icon` set stays for controls (close, copy, chevrons); these name *where you are* and *what
 * this is*. SVG rather than a font for the reason every mark here is: nothing falls back to the machine's own glyphs.
 */
const soft = { fill: 'currentColor', stroke: 'none', opacity: 0.16 } as const;
const solid = { fill: 'currentColor', stroke: 'none' } as const;

const GLYPHS = {
  // The mark's own ring of three arcs around a lit hub: the exchange, live.
  today: (
    <>
      <circle cx="12" cy="12" r="5.4" {...soft} />
      <path d="M3.63 13.48A8.5 8.5 0 0 1 8.01 4.49M15.99 4.49a8.5 8.5 0 0 1 4.38 8.99M16.75 19.05a8.5 8.5 0 0 1-9.5 0" />
      <circle cx="12" cy="12" r="2.3" {...solid} />
    </>
  ),
  // One thing going each way.
  deals: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="6" {...soft} />
      <path d="M7 9.2h10M14.2 6.2l3 3-3 3M17 14.8H7M9.8 11.8l-3 3 3 3" />
    </>
  ),
  problems: (
    <>
      <path d="M12 4.2 20.6 19.1H3.4z" {...soft} />
      <path d="M12 4.2 20.6 19.1H3.4zM12 10.2v4M12 16.8v.1" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8.4" r="3.2" {...soft} />
      <path d="M3.2 19c.5-3.4 2.9-5.4 5.8-5.4s5.3 2 5.8 5.4z" {...soft} />
      <circle cx="9" cy="8.4" r="3.2" />
      <path d="M3.2 19c.5-3.4 2.9-5.4 5.8-5.4s5.3 2 5.8 5.4M15.4 5.5a3.2 3.2 0 0 1 0 5.8M17.3 14c2 .7 3.3 2.5 3.6 5" />
    </>
  ),
  clients: (
    <>
      <circle cx="12" cy="8" r="3.6" {...soft} />
      <path d="M5 19.6c.6-3.8 3.4-6 7-6s6.4 2.2 7 6z" {...soft} />
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 19.6c.6-3.8 3.4-6 7-6s6.4 2.2 7 6" />
    </>
  ),
  // A person who has been checked: the badge is the approval.
  traders: (
    <>
      <circle cx="9.6" cy="8" r="3.4" {...soft} />
      <circle cx="17.4" cy="16.6" r="4" {...soft} />
      <circle cx="9.6" cy="8" r="3.4" />
      <path d="M3.4 19.4c.5-3.6 3-5.8 6.2-5.8 1 0 2 .2 2.8.6" />
      <circle cx="17.4" cy="16.6" r="4" />
      <path d="M15.7 16.7l1.2 1.2 2.2-2.4" />
    </>
  ),
  // A storefront: a trader's own exchange.
  desks: (
    <>
      <path d="M5.5 12h13v7.5h-13z" {...soft} />
      <path d="M4 9.5 5.3 4.5h13.4L20 9.5c0 1.3-1.1 2.3-2.7 2.3s-2.6-1-2.6-2.3c0 1.3-1.2 2.3-2.7 2.3s-2.7-1-2.7-2.3c0 1.3-1.1 2.3-2.6 2.3S4 10.8 4 9.5zM5.5 11.8v7.7h13v-7.7M10 19.5v-4.2h4v4.2" />
    </>
  ),
  money: (
    <>
      <rect x="3" y="6.5" width="18" height="11" rx="2.8" {...soft} />
      <rect x="3" y="6.5" width="18" height="11" rx="2.8" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M6.6 12h.1M17.3 12h.1" />
    </>
  ),
  earnings: (
    <>
      <path d="M4.5 13.5h3.4v6.5H4.5zM10.3 9.5h3.4V20h-3.4zM16.1 5h3.4v15h-3.4z" {...soft} />
      <path d="M4.5 13.5h3.4v6.5H4.5zM10.3 9.5h3.4V20h-3.4zM16.1 5h3.4v15h-3.4zM3 20h18" />
    </>
  ),
  wallet: (
    <>
      <rect x="3.5" y="7" width="17" height="12.5" rx="3" {...soft} />
      <rect x="3.5" y="7" width="17" height="12.5" rx="3" />
      <path d="M20.5 11.4h-3.4a1.9 1.9 0 0 0 0 3.8h3.4M6.8 7V5.9A1.9 1.9 0 0 1 8.7 4h7.1" />
    </>
  ),
  // A safe: what is held until the deal is done.
  vault: (
    <>
      <rect x="3.5" y="4" width="17" height="14.5" rx="3" {...soft} />
      <rect x="3.5" y="4" width="17" height="14.5" rx="3" />
      <circle cx="12.6" cy="11.2" r="3.3" />
      <path d="M12.6 11.2l1.7-1.7M6.7 8.7v5M7 18.5v1.7M17 18.5v1.7" />
    </>
  ),
  // The mark's hub and its three nodes: every transfer is a hop on the network.
  network: (
    <>
      <circle cx="12" cy="12.6" r="2.6" {...soft} />
      <circle cx="12" cy="12.6" r="2.6" />
      <path d="M12 10V6.4M9.9 14.1l-3.2 2.5M14.1 14.1l3.2 2.5" />
      <circle cx="12" cy="4.6" r="1.8" {...solid} />
      <circle cx="5.2" cy="17.8" r="1.8" {...solid} />
      <circle cx="18.8" cy="17.8" r="1.8" {...solid} />
    </>
  ),
  control: (
    <>
      <circle cx="15" cy="7" r="2.2" {...soft} />
      <circle cx="9" cy="12" r="2.2" {...soft} />
      <circle cx="15.5" cy="17" r="2.2" {...soft} />
      <path d="M4 7h8.8M17.2 7H20M4 12h2.8M11.2 12H20M4 17h9.3M17.7 17H20" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="12" r="2.2" />
      <circle cx="15.5" cy="17" r="2.2" />
    </>
  ),
  prices: (
    <>
      <path d="M12.6 3.6h6.8a1 1 0 0 1 1 1v6.8a2 2 0 0 1-.6 1.4l-7 7a2 2 0 0 1-2.8 0l-5.8-5.8a2 2 0 0 1 0-2.8l7-7a2 2 0 0 1 1.4-.600z" {...soft} />
      <path d="M12.6 3.6h6.8a1 1 0 0 1 1 1v6.8a2 2 0 0 1-.6 1.4l-7 7a2 2 0 0 1-2.8 0l-5.8-5.8a2 2 0 0 1 0-2.8l7-7a2 2 0 0 1 1.4-.600z" />
      <circle cx="16" cy="8" r="1.3" {...solid} />
    </>
  ),
  // Bhai's head: antenna, ears, the visor and its two eyes.
  bhai: (
    <>
      <rect x="4" y="5.8" width="16" height="13" rx="4.2" {...soft} />
      <rect x="4" y="5.8" width="16" height="13" rx="4.2" />
      <rect x="6.8" y="9.2" width="10.4" height="5.2" rx="2.6" {...solid} />
      <path d="M12 5.8V3.9M2.3 10.8v3M21.7 10.8v3" />
      <circle cx="12" cy="3.1" r="1.1" {...solid} />
      <path d="M10 11.8h.1M14 11.8h.1" stroke="var(--glyph-eye, var(--text-on-action))" />
    </>
  ),
  system: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="3.6" {...soft} />
      <rect x="3" y="4.5" width="18" height="15" rx="3.6" />
      <path d="M6 12.5h2.6l1.7-3.7 3 7.1 1.8-3.4H18" />
    </>
  ),
  bolt: (
    <>
      <path d="M13 3 5.5 13.2h5.2L10 21l8.5-10.6h-5.6z" {...soft} />
      <path d="M13 3 5.5 13.2h5.2L10 21l8.5-10.6h-5.6z" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" {...soft} />
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.4V12l3.1 2" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" {...soft} />
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.2 12.3l2.6 2.6 5-5.6" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.2 19 6v5.6c0 4.3-2.9 7.6-7 9.2-4.1-1.6-7-4.9-7-9.2V6z" {...soft} />
      <path d="M12 3.2 19 6v5.6c0 4.3-2.9 7.6-7 9.2-4.1-1.6-7-4.9-7-9.2V6zM9 12l2.2 2.2 4-4.4" />
    </>
  ),
  inbox: (
    <>
      <path d="M3.5 13.5 6 5.5h12l2.5 8v5h-17z" {...soft} />
      <path d="M3.5 13.5 6 5.5h12l2.5 8v5h-17zM3.5 13.5h4.8l1.2 2h5l1.2-2h4.8" />
    </>
  ),
  // A switch, thrown.
  toggle: (
    <>
      <rect x="2.5" y="7" width="19" height="10" rx="5" {...soft} />
      <rect x="2.5" y="7" width="19" height="10" rx="5" />
      <circle cx="16.5" cy="12" r="2.6" {...solid} />
    </>
  ),
  // Two parties and what joins them.
  handshake: (
    <>
      <circle cx="6" cy="12" r="3" {...soft} />
      <circle cx="18" cy="12" r="3" {...soft} />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="12" r="3" />
      <path d="M9 12h6" />
    </>
  ),
  send: (
    <>
      <path d="M20.5 3.5 3.8 10.3l6.4 2.9 2.9 6.7z" {...soft} />
      <path d="M20.5 3.5 3.8 10.3l6.4 2.9 2.9 6.7zM10.2 13.2l4.6-4.6" />
    </>
  ),
  document: (
    <>
      <path d="M6.5 3.5h8l4 4v13h-12z" {...soft} />
      <path d="M6.5 3.5h8l4 4v13h-12zM14.5 3.5v4h4M9.5 12h5.5M9.5 15.5h5.5" />
    </>
  ),
  pulse: (
    <>
      <path d="M3 12.5h4l2.2-5.2 4 10.4 2.4-5.2H21" />
    </>
  ),
  gift: (
    <>
      <rect x="4" y="10" width="16" height="10" rx="2" {...soft} />
      <path d="M4 10h16v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM3 7.5h18V10H3zM12 7.5V20M12 7.5C10.5 4 7.2 4.3 7.5 6.2c.200 1.2 2 1.3 4.5 1.3zM12 7.5c1.5-3.5 4.8-3.2 4.5-1.3-.200 1.2-2 1.3-4.5 1.3z" />
    </>
  ),
  chain: (
    <>
      <path d="M10.2 13.8a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2" />
      <path d="M13.8 10.2a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
    </>
  ),
} as const satisfies Record<string, ReactNode>;

export type GlyphName = keyof typeof GLYPHS;

export function Glyph({ name, size = 20, label, ...rest }: { name: GlyphName; size?: number; label?: string } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      {...rest}
    >
      {GLYPHS[name]}
    </svg>
  );
}
