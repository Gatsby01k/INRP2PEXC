import type { AccountNetwork } from '../../../content/site.ts';

/**
 * The public site's glyphs, drawn rather than typed: the bundled faces are the only fonts any glyph may come from
 * (VISUAL_BASELINES §4), and an arrow from a system fallback would render differently on every machine. One stroke
 * weight, round joins — the same drawing hand as the rest of the kit.
 */

export function ArrowIcon({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path d="M3 8h9.5 M8.5 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A paper plane, for Telegram: the same hand as the kit's other glyphs. */
const PLANE = 'M20.5 4.2 3.6 10.8c-.8.3-.8 1.4 0 1.7l4.1 1.4 1.6 5c.2.7 1.1.9 1.6.4l2.4-2.3 4.2 3.1c.6.4 1.4.1 1.5-.6l2.9-14c.2-.9-.6-1.6-1.4-1.3Z M7.7 13.9l9.4-6.1-6.9 7.4';

/** The networks INRP2P's own accounts are on, as people write their names. */
const NETWORK_NAMES: Record<AccountNetwork, string> = { telegram: 'Telegram', youtube: 'YouTube', linkedin: 'LinkedIn' };

/**
 * The mark of the network one of INRP2P's own accounts is on, in the plane's hand: Telegram's paper plane, YouTube's
 * play button (its rounded screen and the triangle), LinkedIn's "in" on its square. Given the link's label, it names the
 * network to a screen reader when the label does not ("Official channel" is a Telegram channel), and is decoration when
 * it does ("Bhai on YouTube").
 */
export function NetworkIcon({ network, label, className }: { network: AccountNetwork; label: string; className?: string | undefined }) {
  const name = NETWORK_NAMES[network];
  const said = label.includes(name);
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      focusable="false"
      {...(said ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })}
    >
      {network === 'youtube' ? (
        <>
          <path
            d="M12 4.96C15.41 4.96 17.94 5.07 19.26 5.29 20.69 5.51 21.68 6.5 21.9 7.93 22.12 9.14 22.23 10.46 22.23 12 22.23 13.54 22.12 14.86 21.9 16.07 21.68 17.5 20.69 18.49 19.26 18.71 17.94 18.93 15.41 19.04 12 19.04 8.59 19.04 6.06 18.93 4.74 18.71 3.31 18.49 2.32 17.5 2.1 16.07 1.88 14.86 1.77 13.54 1.77 12 1.77 10.46 1.88 9.14 2.1 7.93 2.32 6.5 3.31 5.51 4.74 5.29 6.06 5.07 8.59 4.96 12 4.96Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M10.35 9.15v5.7l4.95-2.85-4.95-2.85Z" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
        </>
      ) : network === 'linkedin' ? (
        <>
          <path
            d="M6.25 3.25h11.5a3 3 0 0 1 3 3v11.5a3 3 0 0 1-3 3H6.25a3 3 0 0 1-3-3V6.25a3 3 0 0 1 3-3Z M7.95 10.55v5.9 M11.45 16.45v-5.9 M11.45 13.15c0-1.6 1.1-2.7 2.45-2.7s2.45 1.1 2.45 2.7v3.3"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="7.95" cy="7.9" r="1.05" fill="currentColor" />
        </>
      ) : (
        <path d={PLANE} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}
