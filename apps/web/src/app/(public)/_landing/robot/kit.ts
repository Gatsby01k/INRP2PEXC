import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, type Material, Mesh,
  MeshPhysicalMaterial, NeutralToneMapping, PerspectiveCamera, Raycaster, SRGBColorSpace, Scene, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, WebGLRenderer,
} from 'three';
import type { Dress } from './figure.ts';
import type { Superquadric } from './geometry.ts';
import { graphiteMaterial, orangeMaterial } from './materials.ts';
import { studio } from './studio.ts';

/**
 * Match day: Bhai in a cricket helmet, raising his bat. Worn only on the days India plays, and only in pictures drawn
 * for those days (the rate of the day) — the site's robot is never dressed (`figure.ts` `Dress`).
 *
 * It is a costume on the same figure, sized to it: the helmet is a shell over the crown that clears the headband and
 * stops above the ear cups, with a peak over the visor and a two-bar grille under the eyes that ends in the cups; the
 * antenna comes up through it. The face stays the face. The bat is in the hand that waves, so a wave is the bat raised.
 */

/** India's blue, as an enamel; the grille's steel; a bat's willow. */
const BLUE = '#1f55c4';
const STEEL = '#d9dde4';
const WILLOW = '#ecdcb9';

/** The helmet's shell: the head's own kind of shape, rounder and a size up — over the headband, inside the antenna's tip. */
const HELMET: Superquadric = { a: 0.935, b: 0.83, c: 0.785, p: 2.7, q: 2.8 };
/** Where the shell stops, by where it faces: above the visor in front, above the ear cups at the sides, the nape behind. */
const RIM = { front: 0.435, side: 0.31, back: 0.02 } as const;

const pw = (v: number, e: number): number => Math.abs(v) ** e;
const rimY = (sin: number): number => {
  const f = Math.max(sin, 0);
  const k = Math.max(-sin, 0);
  return RIM.side + (RIM.front - RIM.side) * f * f + (RIM.back - RIM.side) * k * k;
};
/** How much of its plan the shell has left at height y. */
const planAt = (y: number): number => Math.max(0, 1 - pw(y / HELMET.b, HELMET.q)) ** (1 / HELMET.q);
/** A point of the shell: around by `phi` (a quarter turn is the front), at height y. */
function shellPoint(phi: number, y: number): Vector3 {
  const s = planAt(y);
  const c = Math.cos(phi);
  const n = Math.sin(phi);
  return new Vector3(HELMET.a * s * Math.sign(c) * pw(c, 2 / HELMET.p), y, HELMET.c * s * Math.sign(n) * pw(n, 2 / HELMET.p));
}
/** The shell's front at (x, y), or its side where x is past it. */
function shellFrontZ(x: number, y: number): number {
  const rest = planAt(y) ** HELMET.p - pw(x / HELMET.a, HELMET.p);
  return rest > 0 ? HELMET.c * rest ** (1 / HELMET.p) : 0;
}

/** The shell from its rim to its crown, with the surface's own normals. */
function shellGeometry(around = 160, rings = 48): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const { a, b, c, p, q } = HELMET;
  for (let j = 0; j <= rings; j++) {
    // Rings crowd towards the crown, where the shell turns over.
    const v = 1 - (1 - j / rings) ** 1.6;
    for (let i = 0; i <= around; i++) {
      const phi = (i / around) * Math.PI * 2;
      const y0 = rimY(Math.sin(phi));
      const at = shellPoint(phi, y0 + (b - y0) * v);
      positions.push(at.x, at.y, at.z);
      const u = pw(at.x / a, p) + pw(at.z / c, p);
      const k = u > 0 ? u ** (q / p - 1) : 0;
      const n = new Vector3((k * pw(at.x / a, p - 1) * Math.sign(at.x)) / a, (pw(at.y / b, q - 1) * Math.sign(at.y)) / b, (k * pw(at.z / c, p - 1) * Math.sign(at.z)) / c);
      if (n.lengthSq() < 1e-12) n.set(0, 1, 0);
      n.normalize();
      normals.push(n.x, n.y, n.z);
    }
  }
  const row = around + 1;
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < around; i++) {
      const p0 = j * row + i;
      indices.push(p0, p0 + row, p0 + 1, p0 + 1, p0 + row, p0 + row + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  g.setIndex(indices);
  return g;
}

/** The shell's edge, rolled: a bead along the rim, so the shell has a thickness where it ends. */
function rimGeometry(samples = 240): BufferGeometry {
  const points: Vector3[] = [];
  for (let i = 0; i < samples; i++) {
    const phi = (i / samples) * Math.PI * 2;
    points.push(shellPoint(phi, rimY(Math.sin(phi))));
  }
  return new TubeGeometry(new CatmullRomCurve3(points, true, 'centripetal'), samples * 2, 0.024, 14, true);
}

/** The peak: a short plate out from the shell's front, its back edge the shell's own curve. */
function peakGeometry(y: number, halfWidth: number, depth: number): BufferGeometry {
  const steps = 48;
  const back = (x: number) => shellFrontZ(x, y) - 0.03;
  const front = (x: number) => back(x) + depth * Math.max(0, 1 - pw(x / halfWidth, 2.4)) ** 0.7;
  const shape = new Shape();
  shape.moveTo(-halfWidth, back(-halfWidth));
  for (let i = 1; i <= steps; i++) {
    const x = -halfWidth + (2 * halfWidth * i) / steps;
    shape.lineTo(x, front(x));
  }
  for (let i = steps - 1; i >= 0; i--) {
    const x = -halfWidth + (2 * halfWidth * i) / steps;
    shape.lineTo(x, back(x));
  }
  return new ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 5, curveSegments: 1 });
}

