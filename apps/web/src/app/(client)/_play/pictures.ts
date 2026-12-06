import ball from '../../(public)/_landing/robot/stills/cricket-ball.webp';
import type { Pictures } from './engine.ts';
import fire from './sprites/fire.webp';
import four from './sprites/four.webp';
import hello from './sprites/hello.webp';
import out from './sprites/out.webp';
import ready from './sprites/ready.webp';
import six from './sprites/six.webp';
import swing from './sprites/swing.webp';
import ton from './sprites/ton.webp';

/**
 * The game's pictures: Bhai's own figure in the cricket kit, one frame a pose (`pnpm robot:batting`), and the ball the
 * rate card already carries. They are addresses only — nothing is fetched until a game is opened.
 */
export const PICTURES: Pictures = {
  poses: { hello: hello.src, ready: ready.src, swing: swing.src, six: six.src, four: four.src, out: out.src, fire: fire.src, ton: ton.src },
  ball: ball.src,
  ballFill: 1.24,
};
