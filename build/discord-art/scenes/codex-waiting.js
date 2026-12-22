/* codex-waiting: the wind-up terminal is a twin-bell alarm clock. Two alarms (it hops, rattles and rings), then it holds still
 * and looks at you, hoping. Beats: crouch 36, hop 37-3 (peak = poster, frame 0), rattle to 9, crouch 12, hop 14-20, rattle to 24,
 * the shout closes to a smile 25-28, hopeful hold 28-34 with a blink and two toe taps. The alarmed face stays from 38 through 24. */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, wrap, win, keys, follow, fx, glsl } = K, N = 40, FPS = 25;
  const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('terminal part not found: ' + a.slice(0, 40)); return s.replace(a, () => b); };

  // the kit's feet are rigid with the body; here each one can also turn about its ankle (toes down, legs apart)
  const FOOT = 'vec3 l=vec3(abs(q.x)-.62,q.y+TCY-(L?uTF.x:uTF.y),q.z-(L?uTF.z:uTF.w));';
  let TERM = swap(glsl.terminal, 'float dTermFeet(vec3 q){ bool L=q.x<0.; ' + FOOT, `uniform vec4 uToe; // toes down L R, splay L R
vec3 toShoe(vec3 q){ bool L=q.x<0.; ${FOOT} l.y-=.52; l.xy=rot2(L?uToe.z:uToe.w)*l.xy; l.yz=rot2(L?uToe.x:uToe.y)*l.yz; l.y+=.52; return l; }
float dTermFeet(vec3 q){ vec3 l=toShoe(q);`);
  TERM = swap(TERM, 'shoeM(q.y+TCY-(q.x<0.?uTF.x:uTF.y))', 'shoeM(toShoe(q).y)');

  const GLSL = glsl.common + glsl.face + glsl.hat + TERM + `
uniform vec4 uBA, uBB; // each bell in the toy's space: foot of its stem x y z, tilt
const float BR=.575;
vec3 toGong(vec3 q,vec4 b){ q-=b.xyz; q.xy=rot2(-b.w)*q.xy; q.y-=.25; return q; }          // y = 0 is the mouth
float dGong(vec3 g){ float r=length(g.xz), y=g.y; vec2 e=vec2(r,y*(y>0.?.91:1.));
  float o=length(e)-BR, i=length(vec2(r,y+.02))-(BR-.075), d=smax(smax(o,-y,.03),-i,.02);
  d=min(d,length(vec2(r-BR+.010,y-.030))-.060);                                              // the thick lip
  float cap=min(sdCyl(g-vec3(0,.650,0),.150,.030,.028),length((g-vec3(0,.683,0))*vec3(1.,1.15,1.))-.085);  // washer and nut
  return min(d,cap)*.9; }
float dStem(vec3 g){ return min(sdCapsule(g,vec3(0,-.40,0),vec3(0,.45,0),.095),sdCyl(g-vec3(0,-.24,0),.19,.05,.045)); }
float dBells(vec3 q){ vec3 a=toGong(q,uBA), b=toGong(q,uBB); float x=length(a-vec3(0,.12,0))-.80, z=length(b-vec3(0,.12,0))-.80; if(x<.25) x=min(dGong(a),dStem(a)); if(z<.25) z=min(dGong(b),dStem(b)); return min(x,z); }
float map(vec3 p){ return min(dTerm(p),dBells(toTerm(p))*termK()); }
// polished gold: a narrow streak of light runs down the dome from the nut to the lip, a thin one follows the lip
Mat bellM(vec3 q,vec3 p,inout vec3 n){ vec3 a=toGong(q,uBA), b=toGong(q,uBB), g=length(a)<length(b)?a:b; Mat m=goldSoftM(); m.alb=S(1.,.755,.27); m.metal=.80; m.rough=.13;
  float r=length(g.xz), el=atan(g.y,r), az=atan(g.x,g.z), w=.20*sqrt(clamp((el-.20)*(1.22-el)*3.9,0.,1.));
  float s=smoothstep(w,w*.62,abs(az+.42)*cos(el*.55))*step(.20,el)*step(el,1.22);
  m.emit+=vec3(1.,.93,.70)*s*1.5; return m; }
Mat material(vec3 p, inout vec3 n){ if(dBells(toTerm(p))*termK()<dTerm(p)) return bellM(toTerm(p),p,n); return termM(p,n); }`;

  // ---- acting ----------------------------------------------------------------------------
  const HOPS = [[0, 1], [17, 1]], T = 3, H = 0.34;                                            // peak frame; three frames up, three down
  const near = (f, c) => wrap(f - c + N / 2, N) - N / 2;
  const hop = (f) => HOPS.reduce((s, [c, k]) => { const t = near(f, c) / T; return s + (Math.abs(t) < 1 ? k * H * (1 - t * t) : 0); }, 0);
  const ring = (f) => Math.max(win(f, N, 37, 38, 47.5, 51), win(f, N, 14, 15, 22, 26));    // how hard it rings, 0..1
  const phase = (f) => { const g = wrap(f, N); return g > 12 && g < 33 ? g - 17 : near(g, 0); };
  const rattle = (f) => ring(f) * Math.sin(TAU * phase(f) / 3);
  const SY = keys(N, [[0, 1.015], [2.7, 1.05], [4, 0.88, 'out'], [6.4, 1.035], [8.5, 0.99], [10, 1], [12.6, 0.905], [14.3, 1.07, 'out'], [17, 1.015], [19.7, 1.05], [21, 0.88, 'out'], [23.8, 1.035], [25.6, 0.985], [27.5, 1.012], [34.0, 1.012], [36.2, 0.89], [37.4, 1.07, 'out']]);
  const LEAN = keys(N, [[0, 5.5], [4, 1], [9, 0], [12.5, 1.5], [17, -5], [21, -1], [23.5, 0], [27.5, 5.6, 'back'], [34, 5.6], [36.4, -2]]);
  const vy = (f) => (hop(f + 0.5) + 2.4 * SY(f + 0.5)) - (hop(f - 0.5) + 2.4 * SY(f - 0.5));
  // planted feet stay flat on the floor when the body tilts; in the hold the free foot taps twice, heel down
  const SIDE = keys(N, [[0, -0.12], [3.4, 0], [13.6, 0], [17, 0.13], [20.4, 0], [36.8, 0]]);          // in the air it turns about its middle, not about its feet
  const TAP = keys(N, [[27, 0], [28.4, 1, 'out'], [29.4, 0, 'in'], [31.3, 0], [32.6, 1, 'out'], [33.6, 0, 'in']]);
  const DANGLE = follow(N, FPS, (f) => clamp(hop(f) / 0.12), 5.5, 0.45);                              // the feet hang a moment later than the body rises
  const tail = follow(N, FPS, (f) => clamp(-2.6 * vy(f), -0.10, 0.20) + 0.04 * rattle(f), 2.6, 0.26);
  const swing = (f) => clamp(tail(f), -0.14, 0.20);

  function pose(f) {
    const r = rattle(f), k = ring(f), sy = SY(f), y = hop(f), air = clamp(y / 0.09), dg = clamp(DANGLE(f), 0, 1.15) * clamp(y / 0.05), step = (1 - air) * k * 0.075, s = Math.sin(TAU * phase(f) / 3), lean = (LEAN(f) + 2.4 * r) * D2R, flat = (1 - air) * 0.62 * Math.sin(lean), side = near(f, 17) > -6 && near(f, 17) < 6 ? -1 : 1, lo = -0.13 * dg, hi = -0.05 * dg;
    const R = K.terminal({ x: -0.05 + SIDE(f) + 0.032 * r, y, lean, yaw: -0.20, sy, sx: 1 / Math.pow(sy, sy < 1 ? 0.72 : 0.85),
      feet: { liftL: (side > 0 ? lo : hi) + step * Math.max(0, s) - flat + 0.05 * TAP(f), liftR: (side > 0 ? hi : lo) + step * Math.max(0, -s) + flat, fwdL: 0.05 * dg, fwdR: 0.02 * dg },
      key: 0.10 + 0.22 * r, bulbs: lamps(f), glass: 1 + 0.08 * k,
      hat: { x: 0.13, y: 1.07, z: 0, s: 0.62, tilt: -5 * D2R, tail: swing(f), lag: swing(f - 2), len: 1.72, bend: 136 * D2R, squash: 0.5 * Math.max(0, 1 - sy) } });
    const dn = -13 * D2R * dg, up = 25 * D2R * dg, tap = 20 * D2R * TAP(f); // one foot trails, the other kicks: its sole shows that it is off the floor
    R.u.uToe = [(side > 0 ? dn : up) + tap, side > 0 ? up : dn, 8 * D2R * dg, 8 * D2R * dg]; return R;
  }
  function lamps(f) { const k = ring(f), on = 0.5 + 0.5 * Math.cos(TAU * phase(f) / 6); return lerp(0.55, 0.25 + 0.95 * ss(0.3, 0.7, on), k); }
  const BELL = [1.19, 0.97, -0.20, 30 * D2R];
  const HUM = (f) => win(f, N, 23, 25, 26, 32) * 0.035;                                       // the bells tremble a little after the last ring
  const jig = (f) => (0.13 * ring(f) + HUM(f)) * Math.sin(TAU * phase(f) / 3 + 2.2);
  function uniforms(f) { const j = jig(f), R = pose(f); return { ...K.camera({ scale: 1.0, x: 0.045, y: 2.11 }), ...K.STUDIO, ...R.u, uBA: [-BELL[0], BELL[1], BELL[2], BELL[3] + j], uBB: [BELL[0], BELL[1], BELL[2], -BELL[3] + j] }; }
  const subframes = (f) => { const k = ring(f), p = ((Math.round(phase(f)) % 3) + 3) % 3; return k < 0.3 || p === 0 ? [uniforms(f)] : K.blur(f, 0.14, 12, uniforms); };

  // ---- the face: SHOUT 1 = alarmed, 0 = the hopeful smile; two in-betweens each way --------------
  const SHOUT = { 25: 0.72, 26: 0.45, 27: 0.16, 28: 0, 29: 0, 30: 0, 31: 0, 32: 0, 33: 0, 34: 0, 35: 0.14, 36: 0.45, 37: 0.74 };
  const OPEN = { 11: 0.95, 12: 0.88, 13: 0.95, 28: 1.04, 29: 0.55, 30: 0.1, 31: 0.6, 32: 1.05, 33: 1.1, 34: 1.08, 35: 0.98, 36: 0.86, 37: 0.96 };
  function screen(g, f) {
    const i = wrap(Math.round(f), N), m = SHOUT[i] ?? 1, X = 247; K.termGlass(g);
    K.termFace(g, { eyes: { x: -10, y: 0, open: OPEN[i] ?? 1 }, size: lerp(1.14, 1.24, ss(0, 1, m)), cy: lerp(226, 218, m), mouth: '' });
    g.save(); g.fillStyle = g.strokeStyle = g.shadowColor = K.MINT; g.shadowBlur = 26; g.lineCap = 'round'; g.lineWidth = 19; g.beginPath();
    if (m > 0.6) { const q = ss(0.6, 1, m) * (i >= 10 && i <= 14 ? 0.72 : 1), rx = lerp(25, 42, q), ry = lerp(13, 36 + 9 * Math.abs(Math.cos(TAU * phase(f) / 6)), q); g.ellipse(X, 343, rx, ry, 0, 0, 7); g.fill(); if (q > 0.3) { g.fillStyle = '#0a4d40'; g.shadowBlur = 0; g.beginPath(); g.ellipse(X, 346, rx * 0.5, ry * 0.46, 0, 0, 7); g.fill(); } }
    else { const u = m / 0.45, w = lerp(39, 23, u), d = lerp(25, 0, u), y = lerp(341, 336, u); g.moveTo(X - w, y - d); g.quadraticCurveTo(X, y + d, X + w, y - d); g.stroke(); }
    const b = win(f, N, 26.5, 28.5, 34, 36); if (b > 0.05) { g.globalAlpha = b; g.lineWidth = 17; for (const v of [-1, 1]) { g.beginPath(); g.moveTo(X + v * 150, 136 - 6 * b); g.quadraticCurveTo(X + v * 122, 124 - 10 * b, X + v * 98, 122 - 18 * b); g.stroke(); } }  // pleading brows
    g.restore(); K.termSheen(g);
  }

  // ---- the ringing, drawn as light ---------------------------------------------------------
  function light(g, f, P) {
    const k = ring(f), R = pose(f), j = jig(f);
    if (k > 0.05) for (const sd of [-1, 1]) { const t = sd * BELL[3], c = P(R.toWorld([sd * BELL[0] + Math.sin(t) * 0.42, BELL[1] + Math.cos(t) * 0.42, BELL[2]])), ph = wrap(phase(f) / 4 + 0.5, 1);
      for (let i = 0; i < 3; i++) { const q = i + ph, al = k * ss(0, 0.45, q) * (1 - ss(1.4, 2.05, q)); fx.rings(g, c[0], c[1], { ang: -Math.PI / 2 + sd * 0.90, spread: 0.52, r0: 63 + 11.5 * q, n: 1, w: 10, al }); } }
    const gl = Math.max(1 - Math.abs(near(f, 0)) / 2.2, 1 - Math.abs(near(f, 17)) / 2.2);       // at the top of each hop the lip of the right bell flashes
    if (gl > 0) { const t = -BELL[3] + j, l = [-0.50, 0.29], q = [BELL[0] + l[0] * Math.cos(t) - l[1] * Math.sin(t), BELL[1] + l[0] * Math.sin(t) + l[1] * Math.cos(t), BELL[2] + 0.30], c = P(R.toWorld(q)); fx.glint(g, c[0], c[1], 32 * gl, 0.15, 1); }
  }
  K.scene({ name: 'codex-waiting', frames: N, fps: 25, glsl: GLSL, uniforms, subframes, screen, fx: light });
})();
