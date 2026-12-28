// =============================================================================
// office/robots.js — the furniture and the robots. Everything that repeats is an
// instanced part: one draw call each, however many agents there are.
// A robot sits at its own 0,0,0 facing -z; a pose is ten numbers it eases to.
// =============================================================================
import { BoxGeometry, Color, CylinderGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, Object3D, SphereGeometry, TorusGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HUES } from './plan.js';

const merge = (list) => { const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x))); list.forEach((x) => x.dispose()); return g; };
const box = (w, h, d, x = 0, y = 0, z = 0) => new BoxGeometry(w, h, d).translate(x, y, z);
const round = (w, h, d, r, x = 0, y = 0, z = 0) => new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z);
const cyl = (r1, r2, h, n, x = 0, y = 0, z = 0) => new CylinderGeometry(r1, r2, h, n).translate(x, y, z);

// ---- a desk ---------------------------------------------------------------------
// The screen stands right of the robot, so the robot never covers it.
export const SCREEN = { w: 1.5, h: 1.5 * 428 / 768, x: 0.3, y: 1.37, z: -0.17 };
export const PLATE_H = 1.5 * 112 / 768;
export const SEAT = { x: -0.42, z: 0.74 };
export const LAMP = { x: -0.72, y: 1.22, z: -0.22 };
export const furniture = () => ({
  top: round(1.8, 0.05, 0.8, 0.02, 0, 0.735, 0),
  frame: merge([box(0.05, 0.71, 0.66, -0.82, 0.355, 0), box(0.05, 0.71, 0.66, 0.82, 0.355, 0), box(1.6, 0.34, 0.03, 0, 0.5, -0.26),
    cyl(0.16, 0.18, 0.02, 20, SCREEN.x, 0.77, -0.24), box(0.07, 0.3, 0.04, SCREEN.x, 0.88, -0.24), box(0.52, 0.016, 0.16, SEAT.x + 0.02, 0.768, 0.2),
    cyl(0.05, 0.07, 0.02, 16, LAMP.x, 0.77, LAMP.z), cyl(0.012, 0.012, 0.4, 8, LAMP.x, 0.96, LAMP.z)]),
  shell: merge([round(SCREEN.w + 0.06, SCREEN.h + 0.06, 0.05, 0.02, SCREEN.x, SCREEN.y, SCREEN.z - 0.035),
    round(SCREEN.w + 0.06, PLATE_H + 0.03, 0.04, 0.015, SCREEN.x, SCREEN.y + SCREEN.h / 2 + PLATE_H / 2 + 0.07, SCREEN.z - 0.03)]),
  bulb: new SphereGeometry(0.075, 16, 12).translate(LAMP.x, LAMP.y, LAMP.z),
});

// ---- the robot's parts ------------------------------------------------------------
const PARTS = {
  // paint: shell (its own colour) · trim (darker) · dark (the visor) · light (by state)
  chair: ['chair', () => merge([cyl(0.24, 0.27, 0.03, 20, 0, 0.03, 0), cyl(0.03, 0.03, 0.36, 10, 0, 0.22, 0), round(0.5, 0.07, 0.48, 0.03, 0, 0.42, 0.02)])],
  chairBack: ['chair', () => round(0.46, 0.44, 0.06, 0.03, 0, 0.3, 0.05)],
  body: ['shell', () => round(0.44, 0.46, 0.33, 0.11, 0, 0.23, 0)],
  hips: ['trim', () => round(0.38, 0.12, 0.3, 0.05, 0, 0.02, 0)],
  arm: ['trim', () => merge([round(0.1, 0.32, 0.11, 0.048, 0, -0.13, 0), new SphereGeometry(0.066, 12, 10).translate(0, -0.32, 0)])],
  leg: ['trim', () => round(0.13, 0.32, 0.13, 0.05, 0, -0.13, 0)],
  foot: ['trim', () => merge([round(0.11, 0.3, 0.11, 0.045, 0, -0.13, 0), round(0.13, 0.07, 0.2, 0.03, 0, -0.27, -0.03)])],
  neck: ['trim', () => cyl(0.07, 0.08, 0.1, 14)],
  head0: ['shell', () => round(0.42, 0.31, 0.35, 0.11)],
  head1: ['shell', () => new SphereGeometry(0.215, 22, 16).scale(1.02, 0.86, 0.95)],
  head2: ['shell', () => round(0.5, 0.25, 0.33, 0.09)],
  visor: ['dark', () => round(0.32, 0.145, 0.08, 0.036, 0, 0, -0.147)],
  eye: ['light', () => new SphereGeometry(0.028, 12, 10)],
  top1: ['trim', () => cyl(0.011, 0.011, 0.15, 8, 0, 0.07, 0)],
  top2: ['trim', () => merge([cyl(0.01, 0.01, 0.14, 8, -0.09, 0.06, 0), cyl(0.01, 0.01, 0.14, 8, 0.09, 0.06, 0)])],
  top3: ['trim', () => new TorusGeometry(0.075, 0.014, 8, 24).translate(0, 0.07, 0)],
  tip: ['light', () => new SphereGeometry(0.03, 12, 10)],
  ear1: ['trim', () => merge([cyl(0.07, 0.07, 0.05, 18).rotateZ(Math.PI / 2).translate(-1, 0, 0), cyl(0.07, 0.07, 0.05, 18).rotateZ(Math.PI / 2).translate(1, 0, 0)])],
  ear2: ['trim', () => merge([round(0.035, 0.2, 0.09, 0.015, -1, 0.05, 0.02), round(0.035, 0.2, 0.09, 0.015, 1, 0.05, 0.02)])],
  mark1: ['trim', () => round(0.452, 0.06, 0.342, 0.028, 0, 0.17, 0)],
  mark2: ['trim', () => round(0.17, 0.12, 0.03, 0.013, 0, 0.27, -0.158)],
};
const HEAD_W = [0.21, 0.215, 0.25], HEAD_TOP = [0.15, 0.18, 0.12];