/** One bar of the grille: out of an ear cup, round the front of the face under the eyes, into the other cup. */
function barCurve(sideY: number, frontY: number): CatmullRomCurve3 {
  const points: Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const phi = (i / 48) * Math.PI;
    const n = Math.sin(phi);
    points.push(new Vector3(0.9 * Math.cos(phi), sideY + (frontY - sideY) * n ** 0.9, 0.86 * n ** 0.85));
  }
  return new CatmullRomCurve3(points, false, 'centripetal');
}

/** A bat's blade, face-on: shoulders up to the handle, a round toe. */
function bladeShape(halfWidth: number, from: number, to: number): Shape {
  const shape = new Shape();
  const neck = 0.044;
  shape.moveTo(-neck, from);
  shape.bezierCurveTo(-neck, from + 0.07, -halfWidth, from + 0.05, -halfWidth, from + 0.16);
  shape.lineTo(-halfWidth, to - 0.1);
  shape.bezierCurveTo(-halfWidth, to - 0.02, -halfWidth * 0.55, to, 0, to);
  shape.bezierCurveTo(halfWidth * 0.55, to, halfWidth, to - 0.02, halfWidth, to - 0.1);
  shape.lineTo(halfWidth, from + 0.16);
  shape.bezierCurveTo(halfWidth, from + 0.05, neck, from + 0.07, neck, from);
  shape.closePath();
  return shape;
}

/**
 * How the bat sits in the waving hand, in the arm's own frame: behind the hand, so the hand is seen holding it, and
 * turned so that at the top of a wave the blade stands up beside the head, leaning a little out.
 */
const BAT = { x: -0.01, y: -0.78, z: -0.17, turn: 2.76, lean: 0.1 } as const;

export const cricketKit: Dress = (parts) => kitted(parts, BLUE, null);

/** A side's colours (`_play/kits.ts`): the shirt and helmet, and the trim. */
export interface TeamColours {
  readonly primary: string;
  readonly secondary: string;
  /** The helmet, where a side's is not its shirt's colour: what tells two sides in the same shirt apart. */
  readonly helmet?: string | undefined;
}

/**
 * Bhai batting for a side in SuperCricket: the same helmet and bat, the helmet in the side's colour with its crest on
 * the front over the peak, and its shirt — the torso and both arms in the side's colour, the collar in its trim, the crest
 * on the left of the chest. The chest mark stays where it is, over the shirt, as a shirt's sponsor does. `crest` is the
 * crest as a picture, drawn by whoever asks (it is an SVG the page turns into pixels before the robot is built).
 */
export function teamKit(team: TeamColours, crest: HTMLCanvasElement): Dress {
  return (parts) => kitted(parts, team.helmet ?? team.primary, { team, crest });
}

