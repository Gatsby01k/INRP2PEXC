/** Telegram's paper plane, as Telegram draws it. */
export function TelegramGlyph({ size = 20, className }: { size?: number; className?: string | undefined }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <path d="M5.4 11.7 16.9 7.3c.5-.2 1 .1.9.9l-2 9.3c-.1.7-.5.8-1.1.5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5.1c.2-.2 0-.3-.4-.1l-6.9 4.4-3-.9c-.6-.2-.7-.7.2-1Z" fill="#fff" />
    </svg>
  );
}

/** What is not so, struck out by hand: the other mark beside the kit's ink tick. */
export function Cross() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M5 5.5c4 3.6 9.5 9 14 13.5M19.5 4.5C14 9.5 9 14.5 4.5 19.5" />
    </svg>
  );
}
