/* codex-thinking: a gold light runs round the string of lamps like a loading ring and drags a fading tail of warm lamps behind it; the terminal thinks along with it.
 * The poster (0) is the thoughtful moment: the light slows down at the top right, the toy has its head tilted the other way, rises a little and looks up at it, one brow up.
 * Then the light is off, down the right side, along the bottom, up the left and back. Eyes lead, the body comes 2-3 frames later, the hat last.
 * The feet are this scene's own: they stay flat on the floor while the body leans on its legs. */
(() => { 'use strict';
  const K = window.KIT, { D2R, clamp, lerp, ss, wrap, win, keys, follow, arr, fx, glsl } = K, N = 40;
  // the lamps lose their mirror coat toward the rim: it caught single white pixels there
  const LAMP = 'm.sss=.6; m.emit=c*e'; if (!glsl.terminal.includes(LAMP)) throw new Error('codex-thinking: bulbM has changed in cast.js');
  const GLSL = glsl.common + glsl.face + glsl.hat + glsl.terminal.replace(LAMP, 'm.coat*=smoothstep(.10,.50,v); m.rough=mix(.55,m.rough,smoothstep(.10,.50,v)); ' + LAMP.replace('.6', '.6*smoothstep(.05,.40,v)')) + `
uniform vec4 uFt[4], uPop[4]; uniform vec4 uPopI; // feet: sole xyz, pitch | hips | the lit lamps swell: place in the body, radius | which lamp
vec3 toFoot(vec3 p,vec4 F){ vec3 l=p-F.xyz; float c=cos(uTS.w),s=sin(uTS.w); l.xz=vec2(c*l.x-s*l.z,s*l.x+c*l.z); l.yz=rot2(F.w)*(l.yz-vec2(0,-.26))+vec2(0,-.26); return l; }
float dFoot(vec3 p,vec4 F,vec3 hip){ vec3 l=toFoot(p,F);
  float shoe=sdRoundBox(l-vec3(0,.225,.08),vec3(.325,.225,.41),.215); vec3 an=F.xyz+vec3(0,.27,0); return smin(shoe,sdCapsule(p,hip,an,.168),.07); }
float dFeet(vec3 p){ float b=length(p-vec3(-.1,.5,.1))-1.45; if(b>.3) return b; return min(dFoot(p,uFt[0],uFt[2].xyz),dFoot(p,uFt[1],uFt[3].xyz))*.95; }
float dPop(vec3 q,out int id){ float d=9.; id=0; for(int i=0;i<4;i++){ float e=length(q-uPop[i].xyz)-uPop[i].w; if(e<d){ d=e; id=i; } } return d; }
float map(vec3 p){ int i; return min(min(dTerm(p),dFeet(p)),dPop(toTerm(p),i)*termK()); }
Mat material(vec3 p,inout vec3 n){ int i; float t=dTerm(p), f=dFeet(p), l=dPop(toTerm(p),i)*termK(); if(l<=min(t,f)){ int k=int(uPopI[i]+.5); float w=uTL[k].w; float warm=smoothstep(.62,.80,w), hot=smoothstep(1.0,1.36,w); return bulbM(mix(bulbC(k),vec3(1.,mix(.40,.50,hot),mix(.006,.03,hot)),warm),w*mix(1.,mix(.60,1.,hot),warm),n); } // the light is gold; as a lamp cools down behind it, its own colour comes back
  if(f<t){ vec4 F=dFoot(p,uFt[0],uFt[2].xyz)<dFoot(p,uFt[1],uFt[3].xyz)?uFt[0]:uFt[1]; return shoeM(toFoot(p,F).y); } return termM(p,n); }`;

  // ---- the light: head(f) = where it is, in lamps (2 = top right); it goes up by 12 a loop. It creeps past the top right (38..2) and is quickest along the bottom ---
  const START = 2, SPEED = (g) => 1 - 0.92 * win(g, N, 35, 38.6, 40.6, 44.4), RUN = (() => { const a = [0]; for (let i = 0; i < N * 20; i++) a.push(a[i] + SPEED((i + 0.5) / 20)); return a.map((v) => v / a[a.length - 1] * 12); })();
  const head = (f) => { const n = Math.floor(f / N), g = (f - n * N) * 20, i = Math.floor(g); return START + 0.08 + 12 * n + lerp(RUN[i], RUN[Math.min(i + 1, N * 20)], g - i); };
  const BASE = 0.27, glow = keys(12, [[-1.0 + 12, BASE], [-0.15 + 12, 1.4, 'ss'], [0.3, 1.4, 'lin'], [1.0, 1.06, 'ss'], [2.0, 0.84, 'lin'], [3.0, 0.60, 'lin'], [4.3, BASE, 'out']]), lampV = (f, i) => glow(head(f) - i); // the runner and three lamps that cool down behind it
  const at = (u) => K.bulbAt((u + 0.5) / 12), hop = (u, a = 0.18, b = 0.82) => { const n = Math.floor(u); return n + ss(a, b, u - n); }; // the eyes hop from lamp to lamp
  const eye = (f) => { const [x, y] = at(hop(head(f + 1.8))); return [x / 1.175, (y - 0.05) / 0.875]; };

  // ---- acting ----------------------------------------------------------------------------------
  const tilt = keys(N, [[0, -1.02, 'ss'], [3, -1.08, 'ss'], [11, 0.92, 'io'], [15, 0.80, 'ss'], [24, -0.92, 'io'], [28, -1.0, 'ss'], [34, -0.45, 'ss'], [38, -1.0, 'ss']]); // it follows the light, but at the top it tilts its head the other way: hm...
  const goX = follow(N, 20, tilt, 1.9, 0.55), goY = follow(N, 20, (f) => eye(f - 0.8)[1], 1.8, 0.45);
  const L = 5.8 * D2R, lean = (f) => L * goX(f), sy = (f) => 1.002 + 0.050 * goY(f), bodyY = (f) => 0.012 + 0.055 * goY(f);
  const liftL = (f) => ss(0.42, 0.95, goX(f)), liftR = (f) => ss(0.42, 0.95, -goX(f));
  const tail = follow(N, 20, (f) => 0.20 + 0.12 * goX(f - 1) - 0.8 * (goY(f + 0.5) - goY(f - 0.5)), 1.7, 0.26);
  const tick = (f) => { let a = 0; for (const t of [7, 15, 23, 31]) a += ss(t, t + 2.4, f) + (f > t + 2.4 ? 0.10 * Math.exp(-(f - t - 2.4)) * Math.sin((f - t - 2.4) * 2.4) : 0); return a * Math.PI / 4; };

  const X0 = -0.10, YAW = -0.24;
  function rigAt(f) { const g = wrap(f, N), s = sy(g), x = goX(g); return K.terminal({ x: X0 + 0.045 * x, y: bodyY(g), lean: lean(g), yaw: YAW + 0.055 * eye(g - 2)[0], sx: 1 / Math.sqrt(s), sy: s, feet: { liftL: 0.32, liftR: 0.32, fwdL: -0.22, fwdR: -0.22 }, key: tick(g),
    bulbs: (i) => lampV(g, i), hat: { x: -0.60, y: 1.05, tilt: lerp(14, 10, ss(0, -1, x)) * D2R, tail: tail(g), lag: tail(g - 2.5) } }); }
  function uniforms(f) {
    const g = wrap(f, N), rig = rigAt(g), up = [liftL(g), liftR(g)], c = Math.cos(YAW), s = Math.sin(YAW), F = [], H = [];
    [-1, 1].forEach((sd, i) => { const x = sd * 0.62, z = 0.02 + 0.10 * up[i]; F.push(X0 + c * x + s * z, 0.15 * up[i], -s * x + c * z, 0.30 * up[i]); H.push(...rig.toWorld([sd * 0.60, -0.92, -0.05]), 0); });
    const lit = Array.from({ length: 12 }, (_, i) => [lampV(g, i), i]).sort((a, b) => b[0] - a[0]).slice(0, 4), P = lit.flatMap(([v, i]) => [...at(i), 0.098 + 0.020 * ss(0.45, 1.0, v) + 0.034 * ss(0.95, 1.38, v)]);
    let q = [0, 0, 0], w = 0; for (const [v, i] of lit) { const k = v ** 3; at(i).forEach((a, j) => { q[j] += a * k; }); w += k; } q = q.map((v) => v / w);
    return { ...K.camera({ scale: 1.055, x: 0.015, y: 1.88 }), ...K.STUDIO, ...rig.u, uFt: arr([...F, ...H]), uPop: arr(P), uPopI: lit.map((l) => l[1]), uFlashP: [...rig.toWorld([q[0] * 1.03, q[1] * 1.03, q[2] + 0.34]), 0.14], uFlashC: [1.25, 0.95, 0.55] };
  }

  // ---- the glass ---------------------------------------------------------------------------------
  const M = K.MINT; // it ponders all the way round: one brow up, a small crooked mouth that wanders from side to side (an 'o' looked amazed; three typing dots looked like teeth at 80 px)
  const TINT = [[255, 60, 50], [255, 170, 40], [50, 225, 95], [90, 130, 255]].map((c) => (v) => c.map((q, j) => Math.round(lerp(q, [255, 162, 28][j], ss(0.62, 0.80, v)))).join(','));
  const browUp = keys(N, [[34.4, 0.10], [38.8, 1.12, 'ss'], [0.4, 1, 'ss'], [2.4, 1, 'ss'], [7.4, 0.10, 'ss']]);                         // the right brow: up while it wonders at the top
  const pill = (g, x, y, w, h) => { g.beginPath(); g.roundRect(x - w, y - h, 2 * w, 2 * h, Math.min(w, h)); g.fill(); };
  function face(g, f) {
    const [x, y] = eye(f), up = browUp(f), blink = win(f, N, 21, 22.6, 23.4, 25.4), op = 1 - 0.88 * blink, ex = 256 + 58 * x + 34 * up, ey = 240 - 32 * y + 6 * up, hm = Math.max(up, 0.50), side = lerp(clamp(1.5 * x, -1, 1), 1, clamp(up)); // hm: how doubtful it looks; side: where the mouth is pulled to
    g.save(); g.translate(256, 256); g.rotate(3.5 * D2R * x); g.translate(-256, -256); g.fillStyle = g.strokeStyle = g.shadowColor = M; g.shadowBlur = 24; g.lineCap = 'round';
    const hL = lerp(60, 42, hm) * op, hR = lerp(60, 66, hm) * op, near = 1 + 0.05 * x;
    pill(g, ex - 104, ey + lerp(0, 9, hm), 32 / near, Math.max(hL, 7)); pill(g, ex + 104, ey - lerp(0, 3, hm), 32 * near, Math.max(hR, 7));
    g.lineWidth = 17; // brows: the left one stays low and flat, the right one goes up
    const brow = (cx, cy, w, rise, bend) => { g.beginPath(); g.moveTo(cx - w, cy + rise); g.quadraticCurveTo(cx, cy - bend, cx + w, cy - rise); g.stroke(); };
    brow(ex - 104, ey - 88 + 31 * hm + 10 * blink, 35, -6, -3); brow(ex + 104, ey - 81 - 9 * hm + 14 * blink, 34, -3, 13); // both ride on top of their eye, with a clear gap
    const mx = 256 + 54 * x + 52 * side, my = ey + 103, t = -0.24 * side, c = Math.cos(t) * 33, z = Math.sin(t) * 33; // the mouth: a short crooked line
    g.beginPath(); g.moveTo(mx - c, my - z); g.quadraticCurveTo(mx, my - 5, mx + c, my + z); g.stroke();
    g.restore();
  }
  function screen(g, f) {
    K.termGlass(g);
    for (let i = 0; i < 12; i++) { const v = lampV(f, i), k = ss(0.60, 1.42, v); if (k < 0.03) continue; const a = at(i), px = 256 + a[0] * 248.5, py = 256 - (a[1] - 0.05) * 248.5, c = g.createRadialGradient(px, py, 20, px, py, 190); g.save(); g.globalCompositeOperation = 'lighter'; c.addColorStop(0, `rgba(${TINT[i % 4](v)},${0.62 * k})`); c.addColorStop(0.45, `rgba(${TINT[i % 4](v)},${0.20 * k})`); c.addColorStop(1, `rgba(${TINT[i % 4](v)},0)`); g.fillStyle = c; g.fillRect(0, 0, 512, 512); g.restore(); } // the light shines on the glass
    face(g, f); K.termSheen(g);
  }
  function light(g, f, P) { const r = rigAt(f), h = head(f), spot = (u) => { const a = at(u); return P(r.toWorld([a[0], a[1], a[2] + 0.12])); };
    { const Lt = 2.1 + 0.7 * (1 - win(f, N, 36, 39, 42, 45)), n = 60, hh = hop(h, 0.25, 0.75), pts = Array.from({ length: n + 1 }, (_, i) => { const q = at(hh - Lt * (1 - i / n)); return P(r.toWorld([q[0], q[1] - 0.005, q[2]])); }); // the light's own trail along the string; it leaves out the lamps themselves
      g.lineCap = 'butt'; for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, [p, q] = [pts[i], pts[i + 1]], u = hh - Lt * (1 - k); if (Math.abs(u - Math.round(u)) < 0.21 + 0.05 * (Math.abs(u - hh) < 0.5)) continue; const e = 0.4 / Math.max(0.4, Math.hypot(q[0] - p[0], q[1] - p[1])); g.strokeStyle = `rgba(255,${Math.round(128 + 50 * k)},${Math.round(10 + 30 * k)},${0.92 * ss(0, 0.75, k)})`; g.lineWidth = 3 + 7 * k; g.beginPath(); g.moveTo(...p); g.lineTo(q[0] + (q[0] - p[0]) * e, q[1] + (q[1] - p[1]) * e); g.stroke(); } }
    for (let i = 0; i < 12; i++) { const v = lampV(f, i); if (v < 0.5) continue; const k = ss(0.5, 1.42, v), p = spot(i), R = 24 + 26 * k, hot = ss(1.0, 1.35, v);
      const c = g.createRadialGradient(...p, 6, ...p, R); c.addColorStop(0, `rgba(${TINT[i % 4](v)},${lerp(0.12, 0.55, hot) * k})`); c.addColorStop(0.45, `rgba(${TINT[i % 4](v)},${lerp(0.30, 0.20, hot) * k})`); c.addColorStop(1, `rgba(${TINT[i % 4](v)},0)`); g.fillStyle = c; g.beginPath(); g.arc(...p, R, 0, 7); g.fill(); }
    const n = Math.round(h), off = Math.abs(h - n), p = spot(n), rest = win(f, N, 36, 39, 42, 45); fx.glint(g, p[0], p[1], (34 + 14 * rest) * (1 - ss(0.25, 0.5, off)), 0.12, 1, [1, 0.8]); }
  K.scene({ name: 'codex-thinking', frames: N, fps: 20, glsl: GLSL, uniforms, screen, fx: light });
})();
