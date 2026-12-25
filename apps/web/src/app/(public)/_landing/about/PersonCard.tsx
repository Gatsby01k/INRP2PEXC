import type { StaticImageData } from 'next/image';
import type { ReactNode } from 'react';
import { MarkSign } from '../../../../components/window/Logo.tsx';
import s from './person.module.css';

/**
 * Whoever answers for INRP2P, on a card of theirs and stamped as what they are. `face` is a photograph of that very
 * person, or Bhai's own picture; without one the card carries INRP2P's mark, never a stand-in for somebody.
 */
export function PersonCard({ name, stamp, kind, note, face, photo = '', children }: { name: string; stamp: string; kind: 'robot' | 'person'; note: string; face?: StaticImageData; photo?: string; children?: ReactNode }) {
  return (
    <div className={s.card}>
      <span className={s.face}>
        {face ? <img src={face.src} width={face.width} height={face.height} alt={photo} loading="lazy" decoding="async" /> : <MarkSign />}
      </span>
      <div className={s.said}>
        <div className={s.who}>
          <h3>{name}</h3>
          <span className={s.stamp} data-kind={kind}>
            {stamp}
          </span>
        </div>
        <p>{note}</p>
        {children}
      </div>
    </div>
  );
}