/** A patch of a surface: a grid laid on the mesh where rays from in front of it meet it, lifted a hair off it. */
function laidOn(target: Mesh, centre: { x: number; y: number }, size: { w: number; h: number }, lift = 0.004, nx = 14, ny = 16): BufferGeometry {
  target.updateWorldMatrix(true, false);
  const toWorld = target.matrixWorld;
  const toLocal = toWorld.clone().invert();
  const ray = new Raycaster();
  const down = new Vector3(0, 0, -1).transformDirection(toWorld);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = centre.x + (i / nx - 0.5) * size.w;
      const y = centre.y + (j / ny - 0.5) * size.h;
      ray.set(new Vector3(x, y, 6).applyMatrix4(toWorld), down);
      const hit = ray.intersectObject(target, false)[0];
      const at = hit ? hit.point.clone().applyMatrix4(toLocal) : new Vector3(x, y, 0);
      const normal = hit?.face ? hit.face.normal.clone() : new Vector3(0, 0, 1);
      at.addScaledVector(normal, lift);
      positions.push(at.x, at.y, at.z);
      uvs.push(i / nx, j / ny);
    }
  }
  const row = nx + 1;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * row + i;
      indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function kitted({ skull, arms, waveSide, body, collar }: Parameters<Dress>[0], helmetColour: string, side: { team: TeamColours; crest: HTMLCanvasElement } | null): ReturnType<Dress> {
  const blue = new MeshPhysicalMaterial({ color: helmetColour, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, side: DoubleSide });
  const steel = new MeshPhysicalMaterial({ color: STEEL, roughness: 0.26, metalness: 1 });
  const willow = new MeshPhysicalMaterial({ color: WILLOW, roughness: 0.62, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const graphite = graphiteMaterial();
  const orange = orangeMaterial();
  const materials: Material[] = [blue, steel, willow, graphite, orange];
  const geometries: BufferGeometry[] = [];
  const mesh = (geometry: BufferGeometry, material: Material, shadows = true): Mesh => {
    geometries.push(geometry);
    const m = new Mesh(geometry, material);
    m.castShadow = shadows;
    m.receiveShadow = shadows;
    return m;
  };

  // The helmet, in the head's frame.
  const helmet = new Group();
  helmet.add(mesh(shellGeometry(), blue), mesh(rimGeometry(), blue));
  const peak = new Group();
  const peakAt = RIM.front - 0.01;
  const z0 = shellFrontZ(0, peakAt);
  peak.position.set(0, peakAt + 0.02, z0);
  peak.rotation.x = 0.3;
  const plate = mesh(peakGeometry(peakAt, 0.6, 0.22), blue);
  plate.rotation.x = Math.PI / 2;
  plate.position.set(0, 0, -z0);
  peak.add(plate);
  helmet.add(peak);
  // The grille: two bars under the eyes, and a short strut either side holding them apart.
  const upper = barCurve(-0.1, -0.27);
  const lower = barCurve(-0.16, -0.43);
  helmet.add(mesh(new TubeGeometry(upper, 120, 0.017, 14, false), steel, false), mesh(new TubeGeometry(lower, 120, 0.017, 14, false), steel, false));
  for (const t of [0.3, 0.7]) {
    const top = upper.getPoint(t);
    const foot = lower.getPoint(t);
    const strut = mesh(new CylinderGeometry(0.013, 0.013, top.distanceTo(foot), 12), steel, false);
    strut.position.copy(top).add(foot).multiplyScalar(0.5);
    strut.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), top.clone().sub(foot).normalize());
    helmet.add(strut);
  }
  skull.add(helmet);

  // The bat, in its own frame: the grip at the origin, the blade up its +y.
  const bat = new Group();
  const handle = mesh(new CylinderGeometry(0.04, 0.043, 0.58, 28), orange);
  handle.position.y = 0.02;
  const cap = mesh(new CylinderGeometry(0.05, 0.05, 0.04, 28), graphite);
  cap.position.y = -0.28;
  const blade = mesh(new ExtrudeGeometry(bladeShape(0.17, 0.28, 1.52), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 5, curveSegments: 24 }), willow);
  blade.position.z = -0.025;
  // The spine down its back.
  const spine = mesh(new ExtrudeGeometry(bladeShape(0.066, 0.5, 1.42), { depth: 0.036, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 5, curveSegments: 16 }), willow);
  spine.position.z = -0.085;
  // The maker's bands across the face, in the brand's orange.
  const bands = [0.6, 0.69].map((y) => {
    const band = mesh(new BoxGeometry(0.346, 0.046, 0.09), orange, false);
    band.position.set(0, y, 0);
    return band;
  });
  bat.add(handle, cap, blade, spine, ...bands);
  bat.position.set(BAT.x * -waveSide, BAT.y, BAT.z);
  bat.rotation.set(BAT.lean, 0, BAT.turn * -waveSide);
  arms.find((arm) => arm.side === waveSide)?.group.add(bat);

  // A side's shirt and crests. What the figure's own parts wore is put back when the kit comes off.
  const restore: (() => void)[] = [];
  if (side) {
    const { team, crest } = side;
    const picture = new CanvasTexture(crest);
    picture.colorSpace = SRGBColorSpace;
    picture.anisotropy = 8;
    const badge = new MeshPhysicalMaterial({ map: picture, transparent: true, alphaTest: 0.4, roughness: 0.42, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2, polygonOffset: true, polygonOffsetFactor: -2 });
    const shirt = new MeshPhysicalMaterial({ color: team.primary, roughness: 0.58, metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.5, sheen: 0.7, sheenRoughness: 0.5, sheenColor: new Color(team.primary).lerp(new Color('#ffffff'), 0.45) });
    const trim = new MeshPhysicalMaterial({ color: team.secondary, roughness: 0.45, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    materials.push(badge, shirt, trim);
    restore.push(() => picture.dispose());

    // The crest on the helmet's front, over the peak: laid on the shell's own curve.
    const crestH = 0.25;
    const crestW = crestH / 1.2;
    const y0 = RIM.front + 0.075;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const nx = 12;
    const ny = 14;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = (i / nx - 0.5) * crestW;
        const y = y0 + (j / ny) * crestH;
        positions.push(x, y, shellFrontZ(x, y) + 0.006);
        uvs.push(i / nx, j / ny);
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        indices.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
      }
    }
    const front = new BufferGeometry();
    front.setAttribute('position', new Float32BufferAttribute(positions, 3));
    front.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    front.setIndex(indices);
    front.computeVertexNormals();
    helmet.add(mesh(front, badge, false));

    // The shirt: the torso and the arms in the side's colour, the collar in its trim.
    const worn = { body: body.material, collar: collar.material, limbs: arms.map((a) => a.limb.material) };
    body.material = shirt;
    collar.material = trim;
    for (const a of arms) a.limb.material = shirt;
    restore.push(() => {
      body.material = worn.body;
      collar.material = worn.collar;
      arms.forEach((a, k) => {
        const was = worn.limbs[k];
        if (was) a.limb.material = was;
      });
    });

    // The crest on the left of the chest — the wearer's left — beside the mark.
    const chest = laidOn(body, { x: 0.34, y: 0.4 }, { w: 0.17, h: 0.204 });
    body.add(mesh(chest, badge, false));
  }

  return {
    dispose() {
      for (const undo of restore) undo();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/** A ball's leather and its thread. */
export interface BallColours {
  readonly leather: string;
  readonly thread: string;
}

/** The brand's ball, on the rate card and the landing: orange leather, cream thread. */
export const BRAND_BALL: BallColours = { leather: '#f04e23', thread: '#f6eede' };
/** SuperCricket's match ball: white leather and a dark seam, a T20 ball under lights — so a red one is the scam. */
export const MATCH_BALL: BallColours = { leather: '#f4f2ec', thread: '#26272c' };

/**
 * The ball Bhai hits: a cricket ball in the brand's orange — leather, the seam round its middle, two rows of stitches
 * either side of it. Radius one, the seam about its z axis.
 */
export function cricketBall(colours: BallColours = BRAND_BALL): { readonly group: Group; dispose(): void } {
  const leather = new MeshPhysicalMaterial({ color: colours.leather, roughness: 0.4, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.28 });
  const thread = new MeshPhysicalMaterial({ color: colours.thread, roughness: 0.7, metalness: 0 });
  const geometries: BufferGeometry[] = [new SphereGeometry(1, 96, 64), new TorusGeometry(1.004, 0.03, 12, 128), new BoxGeometry(0.085, 0.022, 0.03)];
  const [sphere, seam, stitch] = geometries as [BufferGeometry, BufferGeometry, BufferGeometry];
  const group = new Group();
  group.add(new Mesh(sphere, leather), new Mesh(seam, thread));
  const centre = new Vector3();
  for (const z of [-0.2, -0.105, 0.105, 0.2]) {
    const around = Math.sqrt(1 - z * z) * 1.006;
    for (let i = 0; i < 56; i++) {
      const at = (i / 56) * Math.PI * 2;
      const one = new Mesh(stitch, thread);
      one.position.set(Math.cos(at) * around, Math.sin(at) * around, z);
      // Flat on the leather, across the seam's line, each row slanted the way its neighbour is not.
      one.lookAt(centre);
      one.rotateZ(Math.PI / 2 + (Math.abs(z) > 0.15 ? 0.5 : -0.5) * Math.sign(z));
      group.add(one);
    }
  }
  return {
    group,
    dispose() {
      for (const g of geometries) g.dispose();
      leather.dispose();
      thread.dispose();
    },
  };
}

/** The ball's own picture, under the robot's lights (`studio.ts`), on nothing: a square WebP as a data URL. */
export function ballPicture(size: number, colours: BallColours = BRAND_BALL): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  const light = studio(renderer);
  const scene = new Scene();
  scene.environment = light.environment;
  scene.environmentIntensity = 0.85;
  const ball = cricketBall(colours);
  // The seam shown a third turned and tipped, as a ball spinning away is seen.
  ball.group.rotation.set(1.02, 0.5, -0.5);
  scene.add(...light.lights, ball.group);
  const camera = new PerspectiveCamera(22, 1, 0.1, 40);
  camera.position.set(0, 0, 6.4);
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
  const picture = canvas.toDataURL('image/webp', 0.95);
  ball.dispose();
  light.dispose();
  renderer.dispose();
  return picture;
}
