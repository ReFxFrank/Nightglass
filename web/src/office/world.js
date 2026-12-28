// =============================================================================
// office/world.js — the 3D office, without React. Office.jsx hands it the live
// agents as plain strings (show) and it draws them; it never fetches anything.
//   loop     draws only when something moved. Small movements (typing, a raised
//            hand) run at AMBIENT_FPS; nothing at all while the tab is hidden or
//            `still` is set (reduced motion, lite graphics)
//   camera   overview = an orbit around a point on the floor; walk = eye height,
//            with walls and desks in the way. Both are x, y, z, yaw, pitch
//   dispose  frees every buffer and texture and gives the WebGL context back
// =============================================================================
import {
  AmbientLight, Box3, BoxGeometry, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { arrange, loadPlan, look, measure, savePlan } from './plan.js';
import { BOARD, DESK_TEX, SIGN_PX, WALL, canvasTexture, floorTexture, fontsReady, glowTexture, markTexture, paintBoard, paintDesk, paintSign, readPalette, wallTexture } from './paint.js';
import { PLATE_H, Pool, Robots, SCREEN, SEAT, copyPose, ease, furniture, poseOf } from './robots.js';

const AMBIENT_FPS = 12;
const MAX_PIXELS = 5.2e6, MAX_RATIO = 2; // a 4K window is drawn at about 3040 x 1710
const SLOW_MS = 26; // frames slower than this for a while: fewer pixels
const EYE = 1.62, WALK = 3.1, RUN = 6.2, TURN = 1.9, BODY = 0.28;
// A desk whose agent has left: its plate and screen go blank at once, so that no
// name outlives its agent (Stream-safe may be switched on while it walks out).
const BLANK = { name: '', sub: '', state: 'idle', word: '', line: '', foot: '', late: false };
const PITCH = [0.3, 1.45], YAW = 1.25;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const turnTo = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class World {
  // on: { pick(id), board(), hover(id), aim(id), view(name), locked(bool), lost() }
  constructor(host, on, { still, insets }) {
    this.on = on; this.host = host; this.still = still; this.insets = insets;
    const canvas = this.canvas = document.createElement('canvas');
    // Throws where WebGL is missing or blocked: Office.jsx says so.
    this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', 'The office. The list of agents beside it has the same agents as buttons.');
    host.appendChild(canvas);
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(42, 1, 0.1, 260); this.camera.rotation.order = 'YXZ';
    this.view = 'overview';
    this.pose = { x: 0, y: 20, z: 30, yaw: 0, pitch: -0.7 };
    this.orbit = { x: 0, z: 0, yaw: 0.32, pitch: 0.82, dist: 30 };
    this.tween = null; this.keys = new Set(); this.touched = false;
    // Room names over the overview, as text: sharp at any distance. They sit in
    // the canvas's box, so they are hidden together with it.
    this.tagBox = document.createElement('div'); this.tagBox.className = 'of-tags'; this.tagBox.setAttribute('aria-hidden', 'true'); host.appendChild(this.tagBox);
    this.boardTag = document.createElement('b'); this.boardTag.hidden = true; this.tagBox.appendChild(this.boardTag);
    this.plan = loadPlan(); this.geo = null; this.bots = new Map(); this.signs = new Map();
    this.selected = null; this.hovered = null; this.aimed = null; this.first = true;
    this.time = 0; this.last = 0; this.ratio = 1; this.slow = 0; this.frames = 0; this.dirty = true;
    this.raf = 0; this.timer = 0; this.dead = false;
    this.aniso = Math.min(8, this.gl.capabilities.getMaxAnisotropy());

    const lam = () => new MeshLambertMaterial(), flat = (o) => new MeshBasicMaterial({ toneMapped: false, ...o });
    this.mats = {
      shell: lam(), trim: lam(), dark: lam(), light: flat(), chair: lam(), top: lam(), frame: lam(), case: lam(), bulb: flat(),
      glow: flat({ transparent: true, depthWrite: false }), shade: flat({ transparent: true, depthWrite: false }), ring: flat(),
      floor: lam(), wall: lam(), ceiling: flat(), carpet: lam(), edge: flat(), bar: flat(),
      glass: flat({ transparent: true, depthWrite: false, side: DoubleSide }), rail: lam(), mark: flat({ transparent: true }), board: flat(), sign: null,
    };
    this.board = null; this.boardTex = canvasTexture(...BOARD.px, this.aniso); this.mats.board.map = this.boardTex;
    this.glowTex = glowTexture(); this.mats.glow.map = this.mats.shade.map = this.glowTex;
    this.sky = new HemisphereLight(); this.sun = new DirectionalLight(); this.fill = new AmbientLight();
    this.sun.position.set(-7, 14, 9); this.scene.add(this.sky, this.sun, this.fill);
    const f = furniture(), decal = (w, d, x, z, y) => new PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z);
    const frame = (w, d, t) => mergeGeometries([[w, t, 0, d / 2], [w, t, 0, -d / 2], [t, d, w / 2, 0], [t, d, -w / 2, 0]].map(([a, b, x, z]) => new PlaneGeometry(a, b).rotateX(-Math.PI / 2).translate(x, 0.026, z + 0.42)));
    this.pools = {
      top: new Pool(this.scene, f.top, this.mats.top), frame: new Pool(this.scene, f.frame, this.mats.frame), case: new Pool(this.scene, f.shell, this.mats.case),
      bulb: new Pool(this.scene, f.bulb, this.mats.bulb),
      shade: new Pool(this.scene, decal(2.6, 2.7, 0, 0.42, 0.018), this.mats.shade, 1), glow: new Pool(this.scene, decal(3.9, 3.9, -0.1, 0.45, 0.022), this.mats.glow, 2),
      ring: new Pool(this.scene, frame(2.5, 2.7, 0.035), this.mats.ring),
    };
    this.robots = new Robots(this.scene, this.mats);
    // the nameplate and the screen: two quads on one texture
    const cut = 1 - DESK_TEX.plate / (DESK_TEX.plate + DESK_TEX.screen);
    const quad = (w, h, y, v0, v1) => { const g = new PlaneGeometry(w, h).translate(SCREEN.x, y, SCREEN.z); const uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, uv.getY(i) ? v1 : v0); return g; };
    this.screenGeo = mergeGeometries([quad(SCREEN.w, SCREEN.h, SCREEN.y, 0, cut), quad(SCREEN.w, PLATE_H, SCREEN.y + SCREEN.h / 2 + PLATE_H / 2 + 0.07, cut, 1).translate(0, 0, 0.003)]);
    this.building = new Group(); this.scene.add(this.building);
    this.owned = []; // the building's own geometries and textures
    this.setTheme();

    this.ray = new Raycaster(); this.hit = new Vector3();
    this.listen();
    this.size = new ResizeObserver(() => this.resize()); this.size.observe(host); this.resize();
    fontsReady().then(() => { if (this.dead) return; this.boardText = ''; for (const b of this.bots.values()) b.text = ''; for (const s of this.signs.values()) s.text = ''; this.paint(); this.need(); });
  }

  // ---- what it shows ----------------------------------------------------------
  setTheme() {
    const p = this.pal = readPalette(), m = this.mats, dark = p.dark;
    this.scene.background = dark ? p.mix('bg', 'rail', 0.5) : p.mix('bg', 'line-2', 0.25);
    this.sky.color.copy(p.c.text).lerp(new Color(1, 1, 1), 0.6); this.sky.groundColor.copy(p.mix('bg', 'accent', 0.35)); this.sky.intensity = dark ? 1.5 : 1.5;
    this.sun.color.set(0xffffff); this.sun.intensity = dark ? 1.7 : 1.5; this.fill.color.copy(p.c.accent); this.fill.intensity = dark ? 0.35 : 0.1;
    if (!dark) { this.sky.color.set(0xffffff); this.sky.groundColor.copy(p.c.panel); this.sky.intensity = 1.9; }
    m.top.color = dark ? p.mix('panel-3', 'text-3', 0.42) : p.mix('panel', 'line-2', 0.25);
    m.frame.color = dark ? p.mix('panel-3', 'text-4', 0.4) : p.mix('line-2', 'text-3', 0.3);
    m.case.color = dark ? p.mix('bg', 'panel-3', 0.8) : p.mix('text-3', 'text-2', 0.5);
    m.chair.color = dark ? p.mix('line-2', 'text-4', 0.35) : p.mix('line-2', 'text-3', 0.45);
    m.carpet.color = dark ? p.mix('panel-3', 'line-2', 0.6) : p.c.panel;
    m.edge.color = p.c['line-2']; m.bar.color = dark ? p.mix('text', 'accent', 0.25) : p.c.panel;
    m.ceiling.color = dark ? p.c.panel : p.mix('panel-3', 'line-2', 0.4);
    m.glass.color = p.mix('text', 'accent', 0.35); m.glass.opacity = dark ? 0.075 : 0.09;
    m.rail.color = dark ? p.mix('line-2', 'text-3', 0.45) : p.mix('line-2', 'text-3', 0.35);
    m.shade.color = dark ? p.c.bg : p.c['text-3']; m.shade.opacity = dark ? 0.75 : 0.26;
    m.glow.color = p.c.warn; m.glow.opacity = dark ? 0.42 : 0.34;
    this.robots.setPalette(p);
    this.tones = { waiting: p.c.warn, working: p.c.good, thinking: p.c.good, idle: p.c['text-3'], off: dark ? p.c['line-2'] : p.c['text-4'] };
    for (const t of ['wallTex', 'floorTex', 'markTex']) if (this[t]) this[t].dispose();
    this.wallTex = wallTexture(p, this.aniso); this.floorTex = floorTexture(p, this.aniso); this.markTex = markTexture(p, this.aniso);
    m.wall.map = this.wallTex; m.wall.emissiveMap = this.wallTex; m.wall.emissive = new Color(1, 1, 1); m.wall.emissiveIntensity = dark ? 0.55 : 0.35; m.wall.color.setScalar(dark ? 0.55 : 0.6);
    m.floor.map = this.floorTex; m.mark.map = this.markTex;
    for (const k of ['wall', 'floor', 'mark']) m[k].needsUpdate = true;
    this.boardText = ''; for (const b of this.bots.values()) b.text = ''; for (const s of this.signs.values()) s.text = '';
    if (this.geo) this.build();
    this.paint(); this.need();
  }

  // list: [{ id, project, state, helpers, screen: {…paintDesk} }], rooms: Map key → { name, note, waiting }
  show(agents, rows, rooms) {
    const was = this.geo;
    this.plan = arrange(this.plan, agents); savePlan(this.plan);
    const geo = measure(this.plan), sig = JSON.stringify([geo.w, geo.d, geo.rooms]);
    this.geo = geo; this.names = rooms;
    if (was) this.follow(was, geo);
    const live = new Set();
    for (const r of rows) {
      live.add(r.id);
      const d = geo.desks.get(r.id);
      let b = this.bots.get(r.id);
      if (b && b.path && b.path.out) { this.drop(b); b = null; }
      if (!b) {
        b = { id: r.id, look: look(r.id), pose: copyPose(poseOf(r.state)), text: '', tex: canvasTexture(DESK_TEX.w, DESK_TEX.plate + DESK_TEX.screen, this.aniso), path: null, grow: 1 };
        b.mat = new MeshBasicMaterial({ map: b.tex, toneMapped: false }); b.mesh = new Mesh(this.screenGeo, b.mat); this.scene.add(b.mesh);
        this.bots.set(r.id, b);
        if (!this.first && !this.still) { b.path = { t: 0, out: false }; b.pose = copyPose(poseOf('walking')); b.grow = 0; }
      }
      b.x = d.x; b.z = d.z; b.yaw = d.yaw; b.hall = d.room.z + d.room.d / 2 + 0.9; b.row = r;
    }
    for (const b of Array.from(this.bots.values())) {
      if (live.has(b.id) || (b.path && b.path.out)) continue;
      if (this.still) this.drop(b); else { b.path = { t: 0, out: true }; b.row = { ...b.row, helpers: 0, screen: BLANK }; }
    }
    if (this.selected && !live.has(this.selected)) this.selected = null;
    if (sig !== this.sig) { this.sig = sig; this.build(); if (!this.touched || !was) this.fitAll(!this.first); else this.clampOrbit(); if (this.view === 'walk') this.free(); }
    this.first = false;
    this.paint(); if (!this.tween) this.aim(); this.need();
  }
  // The building grew or shrank around its middle: the camera goes with the desk
  // it looks at, and whoever is walking out with the floor.
  follow(was, geo) {
    const o = this.view === 'walk' ? this.pose : this.orbit, near = (d) => Math.hypot(d.x - o.x, d.z - o.z);
    const both = Array.from(was.desks.keys()).filter((id) => geo.desks.has(id));
    const id = both.includes(this.selected) ? this.selected : both.sort((a, b) => near(was.desks.get(a)) - near(was.desks.get(b)))[0];
    if (id === undefined) return;
    const a = was.desks.get(id), b = geo.desks.get(id), dx = b.x - a.x, dz = b.z - a.z;
    for (const p of [this.pose, this.orbit, this.tween && this.tween.from, this.tween && this.tween.to]) if (p) { p.x += dx; p.z += dz; }
    const fx = (was.w - geo.w) / 2, fz = (was.d - geo.d) / 2;
    for (const w of this.bots.values()) if (w.path && w.path.out) { w.x += fx; w.z += fz; w.hall += fz; }
  }
  // The wall display (paintBoard), or null for a bare wall.
  setBoard(board) {
    this.board = board; if (this.boardMesh) this.boardMesh.visible = !!board;
    this.boardTag.hidden = !board; this.boardTag.textContent = board ? 'Today ' + board.today : '';
    this.paint(); this.need();
  }
  // Up to the wall display, in whichever view is on. False: there is none.
  visitBoard() {
    if (!this.board || !this.geo) return false;
    const x = this.lobbyX, z = -this.geo.d / 2, i = this.insets; this.selected = null;
    const far = (fov, free) => BOARD.w * 0.6 / (Math.tan(fov * Math.PI / 360) * free / this.h); // where all of it fits beside the panels
    if (this.view === 'walk') { this.unlock(); this.go({ x, y: EYE, z: z + Math.max(2.3, Math.min(this.geo.d - 0.5, far(62, this.w))), yaw: 0, pitch: 0.02 }, true); }
    else { this.touched = true; this.orbit = { x, z, yaw: 0, pitch: 0.3, dist: Math.max(6.4, far(42, this.w - i.l - i.r)) }; this.go(this.fromOrbit(), true); }
    return true;
  }
  overBoard(px, py) {
    if (!this.board || !this.geo || this.view !== 'overview') return false;
    this.ray.setFromCamera(new Vector2(px * 2 - 1, 1 - py * 2), this.camera);
    const z = -this.geo.d / 2, top = this.pose.y > 7 ? 1.3 : 0; // its label belongs to it
    return !!this.ray.ray.intersectBox(new Box3(new Vector3(this.lobbyX - BOARD.w / 2, BOARD.y - BOARD.h / 2, z), new Vector3(this.lobbyX + BOARD.w / 2, BOARD.y + BOARD.h / 2 + top, z + 0.1)), this.hit);
  }
  clear() { for (const b of Array.from(this.bots.values())) this.drop(b); this.selected = null; this.first = true; this.need(); }
  drop(b) { this.scene.remove(b.mesh); b.mat.dispose(); b.tex.dispose(); this.bots.delete(b.id); }

  paint() {
    for (const b of this.bots.values()) {
      const s = b.row && b.row.screen, text = JSON.stringify(s);
      if (!s || b.text === text) continue;
      b.text = text; paintDesk(b.tex, s, this.pal);
    }
    if (this.board && this.boardText !== JSON.stringify(this.board)) { this.boardText = JSON.stringify(this.board); paintBoard(this.boardTex, this.board, this.pal); }
    for (const [key, s] of this.signs) {
      const n = (this.names && this.names.get(key)) || { name: '', note: '', waiting: false }, text = JSON.stringify(n);
      if (s.text === text) continue;
      s.text = text; paintSign(s.tex, n.name, n.note, n.waiting, this.pal);
      s.tag.textContent = n.name; s.tag.className = n.waiting ? 'warn' : '';
      s.edge.color = n.waiting ? this.pal.c.warn : this.pal.c['line-2'];
    }
  }

  // The building for the current plan: floor, window walls, one room a project.
  build() {
    const { w, d, rooms, lobby } = this.geo, g = this.building, m = this.mats;
    g.clear(); this.owned.forEach((o) => o.dispose()); this.owned = []; this.solid = [];
    for (const s of this.signs.values()) { s.tex.dispose(); s.mat.dispose(); s.edge.dispose(); s.tag.remove(); }
    this.signs.clear();
    const own = (geo) => { this.owned.push(geo); return geo; };
    const add = (geo, mat, order) => { const mesh = new Mesh(own(geo), mat); if (order) mesh.renderOrder = order; g.add(mesh); return mesh; };
    const uv = (geo, u, v) => { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); return geo; };
    add(uv(new PlaneGeometry(w, d), w / 2, d / 2).rotateX(-Math.PI / 2), m.floor);
    // Each wall faces inwards only, so the near ones are open from outside.
    const wall = (len, x, z, ry) => uv(new PlaneGeometry(len, WALL.h), len / WALL.m, 1).rotateY(ry).translate(x, WALL.h / 2, z);
    add(mergeGeometries([wall(w, 0, -d / 2, 0), wall(w, 0, d / 2, Math.PI), wall(d, -w / 2, 0, Math.PI / 2), wall(d, w / 2, 0, -Math.PI / 2)]), m.wall);
    add(new PlaneGeometry(w, d).rotateX(Math.PI / 2).translate(0, WALL.h, 0), m.ceiling);
    const bars = [];
    for (let z = -d / 2 + 2; z < d / 2; z += 3.4) bars.push(new PlaneGeometry(w - 3, 0.09).rotateX(Math.PI / 2).translate(0, WALL.h - 0.01, z));
    add(mergeGeometries(bars), m.bar);
    add(new PlaneGeometry(1.5, 1.5).rotateY(Math.PI / 2).translate(-w / 2 + 0.04, 1.75, clamp(0, -d / 2 + 2, d / 2 - 2)), m.mark);

    // the wall display, by the entrance
    this.boardMesh = add(new PlaneGeometry(BOARD.w, BOARD.h).translate(-w / 2 + lobby / 2, BOARD.y, -d / 2 + 0.05), m.board); this.boardMesh.visible = !!this.board;

    const carpet = [], glass = [], rail = [], plain = [];
    const slab = (x, z, a, b, y) => new PlaneGeometry(a, b).rotateX(-Math.PI / 2).translate(x, y, z);
    for (const r of rooms) {
      const x0 = r.x - r.w / 2, z0 = r.z - r.d / 2, z1 = r.z + r.d / 2, H = 1.3, side = Math.min(2.6, r.d - 1);
      carpet.push(slab(r.x, r.z, r.w, r.d, 0.012));
      const pane = (len, x, z, ry) => {
        glass.push(new PlaneGeometry(len, H).rotateY(ry).translate(x, H / 2, z));
        rail.push(bar(len, 0.035, 0.035, x, H, z, ry), bar(len, 0.05, 0.05, x, 0.025, z, ry));
        for (const e of [-1, 1]) rail.push(bar(0.035, H, 0.035, x + Math.cos(ry) * e * len / 2, H / 2, z - Math.sin(ry) * e * len / 2, 0));
      };
      pane(r.w, r.x, z0, 0); pane(side, x0, z0 + side / 2, Math.PI / 2); pane(side, x0 + r.w, z0 + side / 2, Math.PI / 2);
      this.solid.push([r.x, z0, r.w / 2, 0.04], [x0, z0 + side / 2, 0.04, side / 2], [x0 + r.w, z0 + side / 2, 0.04, side / 2]);
      if (r.key === null) { plain.push(slab(r.x, z1 - 0.03, r.w, 0.06, 0.016)); continue; }
      // the name: hung over the back, and laid at the entrance for the overview
      const sw = r.w - 0.5, sh = 0.46, tex = canvasTexture(Math.min(2048, sw * SIGN_PX), sh * SIGN_PX * Math.min(1, 2048 / (sw * SIGN_PX)), this.aniso);
      const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }), edge = new MeshBasicMaterial({ toneMapped: false });
      const sign = add(new PlaneGeometry(sw, sh).translate(r.x, 2.32, z0 + 0.03), mat, 3), letters = add(new PlaneGeometry(sw, sh).rotateX(-Math.PI / 2).translate(r.x, 0.024, z1 - 0.42), mat, 3);
      add(slab(r.x, z1 - 0.03, r.w, 0.06, 0.016), edge);
      const tag = document.createElement('span'); this.tagBox.appendChild(tag);
      this.signs.set(r.key, { tex, mat, edge, text: '', sign, letters, tag, at: new Vector3(r.x, 1.5, z0), w: r.w });
    }
    if (carpet.length) add(mergeGeometries(carpet), m.carpet);
    if (glass.length) add(mergeGeometries(glass), m.glass, 4);
    if (rail.length) add(mergeGeometries(rail), m.rail);
    if (plain.length) add(mergeGeometries(plain), m.edge);
    for (const k of this.geo.desks.values()) this.solid.push([k.x, k.z + 0.3, 0.92, 0.72]);
    this.lobbyX = -w / 2 + lobby / 2;
  }

  // ---- the loop -------------------------------------------------------------------
  need() { this.dirty = true; if (!this.raf && !this.dead && !document.hidden) { clearTimeout(this.timer); this.raf = requestAnimationFrame((t) => this.tick(t)); } }
  // Before the browser paints. Never in a hidden tab: Office.jsx keeps the canvas
  // hidden until it has been drawn again.
  now() { this.dirty = true; if (!this.dead && !document.hidden) this.draw(); }
  tick(t) {
    this.raf = 0;
    if (this.dead || document.hidden) return;
    const raw = t - this.last, dt = Math.min(0.1, raw / 1000);
    this.last = t; this.time += dt;
    const moved = this.move(dt), busy = this.advance(dt);
    if (moved || busy) this.dirty = true;
    if (moved && this.was && raw < 200) this.pace(raw); // may draw at another size
    this.was = moved;
    if (this.dirty) this.draw();
    if (this.raf) return; // asked for on the way (need): never two loops
    if (moved || busy) this.raf = requestAnimationFrame((n) => this.tick(n));
    else if (!this.still && this.alive) { clearTimeout(this.timer); this.timer = setTimeout(() => this.need(), 1000 / AMBIENT_FPS); }
  }
  // Moving around is the only time every frame counts: slow ones cost pixels.
  // Where fewer pixels don't help (a 30 Hz screen, a browser saving power) they come back.
  pace(ms) {
    this.slow = this.slow * 0.94 + ms * 0.06; this.frames++;
    if (this.paced || this.frames <= 45 || this.slow <= SLOW_MS) return;
    if (this.ratio > 0.5) { if (!this.before) this.before = this.slow; this.ratio = Math.max(0.5, this.ratio * 0.8); }
    else { this.paced = true; if (this.slow < this.before * 0.85) return; this.ratio = 1; }
    this.frames = 0; this.slow = 0; this.resize();
  }
  // Agents on their way in or out, and poses easing; true while any is moving.
  advance(dt) {
    let busy = false;
    for (const b of Array.from(this.bots.values())) {
      if (b.path) {
        busy = true; b.path.t += this.still ? 1 : dt / 2.1;
        b.grow = b.path.out ? clamp((1 - b.path.t) * 5, 0, 1) : clamp(b.path.t * 5, 0, 1);
        if (b.path.t >= 1) { const out = b.path.out; b.path = null; b.grow = 1; if (out) { this.drop(b); continue; } }
      }
      if (ease(b.pose, poseOf(b.path ? 'walking' : b.row.state), this.still ? 1 : dt)) busy = true;
    }
    return busy;
  }
  draw() {
    this.dirty = false;
    const P = this.pools, R = this.robots, base = this.m1 || (this.m1 = new Matrix4()), sub = this.m2 || (this.m2 = new Matrix4()), o = this.o3 || (this.o3 = new Object3D());
    const t = this.still ? null : this.time;
    for (const p of Object.values(P)) p.begin(); R.begin();
    this.alive = false; // does anybody make small movements?
    for (const b of this.bots.values()) {
      const r = b.row, state = r.screen.late ? 'idle' : r.state, own = r.screen.late ? null : t, light = r.screen.late ? this.tones.off : this.tones[r.state] || this.tones.idle;
      if (own !== null && (state !== 'idle' || r.helpers)) this.alive = true;
      o.position.set(b.x, 0, b.z); o.rotation.set(0, b.yaw, 0); o.scale.setScalar(Math.max(0.001, b.grow)); o.updateMatrix(); base.copy(o.matrix);
      b.mesh.matrixAutoUpdate = false; b.mesh.matrix.copy(base); b.mesh.matrixWorldNeedsUpdate = true;
      P.top.add(base); P.frame.add(base); P.case.add(base); P.shade.add(base);
      P.bulb.add(base, state === 'waiting' ? this.tones.waiting : this.tones.off);
      if (state === 'waiting') P.glow.add(base);
      if (b.id === this.selected) P.ring.add(base, this.pal.c.accent);
      else if (b.id === this.hovered || b.id === this.aimed) P.ring.add(base, this.pal.c['accent-line']);
      if (b.path) {
        const at = this.walkway(b, smooth(clamp(b.path.out ? b.path.t : 1 - b.path.t, 0, 1)));
        o.position.set(at.x, 0, at.z); o.rotation.set(0, at.yaw + (b.path.out ? 0 : Math.PI), 0); o.scale.setScalar(Math.max(0.001, clamp((1 - at.k) * 6, 0, 1))); o.updateMatrix();
        R.draw(o.matrix, b.look, b.pose, 'walking', t, light, false);
      } else {
        o.position.set(SEAT.x, 0, SEAT.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); sub.multiplyMatrices(base, o.matrix);
        R.draw(sub, b.look, b.pose, b.row.state, own, light, true);
        for (let i = 0; i < Math.min(3, r.helpers); i++) {
          o.position.set(1.2, 0, -0.1 + i * 0.52); o.rotation.set(0, 0.5, 0); o.scale.setScalar(0.52); o.updateMatrix(); sub.multiplyMatrices(base, o.matrix);
          R.draw(sub, { ...b.look, head: 1, top: 0, ears: 0, mark: 0, beat: b.look.beat + i * 0.31 }, HELPER, 'thinking', own, light, false);
        }
      }
    }
    for (const p of Object.values(P)) p.end(); R.end();
    const c = this.camera, p = this.pose;
    c.position.set(p.x, p.y, p.z); c.rotation.set(p.pitch, p.yaw, 0);
    this.lens();
    const over = this.view === 'overview' && p.y > 7; // closer in, the name on the floor can be read
    for (const s of this.signs.values()) { s.sign.visible = this.view === 'walk'; s.letters.visible = !over; }
    this.gl.render(this.scene, c);
    this.tagBox.hidden = !over;
    if (over) this.placeTags();
  }
  placeTags() {
    const c = this.camera, v = this.v1 || (this.v1 = new Vector3());
    if (this.board) { v.set(this.lobbyX, BOARD.y + BOARD.h / 2, -this.geo.d / 2).project(c); this.boardTag.style.transform = this.tagAt(v); }
    for (const s of this.signs.values()) {
      const far = v.copy(s.at).distanceTo(c.position), px = this.h / (2 * Math.tan(c.fov * Math.PI / 360) * far); // one metre there
      v.copy(s.at).project(c);
      const room = s.w * px - 6; // too narrow for names: only the rooms that wait keep theirs
      s.tag.style.display = v.z < 1 && (room > 48 || s.tag.className) ? '' : 'none';
      s.tag.style.maxWidth = Math.max(56, room).toFixed(0) + 'px';
      s.tag.style.transform = this.tagAt(v);
    }
  }
  tagAt(v) { return `translate(${((v.x + 1) / 2 * this.w).toFixed(1)}px, ${((1 - v.y) / 2 * this.h).toFixed(1)}px) translate(-50%, -100%)`; }
  // Out of the seat, past the desk, into the hall. k: 0 at the seat … 1 gone.
  walkway(b, k) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), sx = b.x + SEAT.x * c + SEAT.z * s, sz = b.z - SEAT.x * s + SEAT.z * c;
    const pts = [[sx, sz], [sx - 0.25, sz + 0.55], [sx - 0.75, sz + 1], [sx - 0.75, b.hall], [sx - 2.6, b.hall + 0.35]];
    const len = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
    let d = k * len.reduce((a, l) => a + l, 0), i = 0;
    while (i < len.length - 1 && d > len[i]) d -= len[i++];
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], f = Math.min(1, d / len[i]);
    return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, yaw: Math.atan2(-(bx - ax), -(bz - az)), k };
  }

  // ---- camera ---------------------------------------------------------------------------
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.w = w; this.h = h;
    this.gl.setPixelRatio(Math.min(MAX_RATIO, window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h))) * this.ratio);
    this.gl.setSize(w, h);
    if (!this.touched && this.geo && this.view === 'overview') this.fitAll(false);
    this.now(); // setSize cleared the picture
  }
  setInsets(i) { this.insets = i; if (!this.touched && this.geo && this.view === 'overview') this.fitAll(true); this.need(); }
  // The panels cover part of the canvas: the overview is centred in what is left.
  lens() {
    const c = this.camera, i = this.insets, k = this.lensK === undefined ? 1 : this.lensK;
    c.aspect = this.w / this.h; c.fov = this.view === 'walk' && !this.tween ? 62 : this.tween ? this.tween.fov : 42;
    c.setViewOffset(this.w, this.h, (i.r - i.l) / 2 * k, (i.b - i.t) / 2 * k, this.w, this.h);
  }
  fromOrbit(o = this.orbit) {
    const h = o.dist * Math.cos(o.pitch);
    return { x: o.x + Math.sin(o.yaw) * h, y: 0.8 + o.dist * Math.sin(o.pitch), z: o.z + Math.cos(o.yaw) * h, yaw: o.yaw, pitch: -o.pitch };
  }
  clampOrbit() {
    const o = this.orbit, { w, d } = this.geo;
    o.x = clamp(o.x, -w / 2, w / 2); o.z = clamp(o.z, -d / 2, d / 2); o.dist = clamp(o.dist, 4, (this.fitDist || 60) * 1.6);
    o.pitch = clamp(o.pitch, ...PITCH); o.yaw = clamp(o.yaw, -YAW, YAW);
  }
  // The whole floor inside what the panels leave free.
  fitAll(glide) {
    const { w, d } = this.geo, c = new PerspectiveCamera(42, this.w / this.h, 0.1, 500), v = new Vector3(), i = this.insets;
    c.rotation.order = 'YXZ';
    const o = { x: 0, z: 0, yaw: this.w > this.h ? 0.16 : 0.08, pitch: this.w > this.h ? 0.9 : 1.05, dist: 30 };
    const fw = Math.max(0.25, 1 - (i.l + i.r) / this.w) * 0.9, fh = Math.max(0.25, 1 - (i.t + i.b) / this.h) * 0.9;
    for (let n = 0; n < 24; n++) {
      const p = this.fromOrbit(o); c.position.set(p.x, p.y, p.z); c.rotation.set(p.pitch, p.yaw, 0); c.updateMatrixWorld(); c.updateProjectionMatrix();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const [x, y, z] of [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [-w / 2, WALL.h, -d / 2], [w / 2, WALL.h, -d / 2], [-w / 2, 0, d / 2], [w / 2, 0, d / 2]]) {
        v.set(x, y, z).project(c); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      const half = Math.tan(21 * Math.PI / 180) * o.dist, mx = (x0 + x1) / 2 * half * this.w / this.h, my = (y0 + y1) / 2 * half / Math.sin(o.pitch);
      o.x += mx * Math.cos(o.yaw) - my * Math.sin(o.yaw); o.z += -mx * Math.sin(o.yaw) - my * Math.cos(o.yaw);
      o.dist = clamp(o.dist * Math.max((x1 - x0) / 2 / fw, (y1 - y0) / 2 / fh), 5, 220);
    }
    this.fitDist = o.dist; this.orbit = o; this.touched = false;
    if (this.view === 'overview') this.go(this.fromOrbit(), glide);
  }
  go(to, glide) {
    const fov = this.view === 'walk' ? 62 : 42, k = this.view === 'walk' ? 0 : 1;
    if (this.still || !glide) { this.pose = to; this.tween = null; this.lensK = k; this.aim(); this.need(); return; }
    if (this.aimed) { this.aimed = null; this.on.aim(null); } // until it gets there
    this.tween = { from: { ...this.pose, yaw: turnTo(to.yaw, this.pose.yaw), fov: this.camera.fov, k: this.lensK === undefined ? 1 : this.lensK }, to: { ...to, fov, k }, t: 0, fov: this.camera.fov };
    this.need();
  }
  setView(view, { glide = true } = {}) {
    if (view === this.view) return;
    this.view = view; this.unlock();
    if (view === 'overview') this.go(this.fromOrbit(), glide);
    else if (this.selected && this.bots.has(this.selected)) this.go(this.standAt(this.bots.get(this.selected)), glide);
    else { const g = this.geo || { w: 14, d: 8 }; this.go({ x: -g.w / 2 + 1.7, y: EYE, z: Math.min(g.d / 2 - 0.9, (g.rooms[0] ? g.rooms[0].z + g.rooms[0].d / 2 : 0) + 1.2), yaw: -1.05, pitch: -0.06 }, glide); }
    this.on.view(view);
  }
  standAt(b) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), p = (x, z) => ({ x: b.x + x * c + z * s, z: b.z - x * s + z * c });
    const at = p(0.72, 2.25), m = p(SCREEN.x - 0.12, SCREEN.z);
    return { x: at.x, y: EYE, z: at.z, yaw: Math.atan2(at.x - m.x, at.z - m.z), pitch: -0.1 };
  }
  // To an agent's desk, in whichever view is on.
  visit(id) {
    const b = this.bots.get(id);
    this.selected = b ? id : null;
    if (b && this.view === 'walk') { this.unlock(); this.go(this.standAt(b), true); }
    else if (b) { this.touched = true; this.orbit = { x: b.x + 0.1, z: b.z + 0.3, yaw: b.yaw + 0.22, pitch: 0.5, dist: this.w < 700 ? 7.4 : 6.2 }; this.go(this.fromOrbit(), true); }
    this.need();
  }
  home() { this.selected = null; if (this.view === 'walk') this.setView('overview'); this.fitAll(true); }
  setStill(still) { this.still = still; this.need(); }

  // Held keys and a running tween; true while the camera moves.
  move(dt) {
    if (this.tween) {
      const w = this.tween; w.t = Math.min(1, w.t + dt / 0.75);
      const k = smooth(w.t), l = (n) => w.from[n] + (w.to[n] - w.from[n]) * k;
      this.pose = { x: l('x'), y: l('y'), z: l('z'), yaw: w.from.yaw + (turnTo(w.from.yaw, w.to.yaw) - w.from.yaw) * k, pitch: l('pitch') };
      w.fov = l('fov'); this.lensK = l('k');
      if (w.t >= 1) { this.tween = null; this.lensK = w.to.k; this.aim(); }
      return true;
    }
    const K = this.keys, on = (...n) => (n.some((x) => K.has(x)) ? 1 : 0);
    const fwd = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), side = on('KeyD') - on('KeyA'), turn = on('ArrowRight') - on('ArrowLeft');
    const tilt = on('PageUp') - on('PageDown'), spin = on('KeyE') - on('KeyQ'), zoom = on('Equal', 'NumpadAdd') - on('Minus', 'NumpadSubtract');
    if (this.view === 'overview') {
      const o = this.orbit, sx = side + turn;
      if (!(fwd || sx || spin || zoom || tilt)) return false;
      const v = o.dist * 0.75 * dt, c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      o.x += (sx * c - fwd * s) * v; o.z += (-sx * s - fwd * c) * v; o.yaw += spin * 1.3 * dt; o.pitch += tilt * dt; o.dist *= 1 - zoom * 1.3 * dt;
      this.touched = true; this.clampOrbit(); this.pose = this.fromOrbit();
      return true;
    }
    if (!(fwd || side || turn || tilt || spin)) return false;
    const p = { ...this.pose }, v = (on('ShiftLeft', 'ShiftRight') ? RUN : WALK) * dt / (fwd && side ? Math.SQRT2 : 1);
    p.yaw -= (turn + spin) * TURN * dt; p.pitch = clamp(p.pitch + tilt * dt, -1.2, 1.2);
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    this.pose = p; this.step((side * c - fwd * s) * v, (-side * s - fwd * c) * v); this.aim();
    return true;
  }
  blocked(x, z) {
    const { w, d } = this.geo;
    if (Math.abs(x) > w / 2 - 0.4 || Math.abs(z) > d / 2 - 0.4) return true;
    return this.solid.some(([cx, cz, hx, hz]) => Math.abs(x - cx) < hx + BODY && Math.abs(z - cz) < hz + BODY);
  }
  step(dx, dz) {
    const p = this.pose, stuck = this.blocked(p.x, p.z);
    if (stuck || !this.blocked(p.x + dx, p.z)) p.x += dx;
    if (stuck || !this.blocked(p.x, p.z + dz)) p.z += dz;
    const { w, d } = this.geo; p.x = clamp(p.x, -w / 2 + 0.4, w / 2 - 0.4); p.z = clamp(p.z, -d / 2 + 0.4, d / 2 - 0.4);
  }
  // The rooms moved around somebody walking: out of a desk, into the nearest gap.
  free() {
    const p = this.tween ? this.tween.to : this.pose;
    for (let r = 0; r < 12; r += 0.4) for (let a = 0; a < 6.28; a += 0.5) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!this.blocked(x, z)) { p.x = x; p.z = z; return; } }
  }

  // ---- pointer and keys -----------------------------------------------------------------
  // The agent under a point (0..1 of the canvas), nearest first.
  under(px, py, far = 1e9) {
    if (!this.geo) return null;
    const c = this.camera; c.updateMatrixWorld();
    this.ray.setFromCamera(new Vector2(px * 2 - 1, 1 - py * 2), c);
    const box = this.b3 || (this.b3 = new Box3());
    let best = null, dist = far;
    for (const b of this.bots.values()) {
      if (b.path && b.path.out) continue;
      box.min.set(b.x - 1.05, 0, b.z - 0.55); box.max.set(b.x + 1.15, 2, b.z + 1.25);
      if (box.containsPoint(this.ray.ray.origin)) continue;
      const hit = this.ray.ray.intersectBox(box, this.hit);
      if (hit && hit.distanceTo(this.ray.ray.origin) < dist) { dist = hit.distanceTo(this.ray.ray.origin); best = b.id; }
    }
    return best;
  }
  aim() {
    const c = this.camera, p = this.pose; c.position.set(p.x, p.y, p.z); c.rotation.set(p.pitch, p.yaw, 0);
    const id = this.view === 'walk' ? this.under(0.5, 0.5, 5) : null;
    if (id !== this.aimed) { this.aimed = id; this.on.aim(id); this.need(); }
  }
  hover(id) { if (id !== this.hovered) { this.hovered = id; this.canvas.style.cursor = id ? 'pointer' : ''; this.on.hover(id); this.need(); } }
  unlock() { if (document.pointerLockElement === this.canvas) document.exitPointerLock(); }
  // Mouse look can be refused (a browser that has it off): dragging still looks.
  lock() { try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) { /* drag instead */ } }
  turnBy(dx, dy, k) { this.pose.yaw -= dx * k; this.pose.pitch = clamp(this.pose.pitch - dy * k, -1.2, 1.2); this.aim(); this.need(); }

  listen() {
    const c = this.canvas, off = this.offs = [];
    const add = (el, name, fn, o) => { el.addEventListener(name, fn, o); off.push(() => el.removeEventListener(name, fn, o)); };
    const pts = new Map(); let drag = 0, pinch = null, held = 0;
    const where = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    const locked = () => document.pointerLockElement === c;
    add(c, 'pointerdown', (e) => {
      c.dataset.mouse = ''; c.focus({ preventScroll: true }); // no keyboard outline for a click
      if (locked()) return;
      c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); drag = pts.size > 1 ? 99 : 0; pinch = null; held = e.button;
    });
    add(c, 'pointermove', (e) => {
      if (locked()) { if (!this.tween) this.turnBy(e.movementX, e.movementY, 0.0022); return; }
      const was = pts.get(e.pointerId);
      if (!was) { if (e.pointerType === 'mouse') { const at = where(e), id = this.under(...at); this.hover(id); if (!id) c.style.cursor = this.overBoard(...at) ? 'pointer' : ''; } return; }
      const dx = e.clientX - was[0], dy = e.clientY - was[1];
      pts.set(e.pointerId, [e.clientX, e.clientY]); drag += Math.abs(dx) + Math.abs(dy);
      if (drag < 5 || this.tween || !this.geo) return;
      if (this.view === 'walk') { this.turnBy(-dx, -dy, 0.0036); return; }
      const o = this.orbit, pan = pts.size > 1 || held === 2 || held === 1 || e.shiftKey || (e.pointerType === 'touch');
      if (pts.size > 1) {
        const [a, b] = Array.from(pts.values()), len = Math.hypot(a[0] - b[0], a[1] - b[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        if (pinch) { o.dist *= pinch.len / Math.max(1, len); o.yaw += turnTo(0, ang - pinch.ang); }
        pinch = { len, ang };
      }
      if (pan) {
        const k = o.dist * 0.77 / this.h / pts.size, s = Math.sin(o.yaw), q = Math.cos(o.yaw), my = dy / Math.sin(o.pitch);
        o.x -= (dx * q + my * s) * k; o.z -= (-dx * s + my * q) * k;
      } else { o.yaw -= dx * 0.005; o.pitch += dy * 0.004; }
      this.touched = true; this.clampOrbit(); this.pose = this.fromOrbit(); this.need();
    });
    const up = (e) => {
      const mine = pts.delete(e.pointerId); pinch = null;
      if (!mine || e.type === 'pointercancel' || drag >= 5 || held) return;
      const id = this.under(...where(e));
      if (id) this.on.pick(id); else if (this.overBoard(...where(e))) this.on.board(); else if (this.view === 'walk' && e.pointerType === 'mouse') this.lock();
    };
    add(document, 'keydown', () => { delete c.dataset.mouse; }, true);
    add(c, 'pointerup', up); add(c, 'pointercancel', up);
    add(c, 'pointerleave', () => this.hover(null));
    add(c, 'click', () => { if (locked() && this.aimed) { const id = this.aimed; this.unlock(); this.on.pick(id); } });
    add(c, 'contextmenu', (e) => e.preventDefault());
    add(c, 'wheel', (e) => {
      e.preventDefault();
      if (this.view !== 'overview' || this.tween || !this.geo) return;
      this.orbit.dist *= Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -200, 200) * 0.0011);
      this.touched = true; this.clampOrbit(); this.pose = this.fromOrbit(); this.need();
    }, { passive: false });
    add(document, 'pointerlockchange', () => { this.on.locked(locked()); this.hover(null); this.aim(); this.need(); });
    add(document, 'visibilitychange', () => { this.keys.clear(); clearTimeout(this.timer); cancelAnimationFrame(this.raf); this.raf = 0; if (!document.hidden) this.need(); });
    add(window, 'blur', () => this.keys.clear());
    add(c, 'webglcontextlost', (e) => { e.preventDefault(); this.on.lost(); });
  }
  // Office.jsx decides which key presses are meant for the office.
  key(code, down) { if (down) { if (!this.keys.has(code)) { this.keys.add(code); this.need(); } } else this.keys.delete(code); }

  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); clearTimeout(this.timer);
    this.offs.forEach((f) => f()); this.size.disconnect(); this.unlock();
    for (const b of Array.from(this.bots.values())) this.drop(b);
    for (const s of this.signs.values()) { s.tex.dispose(); s.mat.dispose(); s.edge.dispose(); }
    this.owned.forEach((o) => o.dispose());
    for (const p of Object.values(this.pools)) p.dispose(); this.robots.dispose(); this.screenGeo.dispose();
    for (const m of Object.values(this.mats)) if (m) m.dispose();
    for (const t of [this.wallTex, this.floorTex, this.markTex, this.glowTex, this.boardTex]) t.dispose();
    this.gl.dispose(); this.gl.forceContextLoss(); this.canvas.remove(); this.tagBox.remove();
  }
}
const HELPER = { ...poseOf('walking'), armL: 0.9, armR: 0.9 };
const bar = (w, h, d, x, y, z, ry) => new BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z);
