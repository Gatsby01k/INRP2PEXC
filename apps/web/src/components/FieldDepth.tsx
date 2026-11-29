'use client';

import { useEffect } from 'react';
import styles from './field-depth.module.css';

/**
 * The mark's orange fields as rooms with depth, and the mark's node watching the visitor — instead of a light that
 * followed the pointer. One listener for the page. While the pointer is over a field (`selector`), the field learns
 * where it is as `--px`/`--py`, each from −1 to 1 from its centre; the field's art (its sun, the mark's arcs, its dotted
 * orbits) shifts a few pixels against it, each layer by its own depth, and glides there (the variables are registered
 * in globals.css, so they ease). Every `Scout` in the field turns its node along its orbit towards the pointer, the
 * short way round. Leaving the field lets its art settle back.
 *
 * Nothing moves on touch, for a coarse pointer, or for a reader who asked for less motion. Only `style` properties are
 * written, at most once a frame; no layout is read but the field's and its scouts' boxes.
 */
export function FieldDepth({ selector }: { selector: string }) {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    let current: HTMLElement | null = null;

    const settle = (field: HTMLElement) => {
      field.style.setProperty('--px', '0');
      field.style.setProperty('--py', '0');
    };
    const apply = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      const field = e.target instanceof Element ? e.target.closest<HTMLElement>(selector) : null;
      if (current && current !== field) settle(current);
      current = field;
      if (!field) return;
      const box = field.getBoundingClientRect();
      const px = Math.max(-1, Math.min(1, ((e.clientX - box.left) / box.width) * 2 - 1));
      const py = Math.max(-1, Math.min(1, ((e.clientY - box.top) / box.height) * 2 - 1));
      field.style.setProperty('--px', px.toFixed(3));
      field.style.setProperty('--py', py.toFixed(3));
      for (const scout of field.querySelectorAll<HTMLElement>('[data-scout]')) {
        const b = scout.getBoundingClientRect();
        if (b.width === 0) continue;
        const to = (Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2)) * 180) / Math.PI;
        // The short way round: from where it is, never the long way past the other side.
        const from = Number(scout.dataset.angle ?? to);
        const turn = ((((to - from) % 360) + 540) % 360) - 180;
        const angle = from + turn;
        scout.dataset.angle = angle.toFixed(1);
        scout.style.setProperty('--scout', `${angle.toFixed(1)}deg`);
      }
    };
    const move = (e: PointerEvent) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const leave = () => {
      if (current) settle(current);
      current = null;
    };
    document.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, [selector]);
  return null;
}

/**
 * The mark's node on an orbit: a white node and the short lit arc of its ring around it, turned towards the pointer by
 * `FieldDepth`. Place it in a box the size of the orbit's circle (its edge is the ring); it rests at `rest` degrees
 * (0 is three o'clock, clockwise) until a pointer comes by.
 */
export function Scout({ className, rest = -135 }: { className?: string | undefined; rest?: number }) {
  return <span className={`${styles.scout}${className ? ` ${className}` : ''}`} data-scout="" style={{ ['--scout' as string]: `${rest}deg` }} aria-hidden="true" />;
}
