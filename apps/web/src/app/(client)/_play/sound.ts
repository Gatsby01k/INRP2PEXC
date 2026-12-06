/**
 * The game's sounds, made here from noise and tones: nothing to download, and nothing the page's content policy has to
 * let in. Their weight sits above 300 Hz, where a phone's speaker is. The context is opened by the first tap, as a
 * browser asks, and a person who turned the sound off is remembered.
 */

const KEY = 'inrp2p.superover.sound';

interface Burst {
  freq: number;
  to?: number;
  q?: number;
  dur: number;
  gain: number;
  attack?: number;
  wait?: number;
}
interface Tone {
  from: number;
  to?: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  wait?: number;
}

export interface Sound {
  readonly on: boolean;
  /** Opens the context inside a tap, so the first ball is heard. */
  wake(): void;
  toggle(): boolean;
  close(): void;
  crack(power: number): void;
  roar(power: number): void;
  /** Each boundary in a row rings a note higher. */
  ladder(streak: number): void;
  fire(): void;
  fizz(): void;
  chime(): void;
  fanfare(): void;
  whoosh(flightMs: number): void;
  swish(): void;
  clatter(): void;
  groan(): void;
  tick(): void;
  ping(): void;
  heart(): void;
}

const remembered = (): boolean => {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};

export function createSound(): Sound {
  let ac: AudioContext | null = null;
  let on = remembered();
  let noise: AudioBuffer | null = null;

  const audio = (): AudioContext | null => {
    if (!on) return null;
    try {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return null;
      ac ??= new Context();
      if (ac.state === 'suspended') void ac.resume().catch(() => {});
    } catch {
      ac = null;
    }
    return ac;
  };
  const hiss = (a: AudioContext): AudioBuffer => {
    if (!noise) {
      noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noise;
  };
  function burst({ freq, to, q = 1, dur, gain, attack = 0.004, wait = 0 }: Burst): void {
    const a = audio();
    if (!a) return;
    const t = a.currentTime + wait;
    const s = a.createBufferSource();
    s.buffer = hiss(a);
    s.loop = true;
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(a.destination);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }
  function tone({ from, to = from, dur, gain, type = 'triangle', wait = 0 }: Tone): void {
    const a = audio();
    if (!a) return;
    const t = a.currentTime + wait;
    const o = a.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  return {
    get on() {
      return on;
    },
    wake() {
      audio();
    },
    toggle() {
      on = !on;
      try {
        window.localStorage.setItem(KEY, on ? 'on' : 'off');
      } catch {
        // A private window keeps nothing: the choice lasts as long as the game is open.
      }
      if (!on && ac) void ac.suspend().catch(() => {});
      else audio();
      return on;
    },
    close() {
      const open = ac;
      ac = null;
      on = false;
      if (open && open.state !== 'closed') void open.close().catch(() => {});
    },
    crack(p) {
      burst({ freq: 2400, q: 0.9, dur: 0.09, gain: 0.9 * p });
      tone({ from: 1150, to: 520, dur: 0.11, gain: 0.5 * p });
    },
    roar(p) {
      burst({ freq: 950, q: 0.5, dur: 1.5 * p + 0.4, gain: 0.34 * p, attack: 0.18 });
      burst({ freq: 2600, q: 0.7, dur: 1.2 * p + 0.3, gain: 0.15 * p, attack: 0.25 });
    },
    ladder(n) {
      tone({ from: 660 * 2 ** (Math.min(n, 14) / 6), dur: 0.16, gain: 0.2, type: 'sine', wait: 0.04 });
    },
    fire() {
      tone({ from: 520, to: 1560, dur: 0.34, gain: 0.2, type: 'sawtooth' });
      burst({ freq: 1800, to: 3600, q: 0.8, dur: 0.4, gain: 0.18, attack: 0.05 });
    },
    fizz() {
      tone({ from: 900, to: 320, dur: 0.3, gain: 0.18 });
    },
    chime() {
      tone({ from: 880, dur: 0.12, gain: 0.2, type: 'sine' });
      tone({ from: 1320, dur: 0.22, gain: 0.2, type: 'sine', wait: 0.11 });
    },
    fanfare() {
      [660, 830, 990, 1320].forEach((f, i) => tone({ from: f, dur: 0.18, gain: 0.22, wait: i * 0.1 }));
    },
    whoosh(flightMs) {
      burst({ freq: 700, to: 2600, q: 1.2, dur: flightMs / 1000, gain: 0.06, attack: flightMs / 1500 });
    },
    swish() {
      burst({ freq: 1900, to: 650, q: 1.5, dur: 0.16, gain: 0.25 });
    },
    clatter() {
      [0, 0.05, 0.11].forEach((wait, i) => {
        burst({ freq: 3000 - i * 500, q: 3, dur: 0.07, gain: 0.7, wait });
        tone({ from: 720 - i * 90, to: 380, dur: 0.08, gain: 0.3, type: 'square', wait });
      });
    },
    groan() {
      burst({ freq: 620, to: 340, q: 0.6, dur: 0.9, gain: 0.2, attack: 0.1 });
    },
    tick() {
      tone({ from: 1300, to: 1250, dur: 0.045, gain: 0.18, type: 'sine' });
    },
    ping() {
      tone({ from: 1760, to: 2640, dur: 0.2, gain: 0.2, type: 'sine', wait: 0.03 });
    },
    heart() {
      [0, 0.2, 0.52, 0.72].forEach((wait, i) => tone({ from: i % 2 ? 150 : 190, to: 90, dur: 0.14, gain: 0.5, type: 'sine', wait }));
    },
  };
}
