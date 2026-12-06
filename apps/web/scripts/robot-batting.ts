import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { type Pose, REST_POSE, RobotBehaviour } from '../src/app/(public)/_landing/robot/behaviour.ts';
import type { RobotCue } from '../src/app/(public)/_landing/robot/cues.ts';

/**
 * Renders Bhai at the crease for SuperCricket (`src/app/(client)/_play`): ten frames of his own figure in each side's
 * kit (`robot/kit.ts` `teamKit`, the sides in `_play/kits.ts`), one a pose — waiting for the ball, through the swing,
 * leaving a scam alone, and what each result does to him — and the match ball (`MATCH_BALL`), white, so the scam's red
 * is a different ball at a glance.
 *
 *   pnpm --filter @inrp2p/web robot:batting
 *   KITS=india,mumbai POSES=leave,shock pnpm --filter @inrp2p/web robot:batting   # some of them
 *   KITS=none pnpm --filter @inrp2p/web robot:batting                             # the ball alone
 *
 * The same robot, scene and light as every other still. Each frame is a wide picture (28:15) with him at the right and
 * the bat reaching left, because the game draws the ball arriving from that side: the bat's blade ends where the game
 * expects the ball to be met (`engine.ts`, `sweet`), so a frame that moves the blade moves that point too. Written as
 * WebP with transparency beside the game, a folder a side (`sprites/<side>/<pose>.webp`); `ROBOT_OUT` writes them
 * somewhere else instead. Re-run after any change to the robot or to a kit, look at every frame, and commit them together.
 */
const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(APP, '../..');
const ROBOT = path.join(APP, 'src/app/(public)/_landing/robot');
const PLAY = path.join(APP, 'src/app/(client)/_play');
const OUT = process.env.ROBOT_OUT ?? path.join(PLAY, 'sprites');
const only = (name: string): Set<string> | null => (process.env[name] ? new Set(process.env[name]!.split(',').map((s) => s.trim()).filter(Boolean)) : null);
const KITS = only('KITS');
const POSES = only('POSES');
const RENDER = { width: 2240, height: 1200 };
const SIZE = { width: 1400, height: 750 };
/** WebP quality: the frames are drawn at a phone's full width, so they keep their detail; each side's set is fetched alone. */
const QUALITY = 0.86;
/** The match ball's picture: square, as large as the rate card's. */
const BALL = 360;
const FRAME = 1 / 60;

/** A small seeded generator, so a frame is the same frame every time. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A settled robot, this long after a cue: its face is the one the site's robot makes for it. */
function after(cue: RobotCue, seconds: number): Pose {
  const robot = new RobotBehaviour({ direction: 'SELL_USDT', random: seeded(3), playful: false });
  const angles = () => ({ yaw: 0, pitch: -0.02 });
  let time = 0;
  let pose = REST_POSE;
  const run = (until: number) => {
    while (time < until - 1e-9) {
      time += FRAME;
      pose = robot.update({ time, dt: FRAME, focus: 'none', angles });
    }
  };
  run(3);
  robot.cue(cue, time);
  run(time + seconds);
  return pose;
}

const FACE = ['gazeX', 'gazeY', 'eyeOpen', 'eyeGain', 'smile', 'lid', 'lidTilt', 'squint', 'wink', 'wide', 'heart', 'star', 'blush', 'beat', 'dots', 'scan'] as const;
const face = (p: Pose): Partial<Pose> => Object.fromEntries(FACE.map((k) => [k, p[k]]));

const happy = after({ kind: 'engage' }, 0.95);
const worried = after({ kind: 'problem' }, 1.6);
const focused = after({ kind: 'mood', mood: 'focused' }, 2.5);
const still: Pose = { ...REST_POSE, waveSwing: 0 };
const up: Pose = { ...happy, waveLift: 1, waveSwing: 0 };

/** A pose, and how the bat is turned in the hand from where the kit holds it. */
interface Frame {
  readonly pose: Pose;
  readonly bat?: { readonly x?: number; readonly z?: number };
}
const FRAMES: Record<string, Frame> = {
  // Before an innings and after a plain one: the bat raised, as on the rate card.
  hello: { pose: up },
  // The stance, eyes on the ball; then the swing through it.
  ready: { pose: { ...still, ...face(focused), waveLift: 0.8, headYaw: -0.1, neckYaw: -0.04, headPitch: -0.07, torsoPitch: 0.03 }, bat: { x: 0.8, z: -0.8 } },
  swing: { pose: { ...still, ...face(focused), waveLift: 0.7, torsoPitch: 0.09, chestYaw: 0.16, headYaw: -0.12, headPitch: -0.12 }, bat: { x: 0.8, z: -0.4 } },
  // A six: both arms flung up, the head thrown back after the ball. On a run of boundaries, stars in his eyes.
  six: { pose: { ...up, cheer: 1, cheerPump: 0, headPitch: 0.2, neckPitch: 0.07, headYaw: 0.14, neckYaw: 0.05, headRoll: -0.05, torsoPitch: -0.04, smile: 1 } },
  fire: { pose: { ...up, cheer: 1, cheerPump: 0, headPitch: 0.24, neckPitch: 0.08, headYaw: 0.1, neckYaw: 0.04, headRoll: -0.06, torsoPitch: -0.05, smile: 1, star: 1, wide: 1 } },
  // A hundred: the bat held up to the crowd.
  ton: { pose: { ...up, headPitch: 0.12, headYaw: -0.08, smile: 1, heart: 1 }, bat: { x: -0.35 } },
  // A four: he watches it run to the rope.
  four: { pose: { ...up, headYaw: 0.3, neckYaw: 0.1, headPitch: 0.04, chestYaw: -0.1, smile: 1 }, bat: { x: -0.55 } },
  // Bowled: the bat down, the head with it.
  out: { pose: { ...still, ...face(worried), waveLift: 0.2, headPitch: -0.2, neckPitch: -0.07, torsoPitch: 0.05, headRoll: 0.06 } },
  // A scam left alone: the bat held high out of its way, the eyes after it as it goes by — and a little smug.
  leave: { pose: { ...still, ...face(happy), smile: 0.55, waveLift: 1, waveSwing: 0, headYaw: -0.3, neckYaw: -0.1, headPitch: -0.1, chestYaw: -0.08, torsoPitch: -0.03 }, bat: { x: -0.2 } },
  // A scam swung at: caught out — eyes wide, leaning back from what he touched.
  shock: { pose: { ...still, ...face(worried), wide: 1, waveLift: 0.45, headPitch: 0.1, neckPitch: 0.04, torsoPitch: -0.07, headRoll: -0.08, chestYaw: 0.06 } },
};

