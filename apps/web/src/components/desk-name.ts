/**
 * A desk's address as a visitor types it on the claim field (ADR 0052), before anyone signs in: `Sharma OTC` reads as
 * `sharma-otc`. Pure and tiny, because the browser, the proxy and the desk's own form all read a name the same way — the
 * rule itself is the kernel's (`desk-handle.ts`), and the server is what decides.
 */
export const DESK_NAME_SHAPE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

/** What a typed name becomes as an address: lower-case letters, digits and single inner hyphens, 30 at most. */
export const deskNameOf = (typed: string): string =>
  typed
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 30)
    .replace(/-+$/, '');

export const isDeskName = (value: string): boolean => DESK_NAME_SHAPE.test(value) && !value.includes('--');

/** The name as a sign writes it: `sharma-otc` and `Sharma OTC` are both SHARMA OTC. */
export const deskNameOnSign = (typed: string): string => typed.replace(/[-_\s]+/g, ' ').trim().toUpperCase().slice(0, 30);

/** Where the claim field asks whether an address is free — on the public host. */
export const DESK_NAME_PATH = '/api/desk-name';
/** The parameter a claimed name travels in: `inrp2p.com/traders?name=sharma-otc`, and on to the trader sign-in. */
export const DESK_NAME_PARAM = 'name';
/** The app host's cookie that keeps it until the desk is opened. It names an address, not a person. */
export const DESK_NAME_COOKIE = 'inrp2p_name';
export const DESK_NAME_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

export type DeskNameAnswer = 'FREE' | 'TAKEN' | 'RESERVED' | 'INVALID';

/** The claim field's words — kept with the site's copy (`content/traders.ts`), drawn by the field. */
export interface NameClaimCopy {
  readonly label: string;
  readonly field: string;
  readonly placeholder: string;
  readonly hint: string;
  /** Around the number the next desk to go live gets: "Desk №" 4 "is next". */
  readonly next: { readonly lead: string; readonly tail: string };
  readonly checking: string;
  /** After the address, `inrp2p.com/<name>`. */
  readonly free: string;
  readonly taken: string;
  readonly reserved: string;
  readonly invalid: string;
  readonly failed: string;
  /** Before another name that is free. */
  readonly tryThis: string;
  readonly states: Readonly<Record<'FREE' | 'TAKEN', string>>;
}
