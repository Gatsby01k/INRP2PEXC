import type { GlyphName } from './glyphs.tsx';

/**
 * The console's map: five areas, each a question an operator comes with — what needs me, where is a deal, who is this,
 * where is the money, how is the exchange set — and under each the pages that answer it. One list feeds the masthead,
 * the pages' own headers, the command palette and the `g` keys, so a page is called the same thing everywhere it is
 * named. A page's place here says nothing about who may open it: the layout drops what the operator's roles cannot
 * reach, and every page checks again.
 */
export type SectionId =
  | 'today'
  | 'orders'
  | 'exceptions'
  | 'clients'
  | 'traders'
  | 'desks'
  | 'pnl'
  | 'revenue'
  | 'usdt'
  | 'network'
  | 'rates'
  | 'bhai'
  | 'system';

export type AreaId = 'today' | 'deals' | 'people' | 'money' | 'control';

export interface SectionDef {
  readonly id: SectionId;
  readonly area: AreaId;
  readonly href: string;
  /** The page's name: in the masthead, on the page's own header and in the palette. */
  readonly label: string;
  readonly icon: GlyphName;
  /** The key after `g` that jumps here. */
  readonly key: string;
  /** What the page is for, in one plain line. */
  readonly blurb: string;
  /** Other words someone may type for it in the command bar: what it holds, and what it used to be called. */
  readonly also: string;
}

export interface AreaDef {
  readonly id: AreaId;
  readonly label: string;
  readonly icon: GlyphName;
}

export const AREAS: readonly AreaDef[] = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'deals', label: 'Deals', icon: 'deals' },
  { id: 'people', label: 'People', icon: 'people' },
  { id: 'money', label: 'Money', icon: 'money' },
  { id: 'control', label: 'Control', icon: 'control' },
];

export const SECTIONS: readonly SectionDef[] = [
  { id: 'today', area: 'today', href: '/', label: 'Today', icon: 'today', key: 'd', blurb: 'What needs you right now, and how the exchange is doing.', also: 'desk queue home work' },

  { id: 'orders', area: 'deals', href: '/orders', label: 'Deals', icon: 'deals', key: 'o', blurb: 'Every deal, live and finished. Find one by its reference, a UTR or a transaction hash.', also: 'orders trades' },
  { id: 'exceptions', area: 'deals', href: '/exceptions', label: 'Problems', icon: 'problems', key: 'e', blurb: 'Deals that are stuck until a person decides, and decisions that wait for a second person.', also: 'exceptions cases approvals holds' },

  { id: 'clients', area: 'people', href: '/clients', label: 'Clients', icon: 'clients', key: 'c', blurb: 'Everyone who buys or sells USDT here: their deals, banks and wallets.', also: 'customers kyc' },
  { id: 'traders', area: 'people', href: '/trader-desk', label: 'Traders', icon: 'traders', key: 't', blurb: 'The people who pay and receive the rupees. Approve them, pause them, set their terms.', also: 'merchants programme acquisition applications reserve' },
  { id: 'desks', area: 'people', href: '/desk-ops', label: 'Desks', icon: 'desks', key: 'k', blurb: 'Traders’ own exchanges on the network: their pages, disputes and fees.', also: 'desk ops disputes fee' },

  { id: 'pnl', area: 'money', href: '/pnl', label: 'Earnings', icon: 'earnings', key: 'p', blurb: 'What INRP2P earned, deal by deal, checked against the ledger. Exports.', also: 'p&l pnl profit margin export csv' },
  { id: 'revenue', area: 'money', href: '/revenue', label: 'Revenue wallet', icon: 'wallet', key: 'v', blurb: 'Where the earned USDT is collected, and what is still at the deal addresses.', also: 'revenue sweep sweeping' },
  { id: 'usdt', area: 'money', href: '/usdt', label: 'Escrow & wallets', icon: 'vault', key: 'u', blurb: 'The USDT held for deals on chain, the wallets and every transfer seen.', also: 'usdt treasury custody deposit addresses scanner transfers' },
  { id: 'network', area: 'money', href: '/network', label: 'Network fees', icon: 'network', key: 'n', blurb: 'What pays for transfers on TRON: GasFree, TRX and every send.', also: 'network budget trx gasfree sends signer' },

  { id: 'rates', area: 'control', href: '/rates', label: 'Prices', icon: 'prices', key: 'r', blurb: 'How a client gets a price: automatically from traders, or from another client.', also: 'rates automatic prices pricing matching clients meet clients' },
  { id: 'bhai', area: 'control', href: '/robot-desk', label: 'Bhai', icon: 'bhai', key: 'b', blurb: 'The robot on the front line: who is stuck, what he said, what he may do on his own.', also: 'robot bring a bhai referral outreach questions' },
  { id: 'system', area: 'control', href: '/system', label: 'System health', icon: 'system', key: 's', blurb: 'Is everything running: alarms, workers, and the switches that stop the exchange.', also: 'health alarms signals workers pause new business' },
];

export const sectionOf = (id: SectionId): SectionDef => SECTIONS.find((s) => s.id === id)!;

/** A section as the shell shows it to this operator: its definition plus what is waiting there now. */
export interface NavEntry extends SectionDef {
  readonly count?: number;
  /** `alert` for work that is blocked, `action` for work waiting on the desk. */
  readonly tone?: 'alert' | 'action';
}

export interface NavGroup {
  readonly id: AreaId;
  readonly label: string;
  readonly icon: GlyphName;
  readonly entries: readonly NavEntry[];
}

/** Whether `pathname` is inside the section at `href` (the home is only itself). */
export const within = (pathname: string, href: string): boolean => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));
