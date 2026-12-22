import g from '../../../components/window/sign.module.css';

/** The parts of a form as labels in the counter's rail: which are filled in, and which one you are at. */
export function Steps({ labels, now }: { labels: readonly string[]; now: number }) {
  return (
    <ol className={`${g.rail} ${g.steps}`} aria-label={`Step ${now + 1} of ${labels.length}`}>
      {labels.map((label, i) => (
        <li key={label} aria-current={i === now ? 'step' : undefined}>
          <i aria-hidden="true">
            {i < now ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 13.5c2 1.500 3 3 4 5C10.500 13 14 7.500 20.500 4.500" />
              </svg>
            ) : (
              i + 1
            )}
          </i>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
