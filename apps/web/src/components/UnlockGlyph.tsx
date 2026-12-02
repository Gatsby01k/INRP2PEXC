/**
 * The device's own lock, drawn: a face inside the four corners of a scan. Used beside "Face ID", "Touch ID",
 * "Windows Hello" or "a passkey" (ADR 0044); decorative — the words on the control say what it does.
 */
export function UnlockGlyph({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      <path d="M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16" />
      <path d="M9 9.2v1.3M15 9.2v1.3M12 9.2v3.8h-1" />
      <path d="M9.2 15.6c1.6 1.2 4 1.2 5.6 0" />
    </svg>
  );
}
