/* claude-waiting: Clawd rings a big gold hand bell like a shop-front Santa and looks straight at you.
 * 40 frames at 25 fps. The BIG ring is the poster (0). Then he stands there with raised brows: "well?" (8-18), blinks, glances at the bell and starts
 * over, louder every time: a small ring (23), a middle one (31), a deep wind-up and the big one again (40 = 0). */
(() => { 'use strict';
  const K = window.KIT, { D2R, clamp, ss, wrap, win, keys, follow, arr, fx, glsl } = K, N = 40, FPS = 25;

  const GLSL = glsl.common + glsl.face + glsl.hat + glsl.clawd + `
uniform vec4 uHB[3]; uniform vec4 uHC; // hand + scale | axis up the handle | axis to the side; clapper tilt x, z
uniform vec4 uBrow; // height above the eye, tilt (+ = inner end up), arch 0..1
const float PV=1.44; // the hand on the handle, above the mouth of the bell
vec3 bellSpace(vec3 p){ vec3 r=p-uHB[0].xyz, Y=uHB[1].xyz, X=uHB[2].xyz; return vec3(dot(r,X),dot(r,Y),dot(r,cross(X,Y)))/uHB[0].w+vec3(0,PV,0); }
float dGrip(vec3 q){ return min(sdCapsule(q,vec3(0,1.16,0),vec3(0,1.68,0),.095),length((q-vec3(0,1.72,0))*vec3(1.,1.15,1.))-.135); }
float dGold(vec3 q){ float c=min(sdCyl(q-vec3(0,1.115,0),.150,.070,.05),sdCyl(q-vec3(0,1.02,0),.215,.055,.05)); return smin(dBell(q),smin(c,sdCyl(q-vec3(0,.93,0),.165,.07,.05),.05),.055); } // bell, shoulder and collar are one casting
float dClap(vec3 q){ vec3 a=vec3(0,.60,0), b=a+normalize(vec3(uHC.x,-1.,uHC.y))*.66; return min(sdCapsule(q,a,b,.04),length(q-b)-.165); }
float dHB(vec3 p){ vec3 q=bellSpace(p); float b=length(q-vec3(0,.75,0))-1.12; if(b<.3) b=min(dGold(q),min(dGrip(q),dClap(q))); return b*uHB[0].w; }
float dBrow(vec3 p){ vec3 q=toBody(p); if(q.z<.3||q.y<.2) return 1.; float sd=q.x<0.?-1.:1.; vec2 e=vec2((q.x-sd*.64-uCE.x)*sd,q.y-.40-uCE.y-uBrow.x); e=rot2(uBrow.y)*e;
  float r=mix(.60,.215,uBrow.z), a=.150/r, d=arcD(vec2(e.x,e.y+r),r,a,0.); return (length(vec2(d,(q.z-BH.z*faceZ(q)-.012)*.8))-.042*smoothstep(-.02,.10,.17-abs(e.x)+.03))*.8*clawdK(); }
float map(vec3 p){ return min(dClawd(p),min(dHB(p),dBrow(p))); }
Mat material(vec3 p,inout vec3 n){ float w=dBrow(p), h=dHB(p); if(dClawd(p)<min(h,w)) return clawdM(p,n); if(w<h) return vinylM(S(.475,.200,.165));
  vec3 q=bellSpace(p); float b=dGold(q), g=dGrip(q), c=dClap(q);
  if(g<min(b,c)) return glossM(S(.80,.07,.12)); if(c<b){ Mat m=glossM(S(.90,.10,.15)); m.emit=m.alb*.10; return m; }
  Mat m=goldM(); float r=length(q.xz); vec3 X=uHB[2].xyz, Y=uHB[1].xyz; if(q.y<.94&&r<.53&&dot(n,X)*q.x+dot(n,cross(X,Y))*q.z<0.) { m.alb*=vec3(.62,.50,.42); m.rough=.3; } return m; }
`;
  // ---- three rings that grow: when, how big (hop, arcs), how the arm is thrown
  const RINGS = [{ t: 0, hop: 0.20, up: 3.0, down: 3.9, arcs: 2, w: 11, sp: 0.62, g: 37 }, { t: 23, hop: 0.065, up: 1.4, down: 2.6, arcs: 1, w: 7, sp: 0.44, g: 20 }, { t: 31, hop: 0.12, up: 1.7, down: 3.0, arcs: 2, w: 9, sp: 0.52, g: 28 }];
  // the bell swings through the vertical to the inner side, is flung out, stops dead; after the big ring it dies away
  const swing = keys(N, [[0, 37], [1.8, 35], [6, -10], [6.6, -10], [9.8, 17], [13, 3.5], [16, 9.5], [18, 8], [20.4, -9], [20.9, -9], [23, 23, 'in'], [24.4, 21.5], [27.5, -11], [28.1, -11], [31, 30, 'in'], [32.5, 28.5], [36.2, -14], [37.2, -14], [39.999, 37, 'in']]);
  const clap = keys(N, [[0, 25], [2.6, 23], [6.6, -24], [8.2, -21], [11, 13], [14, -5], [17, 3], [19, 6], [21.3, -20], [22.4, -18], [23, 22, 'in'], [25, 19], [28.2, -24], [30, -21], [31, 25, 'in'], [33, 22], [36.8, -25], [38.8, -23], [39.999, 25, 'in']]);
  // ---- Clawd
  const hopOf = (f) => { for (const r of RINGS) { const a = wrap(f - r.t + 10, N) - 10, u = a < 0 ? 1 + a / r.up : 1 - (a - 0.7) / r.down; if (a > -r.up && a < r.down + 0.7) return r.hop * (a < 0.7 ? Math.sin(clamp((a + r.up) / (r.up + 0.7)) * Math.PI / 2) : 1 - (1 - clamp(u)) ** 2); } return 0; };
  const sy = keys(N, [[0, 1.045], [3.2, 1.0], [4.7, 0.905, 'out'], [7, 1.035], [9.2, 0.99], [11, 1.0], [18, 1.0], [20.4, 0.955], [22.2, 1.03], [23, 1.015], [25.3, 1.0], [26.4, 0.965, 'out'], [27.6, 0.985], [28.9, 0.94], [30.4, 1.05], [31, 1.03], [33.6, 1.0], [34.8, 0.94, 'out'], [37, 0.885], [39, 1.075]]);
  const lean = keys(N, [[0, 6], [2, 5.4], [6, -1.5], [9.4, -5.6], [12, -4.4], [18, -4.6], [20.4, -4.4], [23, 1.8], [27.6, -2.8], [31, 3.8], [36.6, -4.4], [37.4, -4.4]]);
  const yaw = keys(N, [[0, 0.17], [3, 0.17], [9, 0.05], [18, 0.05], [22, 0.14], [36.5, 0.10]]);
  // his face calls too: brows high on the big ring and while he waits, pulled down into every wind-up
  const brow = keys(N, [[0, 0.245], [3, 0.225], [5, 0.12], [9, 0.235], [12, 0.20], [17.5, 0.19], [20.5, 0.09], [23, 0.16], [27.5, 0.10], [31, 0.185], [36.8, 0.065], [39.3, 0.245]]);
  const worry = keys(N, [[0, 0.26], [4, 0.10], [9, 0.34], [17.5, 0.34], [20.5, -0.05], [31, 0.06], [36.8, -0.16]]);
  const gaze = keys(N, [[0, 0], [16, 0], [17.8, 0.085], [20, 0.085], [22.6, 0]]);                                  // a glance at the bell before he rings again
  const OPEN = Array(N).fill(1); for (const [k, v] of Object.entries({ 0: 1.12, 1: 1.12, 2: 1.08, 3: 1.04, 4: 0.92, 5: 0.96, 7: 1.04, 8: 1.08, 9: 1.1, 10: 1.09, 11: 1.08, 12: 0.55, 13: 0.1, 14: 0.6, 15: 1.02, 16: 1.06, 17: 1.04, 23: 1.04, 30: 1.04, 31: 1.08, 32: 1.05, 35: 0.94, 36: 0.86, 37: 0.86, 38: 1.0, 39: 1.1 })) OPEN[k] = v;
  const leanR = (f) => lean(f) * D2R, tailF = follow(N, FPS, (f) => 2.6 * hopOf(f) - 0.55 * leanR(f), 2.3, 0.30);
  const tail = (f) => { const t = tailF(f) - 0.06; return t < -0.05 ? -0.05 - 0.16 * (1 - Math.exp((t + 0.05) / 0.16)) : 0.30 * (1 - Math.exp(-t / 0.30)); };
  const stub = follow(N, FPS, keys(N, [[0, 46], [1.8, 44], [4.4, -24], [8, -6], [18, -12], [20.6, -28], [22.4, 8], [27.6, -28], [30, 24], [33.5, -18], [37, -40], [38.6, 50]]), 5.5, 0.6);

  function pose(f) { // the bell in the world: the hand goes in while the bell flies out, like cracking a whip
    const th = swing(f), u = clamp(th / 34, -0.4, 1.1), h = hopOf(f), wait = win(f, N, 6, 10, 18, 21);
    return { th: th * D2R, hand: [1.04 - 0.18 * u + 0.52 * Math.max(0, -u) + 0.02 * wait + 0.05 * win(f, N, 33.5, 36, 37.4, 39.4), 2.42 + 0.12 * u + h * 0.8 - 0.05 * wait, 1.12 - 0.30 * clamp(u) - 0.10 * wait], ps: clap(f) * D2R };
  }
  const S0 = 1.08, PITCH = 30 * D2R;
  function uniforms(f, hold = f) {
    const b = pose(f), s = Math.sin(b.th), c = Math.cos(b.th), up = [-s, c * Math.cos(PITCH), -c * Math.sin(PITCH)], sd = [c, s * Math.cos(PITCH), -s * Math.sin(PITCH)], hp = hopOf(hold), air = clamp(hp / 0.10), y = sy(hold), yw = yaw(hold), lr = leanR(hold);
    const plant = (x, z) => (Math.cos(yw) * x + Math.sin(yw) * z) * Math.sin(lr) * (1 - 0.6 * air), a = 0.05 * air;
    const rig = K.clawd({ x: -0.88 + 0.08 * win(hold, N, 5, 9, 19, 23) + 0.17 * win(hold, N, 33.5, 36, 37.4, 39.4), y: hp, lean: lr, yaw: yw, sx: 1 / Math.sqrt(y), sy: y, kick: 0.05 * air, legs: [plant(-0.88, 0.32), plant(0.88, 0.32), plant(-0.35, -0.24) + a, plant(0.35, -0.24) + a],
      eyes: { x: gaze(hold), y: 0.02, open: OPEN[Math.round(wrap(hold, N)) % N] }, armL: { angle: stub(hold) * D2R, len: 0.52 + 0.14 * ss(5, 40, stub(hold)), shoulder: [-1.10, -0.05 + 0.16 * ss(5, 40, stub(hold)), 0.12] },
      armR: { hand: b.hand, shoulder: [0.98, 0.10, 0.32], grip: { ax: up, side: sd } }, hat: { y: 0.985, tail: tail(hold), lag: tail(hold - 2), squash: 0.6 * clamp(1 - y, 0, 0.12) } });
    return { ...K.camera({ scale: 0.91, x: -0.10, y: 2.0 }), ...K.STUDIO, ...rig.u, uHB: arr([...b.hand, S0, ...up, 0, ...sd, 0]), uHC: [Math.tan(b.ps), 0.06, 0, 0], uBrow: [brow(hold), worry(hold), clamp(brow(hold) / 0.2), 0] };
  }
  const SHARP = RINGS.map((r) => r.t);
  function subframes(f) { const g = wrap(f, N), sh = SHARP.includes(g) ? 0 : 0.4, px = Math.abs(swing(f + sh) - swing(f)) * D2R * 1.5 * 93 + Math.abs(clap(f + sh) - clap(f)) * D2R * 60; return K.blur(f, sh, px, uniforms); }

  // the "ding": arcs that stay where the bell rang
  function light(g, f, P) {
    for (const r of RINGS) { const a = wrap(f - r.t, N); if (a >= 4) continue;
      const u = uniforms(r.t), ax = -pose(r.t).th, H = Array.from(u.uHB.arr), m = P([0, 1, 2].map((i) => H[i] + H[4 + i] * (0.52 - 1.44) * S0)), k = Math.floor(a);
      for (const s of [ax, ax + Math.PI]) fx.rings(g, m[0], m[1], { ang: s, spread: r.sp, r0: 63 + a * 4, gap: 15, n: r.arcs, w: r.w * (1 - 0.14 * a), al: [1, 1, 0.85, 0.45][k] });
      if (a < 2) { const rim = P([0, 1, 2].map((i) => H[i] + (H[4 + i] * (0.10 - 1.44) + H[8 + i] * 0.50) * S0 + (i === 2 ? 0.35 : 0))); fx.glint(g, rim[0], rim[1], r.g * [1, 0.65][k], 1.80, [1, 0.8][k]); } } // the strike
  }
  K.scene({ name: 'claude-waiting', frames: N, fps: 25, glsl: GLSL, uniforms, subframes, fx: light });
})();
