'use client';

import { useEffect, useRef } from 'react';
import { liveRobotAllowed } from '../robot/RobotStage.tsx';
import styles from './match.module.css';

/**
 * The canvas, in the robot's stage: from `LEFT` across `WIDE` stage widths and from `TOP` down (match.module.css
 * `.fireworks`), so the shells can burst round Bhai's head, beyond his own square.
 */
const LEFT = -0.55;
const TOP = -0.38;
const WIDE = 2.1;
/** Where the shells burst, in the stage's own measure (its width is 1), and when after the first. */
const SHELLS = [
  { at: 0, x: 0.9, y: 0.1 },
  { at: 380, x: 0.07, y: 0.05 },
  { at: 760, x: 1.05, y: 0.32 },
  { at: 1080, x: 0.02, y: 0.2 },
  { at: 1400, x: 0.8, y: -0.05 },
] as const;
const SPARKS = 64;
const CLIMB_MS = 440;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  colour: string;
}

/**
 * Fireworks over the ground on India's match days (ADR 0050), once: as Bhai raises his bat on arrival (the live robot's
 * one wave), or soon after the page has loaded where the device keeps the still robot. Five shells in the two sides'
 * colours behind him, about three seconds, then the canvas is cleared and nothing runs again. None for reduced motion.
 */
export function Fireworks({ colours }: { colours: readonly string[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const palette = useRef(colours);
  useEffect(() => {
    const el = canvas.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const timers: number[] = [];
    let played = false;

    const play = () => {
      if (played) return;
      played = true;
      const ctx = el.getContext('2d');
      if (!ctx) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(el.clientWidth * ratio);
      const h = Math.round(el.clientHeight * ratio);
      el.width = w;
      el.height = h;
      // The stage's width on this canvas: the measure every distance here is in.
      const unit = w / WIDE;
      const at = (x: number, y: number) => ({ x: (x - LEFT) * unit, y: (y - TOP) * unit });
      const sparks: Spark[] = [];
      const flashes: { x: number; y: number; start: number }[] = [];
      const start = performance.now();
      const rockets = SHELLS.map((s) => ({ ...at(s.x, s.y), from: at(s.x, 0.62).y, start: start + s.at }));
      const burst = (x: number, y: number, now: number) => {
        const tones = palette.current;
        flashes.push({ x, y, start: now });
        for (let i = 0; i < SPARKS; i++) {
          const angle = (i / SPARKS) * Math.PI * 2 + Math.random() * 0.25;
          const speed = unit * 0.52 * (0.6 + Math.random() * 0.4);
          sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: 1.2 + Math.random() * 0.6, colour: tones[i % tones.length] ?? '#ffffff' });
        }
      };
      let last = start;
      const frame = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        // The trails fade where they are drawn, so the sky under them shows through.
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgb(0 0 0 / 0.22)';
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          if (!r || now < r.start) continue;
          const t = (now - r.start) / CLIMB_MS;
          if (t >= 1) {
            burst(r.x, r.y, now);
            rockets.splice(i, 1);
            continue;
          }
          ctx.fillStyle = '#fff1c9';
          ctx.beginPath();
          ctx.arc(r.x, r.from + (r.y - r.from) * (1 - (1 - t) ** 2), ratio * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = flashes.length - 1; i >= 0; i--) {
          const f = flashes[i];
          if (!f) continue;
          const t = (now - f.start) / 240;
          if (t >= 1) {
            flashes.splice(i, 1);
            continue;
          }
          const glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, unit * 0.09);
          glow.addColorStop(0, `rgb(255 244 214 / ${0.7 * (1 - t)})`);
          glow.addColorStop(1, 'rgb(255 244 214 / 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(f.x - unit * 0.09, f.y - unit * 0.09, unit * 0.18, unit * 0.18);
        }
        const drag = 0.955 ** (dt * 60);
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          if (!s) continue;
          s.age += dt;
          if (s.age >= s.life) {
            sparks.splice(i, 1);
            continue;
          }
          s.vx *= drag;
          s.vy = s.vy * drag + unit * 0.14 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          ctx.globalAlpha = 1 - (s.age / s.life) ** 2;
          ctx.fillStyle = s.colour;
          ctx.beginPath();
          ctx.arc(s.x, s.y, ratio * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        if (rockets.length || sparks.length || flashes.length) raf = requestAnimationFrame(frame);
        else ctx.clearRect(0, 0, w, h);
      };
      raf = requestAnimationFrame(frame);
    };

    // In step with Bhai: the live robot's wave comes a moment after it is in. A device that keeps the still robot gets
    // them soon after the page has loaded, and so does one whose live robot is slow to arrive.
    const stage = el.closest('[data-robot-scope]')?.querySelector<HTMLElement>('[data-state]') ?? null;
    const observer = new MutationObserver(() => {
      if (stage?.dataset.state === 'live') timers.push(window.setTimeout(play, 700));
    });
    if (stage) observer.observe(stage, { attributes: true, attributeFilter: ['data-state'] });
    const fallback = () => timers.push(window.setTimeout(play, liveRobotAllowed() ? 5000 : 1100));
    if (document.readyState === 'complete') fallback();
    else window.addEventListener('load', fallback, { once: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('load', fallback);
      for (const t of timers) window.clearTimeout(t);
      cancelAnimationFrame(raf);
    };
  }, []);
  return <canvas ref={canvas} className={styles.fireworks} />;
}