// ---- poses -------------------------------------------------------------------------
// turn: chair and all · lean: back · armL, armR: 0 down … π up · wide: right arm out
// headX: up · headY: aside · lid: eyes 1 open · stand: 0 seated 1 on its feet
const KEYS = ['turn', 'lean', 'armL', 'armR', 'wide', 'headX', 'headY', 'lid', 'stand'];
const POSES = {
  working: { turn: -0.12, lean: -0.05, armL: 1.12, armR: 1.12, wide: 0, headX: -0.06, headY: -0.3, lid: 1, stand: 0 },
  thinking: { turn: -0.55, lean: 0.24, armL: 0.55, armR: 2.25, wide: -0.42, headX: 0.2, headY: -0.12, lid: 0.8, stand: 0 },
  waiting: { turn: Math.PI - 0.32, lean: 0.03, armL: 0.45, armR: Math.PI - 0.12, wide: 0.16, headX: 0.12, headY: 0, lid: 1.15, stand: 0 },
  idle: { turn: 1.15, lean: 0.2, armL: 0.35, armR: 0.35, wide: 0.05, headX: -0.24, headY: 0.18, lid: 0.22, stand: 0 },
  walking: { turn: 0, lean: 0, armL: 0, armR: 0, wide: 0.04, headX: 0, headY: 0, lid: 1, stand: 1 },
};
export const poseOf = (state) => POSES[state] || POSES.idle;
// Eases `pose` towards `to`; true while it still has some way to go.
export function ease(pose, to, dt) {
  const k = dt >= 1 ? 1 : 1 - Math.exp(-dt * 6);
  let far = false;
  for (const n of KEYS) { const d = to[n] - pose[n]; if (Math.abs(d) > 0.004) { pose[n] += d * k; far = far || Math.abs(d) > 0.02; } else pose[n] = to[n]; }
  return far;
}
export const copyPose = (p) => ({ ...p });

const M = Array.from({ length: 6 }, () => new Matrix4()), O = new Object3D(), W = new Matrix4();
O.rotation.order = 'YXZ';
function at(out, parent, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  O.position.set(x, y, z); O.rotation.set(rx, ry, rz); O.scale.set(sx, sy, sz); O.updateMatrix();
  return parent ? out.multiplyMatrices(parent, O.matrix) : out.copy(O.matrix);
}

// Instances of one part; grows as needed.
export class Pool {
  constructor(scene, geometry, material, order = 0) { this.scene = scene; this.geometry = geometry; this.material = material; this.order = order; this.n = 0; this.cap = 0; this.mesh = null; this.grow(32); }
  grow(cap) {
    const old = this.mesh;
    this.mesh = new InstancedMesh(this.geometry, this.material, cap);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.renderOrder = this.order; this.mesh.count = 0;
    this.cap = cap; this.scene.add(this.mesh);
    if (old) {
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      if (old.instanceColor) { this.mesh.setColorAt(0, new Color()); this.mesh.instanceColor.array.set(old.instanceColor.array); }
      this.scene.remove(old); old.dispose();
    }
  }
  begin() { this.n = 0; }
  add(matrix, color) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    this.mesh.setMatrixAt(this.n, matrix);
    if (color) this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
  dispose() { this.scene.remove(this.mesh); this.mesh.dispose(); this.geometry.dispose(); }
}

