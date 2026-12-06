import { FIELD, type Kit, SHIELD } from './kits.ts';

/** A side's crest: the shield, its field, the shape of the city or the country — ours, drawn in code (ADR 0049). */
export function Crest({ kit, className }: { kit: Kit; className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 100 120" aria-hidden="true" focusable="false">
      <path d={SHIELD} fill={kit.secondary} />
      <path d={FIELD} fill={kit.primary} />
      {kit.crest.map((m) => {
        const colour = m.tone ? kit[m.tone] : kit.emblem;
        return m.line ? (
          <path key={m.d + (m.transform ?? '')} d={m.d} transform={m.transform} fill="none" stroke={colour} strokeWidth={m.line} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path key={m.d + (m.transform ?? '')} d={m.d} transform={m.transform} fill={colour} />
        );
      })}
    </svg>
  );
}
