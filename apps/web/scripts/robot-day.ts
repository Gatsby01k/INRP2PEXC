import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { type Pose, REST_POSE, RobotBehaviour } from '../src/app/(public)/_landing/robot/behaviour.ts';

/**
 * Renders Bhai for the rate of the day (`scripts/rate-card.ts`), twice from one place: as he is, his hand up
 * (`robot-day.webp`), and on a match day — the cricket helmet on, the bat raised (`robot-cricket.webp`, `robot/kit.ts`).
 *
 *   pnpm --filter @inrp2p/web robot:day
 *
 * The same robot, the same scene and light as every other still, at the top of his wave — which, with a bat in that
 * hand, is a batter raising it. Drawn wider than the others (4:3), so the bat has room beside the head, and larger: a
 * card shows him at twice the size a page does. Written as WebP with transparency next to the landing's stills;
 * `ROBOT_OUT` writes them somewhere else instead. Re-run after any change to the robot or to the kit, and commit both.
 */
const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(APP, '../..');
const ROBOT = path.join(APP, 'src/app/(public)/_landing/robot');
const OUT = process.env.ROBOT_OUT ?? path.join(ROBOT, 'stills');
const RENDER = { width: 1600, height: 1200 };
const SIZE = { width: 1200, height: 900 };
/** The ball's picture, square. */
const BALL = 360;
const FRAME = 1 / 60;

/** A small seeded generator, so the still is the same still every time. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The top of the wave a settled robot gives a visitor: the arm up, the eyes smiling. */
function raised(): Pose {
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
  robot.cue({ kind: 'engage' }, time);
  run(time + 0.95);
  // Held still at the top: the hand's own to-and-fro is taken out, so the bat stands where the kit put it.
  return { ...pose, waveLift: 1, waveSwing: 0 };
}

/**
 * A six: both arms flung up, the bat in one of them, the head thrown back after the ball. The same settled robot, a
 * moment later.
 */
function six(): Pose {
  return { ...raised(), cheer: 1, cheerPump: 0, headPitch: 0.2, neckPitch: 0.07, headYaw: 0.14, neckYaw: 0.05, headRoll: -0.05, torsoPitch: -0.04, smile: 1 };
}

const root = mkdtempSync(path.join(tmpdir(), 'inrp2p-robot-day-'));
writeFileSync(
  path.join(root, 'index.html'),
  `<!doctype html>
<html>
  <body style="margin:0;background:transparent">
    <script type="module">
      import { RobotScene } from '/@fs${path.join(ROBOT, 'scene.ts')}';
      import { ballPicture, cricketKit } from '/@fs${path.join(ROBOT, 'kit.ts')}';
      const draw = (dress, pose) =>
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
            dress,
            // Scaled down in the same task as the draw, while the drawing buffer is still intact.
            onFirstFrame: () => {
              const out = document.createElement('canvas');
              out.width = ${SIZE.width};
              out.height = ${SIZE.height};
              const ctx = out.getContext('2d');
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(canvas, 0, 0, ${SIZE.width}, ${SIZE.height});
              const still = out.toDataURL('image/webp', 0.92);
              queueMicrotask(() => {
                scene.dispose();
                resolve(still);
              });
            },
          });
        });
      const raised = ${JSON.stringify(raised())};
      const day = await draw(undefined, raised);
      const cricket = await draw(cricketKit, raised);
      const six = await draw(cricketKit, ${JSON.stringify(six())});
      window.stills = { 'robot-day': day, 'robot-cricket': cricket, 'robot-six': six, 'cricket-ball': ballPicture(${BALL}) };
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
  await page.waitForFunction(() => 'stills' in window, null, { timeout: 480_000 });
  if (failures.length) throw new Error(`the robot did not render cleanly:\n${failures.join('\n')}`);
  const stills = await page.evaluate(() => (window as unknown as { stills: Record<string, string> }).stills);
  mkdirSync(OUT, { recursive: true });
  for (const [name, data] of Object.entries(stills)) {
    if (!data.startsWith('data:image/webp;base64,')) throw new Error(`no WebP for ${name}`);
    const file = path.join(OUT, `${name}.webp`);
    const bytes = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    writeFileSync(file, bytes);
    console.log(`${path.relative(process.cwd(), file)}  ${bytes.length >> 10} KB`);
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(root, { recursive: true, force: true });
}
