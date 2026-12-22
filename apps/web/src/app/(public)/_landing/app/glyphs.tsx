type Glyph = { className?: string | undefined };

function CompassGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.4 8.6-2.1 4.7-4.7 2.1 2.1-4.7Z" />
    </svg>
  );
}

/** The share button as Safari draws it: a box with an arrow out of its top. */
function ShareGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5v11M8.3 7.2 12 3.5l3.7 3.7M8 10.5H6.8a1.8 1.8 0 0 0-1.8 1.8v6.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-6.4a1.8 1.8 0 0 0-1.8-1.8H16" />
    </svg>
  );
}

function AddGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

/** An iPhone's three steps, in order: Safari, Share, Add to Home Screen. Lines, drawn in the colour around them. */
export const STEP_GLYPHS = [CompassGlyph, ShareGlyph, AddGlyph] as const;