export class Robots {
  constructor(scene, mats) {
    this.pools = {};
    for (const [name, [paint, make]] of Object.entries(PARTS)) this.pools[name] = new Pool(scene, make(), mats[paint]);
  }
  // Shell colours: the theme's own grey, turned to seven soft hues. Quiet enough
  // never to read as a state or a source.
  setPalette(p) {
    const hsl = {}; p.c['text-3'].getHSL(hsl);
    this.shell = []; this.trim = [];
    for (let h = 0; h < HUES; h++) for (let t = 0; t < 3; t++) {
      const l = (p.dark ? 0.5 : 0.64) + (t - 1) * 0.09;
      this.shell.push(new Color().setHSL((hsl.h + h / HUES) % 1, 0.16, l));
      this.trim.push(new Color().setHSL((hsl.h + h / HUES) % 1, 0.14, l * 0.6));
    }
    this.dark = p.dark ? p.c.bg : p.c.text;
  }
  begin() { for (const p of Object.values(this.pools)) p.begin(); }
  end() { for (const p of Object.values(this.pools)) p.end(); }
  dispose() { for (const p of Object.values(this.pools)) p.dispose(); }

  // One robot. `base` its place, `t` the beat for its small movements (null =
  // still), `light` its state's colour, `sit` whether it brings a chair.
  draw(base, look, pose, state, t, light, sit) {
    const P = this.pools, shell = this.shell[look.hue * 3 + look.tone], trim = this.trim[look.hue * 3 + look.tone];
    let { lean, armL, armR, wide, headX, headY, lid } = pose;
    const s = pose.stand;
    if (t !== null) {
      const b = t + look.beat * 40;
      if (state === 'working') { armL += Math.sin(b * 9) * 0.07; armR += Math.sin(b * 9 + 2.4) * 0.07; headY += Math.sin(b * 0.7) * 0.1; }
      else if (state === 'thinking') { headX += Math.sin(b * 0.9) * 0.07; headY += Math.sin(b * 0.55) * 0.16; }
      else if (state === 'waiting') { wide += Math.sin(b * 3.2) * 0.2; headY += Math.sin(b * 0.8) * 0.08; }
      else if (state === 'walking') { armL += Math.sin(b * 9) * 0.5; armR -= Math.sin(b * 9) * 0.5; }
      if (state !== 'idle' && b % 4.6 < 0.13) lid = 0.1;
    }
    const root = at(M[0], base, 0, 0, 0, 0, pose.turn), hip = 0.5 + s * 0.12;
    if (sit) { P.chair.add(root); P.chairBack.add(at(W, root, 0, 0.46, 0.24, lean * 0.8)); }
    const torso = at(M[1], root, 0, hip, 0, lean);
    P.body.add(torso, shell); P.hips.add(torso, trim);
    if (look.mark) P['mark' + look.mark].add(torso, trim);
    P.neck.add(at(W, torso, 0, 0.49, 0), trim);
    P.arm.add(at(W, torso, -0.275, 0.4, 0, armL - lean, 0, -0.06), trim);
    P.arm.add(at(W, torso, 0.275, 0.4, 0, armR - lean, 0, wide), trim);
    const thigh = (1 - s) * 1.4, step = t !== null && state === 'walking' ? Math.sin((t + look.beat * 40) * 9) * 0.45 : 0;
    for (const side of [-1, 1]) {
      const a = thigh + step * side;
      P.leg.add(at(W, root, side * 0.11, hip, -0.04, a), trim);
      P.foot.add(at(W, root, side * 0.11, hip - Math.cos(a) * 0.29, -0.04 - Math.sin(a) * 0.29, s ? Math.min(0, a) : 0), trim);
    }
    const head = at(M[2], torso, 0, 0.53 + HEAD_TOP[look.head] * 0.95, 0, headX - lean, headY);
    P['head' + look.head].add(head, shell); P.visor.add(head, this.dark);
    for (const side of [-1, 1]) P.eye.add(at(W, head, side * 0.072, 0, -0.182, 0, 0, 0, 1, lid, 0.6), light);
    if (look.ears) P['ear' + look.ears].add(at(W, head, 0, 0, 0, 0, 0, 0, HEAD_W[look.head], 1, 1), trim);
    const y = HEAD_TOP[look.head];
    if (look.top) P['top' + look.top].add(at(W, head, 0, y, 0.02), trim);
    if (look.top === 1) P.tip.add(at(W, head, 0, y + 0.155, 0.02), light);
    else if (look.top === 2) for (const side of [-1, 1]) P.tip.add(at(W, head, side * 0.09, y + 0.14, 0.02, 0, 0, 0, 0.75), light);
    else P.tip.add(at(W, head, 0, y + 0.005, 0.02, 0, 0, 0, 1.15, 0.6, 1.15), light);
  }
}