const root = mkdtempSync(path.join(tmpdir(), 'inrp2p-robot-batting-'));
writeFileSync(
  path.join(root, 'index.html'),
  `<!doctype html>
<html>
  <body style="margin:0;background:transparent">
    <script type="module">
      import { RobotScene } from '/@fs${path.join(ROBOT, 'scene.ts')}';
      import { MATCH_BALL, ballPicture, teamKit } from '/@fs${path.join(ROBOT, 'kit.ts')}';
      import { KITS, KIT_IDS, crestSvg } from '/@fs${path.join(PLAY, 'kits.ts')}';
      const frames = ${JSON.stringify(FRAMES)};
      const kits = (${JSON.stringify(KITS ? [...KITS] : null)} ?? KIT_IDS).filter((id) => id in KITS);
      const poses = ${JSON.stringify(POSES ? [...POSES] : null)};
      // The side's crest as pixels, for the helmet and the shirt.
      const crestOf = async (kit) => {
        const img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(crestSvg(kit, 512));
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 614;
        canvas.getContext('2d').drawImage(img, 0, 0, 512, 614);
        return canvas;
      };
      // The side's kit, with the bat turned in the hand for this frame.
      const dressed = (kit, crest, bat) => (parts) => {
        const worn = teamKit(kit, crest)(parts);
        const arm = parts.arms.find((a) => a.side === parts.waveSide).group;
        const held = arm.children[arm.children.length - 1];
        held.rotation.x += bat?.x ?? 0;
        held.rotation.z += bat?.z ?? 0;
        return worn;
      };
      const draw = ({ pose, bat }, kit, crest) =>
        new Promise((resolve) => {
          const canvas = document.createElement('canvas');
          canvas.style.cssText = 'display:block;width:${RENDER.width}px;height:${RENDER.height}px';
          document.body.replaceChildren(canvas);
          const scene = new RobotScene({
            canvas,
            scope: null,
            direction: 'SELL_USDT',
            still: true,
            pose,
            dress: dressed(kit, crest, bat),
            // Scaled down in the same task as the draw, while the drawing buffer is still intact.
            onFirstFrame: () => {
              const out = document.createElement('canvas');
              out.width = ${SIZE.width};
              out.height = ${SIZE.height};
              const ctx = out.getContext('2d');
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(canvas, 0, 0, ${SIZE.width}, ${SIZE.height});
              const still = out.toDataURL('image/webp', ${QUALITY});
              queueMicrotask(() => {
                scene.dispose();
                resolve(still);
              });
            },
          });
        });
      const stills = {};
      for (const id of kits) {
        const kit = KITS[id];
        const crest = await crestOf(kit);
        stills[id] = {};
        for (const [name, frame] of Object.entries(frames)) {
          if (poses && !poses.includes(name)) continue;
          stills[id][name] = await draw(frame, kit, crest);
        }
        window.done = (window.done ?? 0) + 1;
      }
      window.ball = ballPicture(${BALL}, MATCH_BALL);
      window.stills = stills;
    </script>
  </body>
</html>`,
);

const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0, host: '127.0.0.1', fs: { allow: [REPO, root] } } });
await server.listen();
const address = server.httpServer?.address();
if (!address || typeof address === 'string') throw new Error('vite did not report a port');

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: RENDER, deviceScaleFactor: 1 });
  const failures: string[] = [];
  page.on('pageerror', (e) => failures.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text());
  });
  await page.goto(`http://127.0.0.1:${address.port}/`);
  await page.waitForFunction(() => 'stills' in window, null, { timeout: 3_600_000, polling: 1000 });
  if (failures.length) throw new Error(`the robot did not render cleanly:\n${failures.join('\n')}`);
  const { stills, ball } = await page.evaluate(() => {
    const w = window as unknown as { stills: Record<string, Record<string, string>>; ball: string };
    return { stills: w.stills, ball: w.ball };
  });
  if (!ball.startsWith('data:image/webp;base64,')) throw new Error('no WebP for the ball');
  const balled = Buffer.from(ball.slice(ball.indexOf(',') + 1), 'base64');
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, 'ball.webp'), balled);
  console.log(`${path.relative(process.cwd(), path.join(OUT, 'ball.webp'))}  ${balled.length >> 10} KB`);
  for (const [side, set] of Object.entries(stills)) {
    const dir = path.join(OUT, side);
    mkdirSync(dir, { recursive: true });
    for (const [name, data] of Object.entries(set)) {
      if (!data.startsWith('data:image/webp;base64,')) throw new Error(`no WebP for ${side}/${name}`);
      const file = path.join(dir, `${name}.webp`);
      const bytes = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
      writeFileSync(file, bytes);
      console.log(`${path.relative(process.cwd(), file)}  ${bytes.length >> 10} KB`);
    }
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(root, { recursive: true, force: true });
}
