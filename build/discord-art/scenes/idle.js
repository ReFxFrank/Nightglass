/* idle: the Nightglass mark as a snow globe. A calm night: big flakes sink, the mint lamp burns down, a shooting star falls on the ring,
 * its light runs along the ring under the hat, all the way round to the lamp, and the lamp glows up again. */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, wrap, win, keys, follow, fx, glsl } = K, N = 48, FPS = 1000 / 60;

  // the shared globe with a plumper snow roof and the window's light on the snow
  const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('globe part not found: ' + a.slice(0, 40)); return s.replace(a, () => b); };
  let GLOBE = glsl.globe;
  GLOBE = swap(GLOBE, 'float roof=max(dot(vec2(abs(r.x),r.y)-vec2(0.,.30),vec2(e.x,e.y)),abs(r.z)-.31); roof=max(max(roof,-(dot(vec2(abs(r.x),r.y)-vec2(0.,.17),vec2(e.x,e.y)))),abs(r.x)-.37); roof=(roof-.035)*.9;',
    'float ra=dot(vec2(sqrt(r.x*r.x+.0024),r.y)-vec2(0.,.335),e), roof=smax(ra,abs(r.z)-.30,.10); roof=(smax(smax(roof,-(ra+.115),.07),abs(r.x)-.375,.12)-.035)*.85;');
  GLOBE = swap(GLOBE, 'm.emit=vec3(.10,.11,.20)*uOM.z; return m; }', 'vec2 wl=vec2(q.x+.31,(q.y+.64)*(q.y>-.64?1.6:1.))/vec2(.27,.17); m.emit=vec3(.10,.11,.20)*uOM.z+vec3(.62,.27,.04)*uOM.y*exp(-dot(wl,wl)*1.6); return m; }');
  // flakes behind the house are small and lilac: the white roof stays a clean shape in front of them
  GLOBE = swap(GLOBE, 'if(fl<=i+1e-4){ Mat m=snowM(); m.emit=vec3(.42,.46,.60)*uOM.z; return m; }', 'if(fl<=i+1e-4){ float far=smoothstep(-.18,-.32,q.z); Mat m=snowM(); m.alb=mix(m.alb,S(.80,.75,1.),far); m.emit=mix(vec3(.42,.46,.60),vec3(.25,.22,.46),far)*uOM.z; return m; }');
  // the sky's dots: staggered instead of in rows, fewer, none beside the moon
  GLOBE = swap(GLOBE, 'vec2 g=q.xy*5.2, gi=floor(g); vec3 r=h33(vec3(gi,3.));', 'vec2 g=q.xy*5.2; g.y+=fract(floor(g.x)*.618)*1.; vec2 gi=floor(g); vec3 r=h33(vec3(gi,3.));');
  GLOBE = swap(GLOBE, 'step(.60,r.z)*step(-.05,y);', 'step(.78+.13*smoothstep(-.02,-.22,q.x),r.z)*step(.05,y)*smoothstep(.22,.26,length(mo));');
  // the socket: a soft sheen on the collar, no loose glints in the gap behind it
  GLOBE = swap(GLOBE, 'Mat m=glossM(S(.13,.12,.17)); m.rough=.22; return m; }', 'Mat m=glossM(S(.13,.12,.17)); m.rough=.22; if(length(q.xy-OP.xy)>.462){ m.rough=.6; m.coat=0.; } return m; }');
  const GLSL = glsl.common + glsl.face + glsl.hat + GLOBE + `
float map(vec3 p){ return dGlobe(p); }
Mat material(vec3 p,inout vec3 n){ return globeM(p,n); }`;

  // ---- the night ---------------------------------------------------------------------------
  // seven lanes, two flakes each: in one loop a flake sinks half a lane and takes the place of the next. x, top, end, radius, z, start
  // three big ones in front, beside house and fir; four small ones far behind. Placed by out/idle-lanes2.mjs: nothing ever touches the moon,
  // the tree's star or the shooting star, no front flake touches the house, and the poster has all outlines free
  const LANES = [[-0.97, 0.435, -0.411, 0.088, 0.10, 0.426], [1.045, 0.482, -0.273, 0.084, 0.08, 0.895], [0.855, 0.884, -0.12, 0.072, 0.12, 0.991], [-0.818, 0.579, -0.145, 0.058, -0.72, 0.472], [-0.592, 0.898, -0.085, 0.062, -0.72, 0.365], [-0.338, 0.902, -0.022, 0.056, -0.72, 0.884], [0.063, 0.958, -0.113, 0.06, -0.72, 0.109]];
  // a far flake melts away just above the roof and the chimney, so nothing ever sits on the house
  const overRoof = (x, y, z) => { if (z > -0.3) return 1; const top = Math.max(0.35 - 0.8 * Math.abs(x + 0.36), x > -0.25 && x < -0.02 ? 0.45 : -1); return lerp(1, ss(0.05, 0.19, y + 0.113 - top), ss(-0.80, -0.73, x) * (1 - ss(0.20, 0.28, x))); };
  const flakes = (f) => LANES.flatMap(([x, a, b, r, z, s], i) => [0, 1].map((k) => { const p = wrap((k + f / N + s) / 2, 1); const X = x + 0.055 * Math.sin(TAU * (p * 1.5 + s)), Y = lerp(a, b, p), Z = z > 0 ? z : -clamp(0.8 * Math.sqrt(Math.max(0, 1.44 - X * X - Y * Y)), 0.34, 0.72); return [X, Y, Z, r * ss(0, 0.10, p) * (1 - ss(0.91, 1, p)) * overRoof(X, Y, Z)]; }));
  const lamp = keys(N, [[0, 1.25], [3, 1.22, 'ss'], [27, 0.12, 'io'], [40, 0.13, 'ss'], [45, 1.38, 'io']]);
  const candle = (f) => 1.02 + 0.05 * Math.sin(TAU * 3 * f / N) + 0.045 * Math.sin(TAU * 7 * f / N + 1);
  const rock = () => 0;                                                                        // it stands still: a rocking globe costs the whole picture its sharpness
  const draught = keys(N, [[4, -0.035, 'io'], [22, 0.12, 'io'], [30, 0.105, 'ss']]);              // only the hat's tail moves in the draught
  const hop = keys(N, [[28, 0], [29.5, -0.018, 'io'], [32, 0.075, 'out'], [34.5, -0.016, 'in'], [37, 0, 'ss']]);              // the light slips through under the hat and lifts it for a moment
  const tail = follow(N, FPS, (f) => 0.02 + 1.15 * draught(f) + 1.6 * Math.max(0, hop(f)), 0.75, 0.22);
  const rig = (f) => K.globe({ x: 0.12, lean: rock(f), lamp: lamp(f), window: candle(f), flakes: flakes(f), hat: { tail: tail(f), lag: tail(f - 3), lift: hop(f) } });

  function uniforms(f, hold = f) { const r = rig(hold), L = lamp(hold), p = r.toWorld([1.10, -0.92, 0.95]);
    return { ...K.camera({ scale: 1.03, x: 0, y: 1.95 }), ...K.STUDIO, ...r.u, uFlashP: [...p, 0.2], uFlashC: [0.10 * L * L, 0.62 * L * L, 0.40 * L * L] }; }

  // ---- light: smoke, the shooting star, the light that runs along the ring --------------------
  function smoke(g, f, at) { // a curl that climbs from the chimney; the wave travels up once a loop
    const n = 26, L = [], M = []; for (let i = 0; i <= n; i++) { const u = i / n, x = -0.165 + 0.12 * u + 0.070 * Math.sqrt(u) * Math.sin(TAU * (0.85 * u - f / N)), y = 0.35 + 0.50 * u, w = (0.026 + 0.075 * u) * Math.sqrt(Math.min(1, (1 - u) * 4)); L.push(at(x - w, y, -0.39)); M.unshift(at(x + w, y, -0.39)); }
    const a = at(-0.165, 0.35, -0.39), b = at(-0.10, 0.85, -0.39), c = g.createLinearGradient(...a, ...b); c.addColorStop(0, 'rgba(206,198,252,.55)'); c.addColorStop(0.5, 'rgba(186,176,246,.36)'); c.addColorStop(1, 'rgba(186,176,246,0)');
    g.fillStyle = c; g.beginPath(); [...L, ...M].forEach((q) => g.lineTo(...q)); g.closePath(); g.fill(); }
  function sheen(g, at, deg, half, al) { if (al <= 0.01) return; for (const [k, a] of [[1, 0.24], [0.72, 0.34], [0.42, 0.90]]) { const n = 24, L = [], M = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, t = Math.max(-17, deg + u * half * (0.6 + 0.4 * k)) * D2R, w = 0.082 * k * Math.pow(1 - u * u * 0.999, 0.8) * ss(-17, -5, t / D2R); L.push(at(Math.cos(t) * (1.475 + w), Math.sin(t) * (1.475 + w), 0.30)); M.unshift(at(Math.cos(t) * (1.475 - w), Math.sin(t) * (1.475 - w), 0.30)); }
      g.save(); g.globalAlpha = a * al; g.fillStyle = '#ffffff'; g.beginPath(); [...L, ...M].forEach((q) => g.lineTo(...q)); g.closePath(); g.fill(); g.restore(); } }
  const FALL = [21, 28], RUN = [28, 43];
  function light(g, f, P) { const r = rig(f), at = (x, y, z) => P(r.toWorld([x, y, z])), h = wrap(f, N);
const behind = (draw) => { g.save(); g.beginPath(); g.rect(0, 0, 512, 512); for (const [x, y, z, q] of flakes(f)) if (q > 0.005 && z > -0.3) { const c = at(x, y, z), e = at(x + q, y, z); g.moveTo(c[0] + (e[0] - c[0]), c[1]); g.arc(c[0], c[1], Math.abs(e[0] - c[0]), 0, 7); g.closePath(); } g.clip('evenodd'); draw(); g.restore(); };   // the near flakes fall in front of the sky
    behind(() => smoke(g, f, at)); K.globeShine(g, P, r);
    if (h >= FALL[0] && h < FALL[1]) { const u = (h - FALL[0] + 0.5) / (FALL[1] - FALL[0]), q = (v) => at(lerp(0.34, -1.16, v), 1.10 - 0.26 * v - 0.34 * v * v, 0.02), o = clamp(u * 4) * clamp((1 - u) * 5 + 0.4); behind(() => { fx.needle(g, q(u), q(Math.max(0, u - 0.46)), 4.0 * o, 1, o); const e = q(u); fx.twinkle(g, e[0], e[1], 14 * o, 0.3); }); }
    const hit = h - FALL[1]; if (hit >= 0 && hit < 4) { const e = at(-1.24, 0.40, 0.25); fx.glint(g, e[0], e[1], [26, 34, 24, 12][Math.floor(hit)], 0.2 + 0.08 * hit, [0.9, 1, 0.8, 0.5][Math.floor(hit)]); }
    if (h >= RUN[0] && h <= RUN[1] + 1) { const u = ss(RUN[0] - 1, RUN[1], h), d = lerp(166, -20, u); sheen(g, at, d, 18, ss(RUN[0] - 1, RUN[0] + 1, h) * (1 - ss(RUN[1] - 4, RUN[1] + 0.5, h)) * Math.max(ss(145, 152, d), ss(106, 96, d))); } }
  K.scene({ name: 'idle', frames: N, fps: 1000/60, glsl: GLSL, uniforms, fx: light });
})();
