/* codex-working: the wind-up terminal marches on the spot while it types.
 * Four steps a loop, landings on 5, 16, 25, 34. Three are brisk; the one on 5 is the accent: the left foot goes up high (the poster, 0, is that moment),
 * hangs, and stomps the "enter" key: deep squash, eyes shut tight, all lamps flash, the hat hops off and lands late.
 * w = "step time": the same march with landings on 5, 15, 25, 35. Every landing scrolls the code one row, the next line is typed on the way up and the eyes read along it.
 * The key turns evenly through the steps. The feet are this scene's own: flat on the floor when the body leans, toes up in the air. */
(() => { 'use strict';
  const K = window.KIT, { D2R, clamp, lerp, ss, wrap, keys, follow, outCubic, arr, fx, glsl } = K, N = 40, FPS = 25;
  // the lamps lose their mirror coat toward the rim: it caught single white pixels there
  const LAMP = 'm.sss=.6; m.emit=c*e'; if (!glsl.terminal.includes(LAMP)) throw new Error('codex-working: bulbM has changed in cast.js');
  const GLSL = glsl.common + glsl.face + glsl.hat + glsl.terminal.replace(LAMP, 'm.coat*=smoothstep(.10,.50,v); m.rough=mix(.55,m.rough,smoothstep(.10,.50,v)); ' + LAMP.replace('.6', '.6*smoothstep(.05,.40,v)')) + `
uniform vec4 uFt[4]; // left, right: xyz of the sole's middle, pitch (toes up) | hip xyz
vec3 toFoot(vec3 p,vec4 F){ vec3 l=p-F.xyz; float c=cos(uTS.w),s=sin(uTS.w); l.xz=vec2(c*l.x-s*l.z,s*l.x+c*l.z); l.yz=rot2(F.w)*(l.yz-vec2(0,-.26))+vec2(0,-.26); return l; }
float dFoot(vec3 p,vec4 F,vec3 hip){ vec3 l=toFoot(p,F);
  float shoe=sdRoundBox(l-vec3(0,.225,.08),vec3(.325,.225,.41),.215); vec3 an=F.xyz+vec3(0,.27,0); return smin(shoe,sdCapsule(p,hip,an,.168),.07); }
float dFeet(vec3 p){ float b=length(p-vec3(-.1,.5,.1))-1.45; if(b>.3) return b; return min(dFoot(p,uFt[0],uFt[2].xyz),dFoot(p,uFt[1],uFt[3].xyz))*.95; }
float map(vec3 p){ return min(dTerm(p),dFeet(p)); }
Mat material(vec3 p,inout vec3 n){ if(dFeet(p)<dTerm(p)){ vec4 F=dFoot(p,uFt[0],uFt[2].xyz)<dFoot(p,uFt[1],uFt[3].xyz)?uFt[0]:uFt[1]; return shoeM(toFoot(p,F).y); } return termM(p,n); }`;

  // ---- acting ------------------------------------------------------------------------------
  const LAND = [5, 16, 25, 34, 45], w = (f) => { const g = wrap(f - 5, N) + 5, i = g < 16 ? 0 : g < 25 ? 1 : g < 34 ? 2 : 3; return 5 + 10 * (i + (g - LAND[i]) / (LAND[i + 1] - LAND[i])); }; // 5..45
  const K40 = (list) => { const k = keys(N, list.map(([a, b, c]) => [a % N, b, c])); return (f) => k(w(f)); };
  const X0 = -0.10, YAW = -0.24, L = 5.6 * D2R, step = (f) => wrap(w(f) - 5, 10);
  const upL = K40([[5, 0, 'in'], [16.2, 0, 'lin'], [19.1, 0.19, 'ss'], [21.6, 0.19, 'lin'], [25, 0, 'in'], [36.0, 0, 'lin'], [39.2, 0.30, 'ss'], [41.9, 0.325, 'ss']]);
  const upR = K40([[15, 0, 'in'], [26.2, 0, 'lin'], [29.1, 0.19, 'ss'], [31.6, 0.19, 'lin'], [35, 0, 'in'], [7.4, 0, 'lin'], [10.2, 0.19, 'ss'], [12.0, 0.19, 'lin']]);
  const ptL = K40([[4.2, 0.30, 'io'], [5.3, 0, 'in'], [15.6, 0, 'lin'], [16.9, -0.16, 'io'], [19.2, 0.44, 'io'], [22, 0.40, 'lin'], [24.2, 0.28, 'io'], [25.5, 0, 'in'], [35.4, 0, 'lin'], [36.9, -0.20, 'io'], [39.4, 0.52, 'io'], [42, 0.50, 'lin']]);
  const ptR = K40([[14.2, 0.28, 'io'], [15.5, 0, 'in'], [25.6, 0, 'lin'], [26.9, -0.16, 'io'], [29.2, 0.44, 'io'], [32, 0.40, 'lin'], [34.2, 0.28, 'io'], [35.5, 0, 'in'], [6.8, 0, 'lin'], [8.0, -0.16, 'io'], [10.2, 0.44, 'io'], [12, 0.40, 'lin']]);
  const lean = K40([[39.4, L * 1.12, 'ss'], [42.4, L * 1.12, 'ss'], [9.2, -L * 0.85, 'ss'], [12.2, -L * 0.76, 'ss'], [18.8, L * 0.85, 'ss'], [22.2, L * 0.76, 'ss'], [28.8, -L * 0.85, 'ss'], [32.2, -L * 0.80, 'ss']]);
  const bodyY = K40([[5, 0, 'in'], [6.3, -0.085, 'out'], [9.6, 0.135, 'ss'], [11.8, 0.12, 'ss'], [15, 0, 'in'], [16.3, -0.06, 'out'], [19.5, 0.125, 'ss'], [21.8, 0.11, 'ss'], [25, 0, 'in'], [26.3, -0.06, 'out'], [29.5, 0.125, 'ss'], [31.8, 0.11, 'ss'], [35, 0, 'in'], [36.4, -0.07, 'out'], [39.6, 0.205, 'ss'], [42.0, 0.225, 'ss']]);
  const sq = K40([[5, 1.035, 'in'], [6.2, 0.865, 'out'], [8.9, 1.05, 'ss'], [11, 0.997, 'ss'], [13, 1.0, 'ss'], [15, 1.02, 'in'], [16.3, 0.93, 'out'], [18.8, 1.03, 'ss'], [21, 0.998, 'ss'], [23, 1, 'ss'], [25, 1.02, 'in'], [26.3, 0.93, 'out'], [28.8, 1.03, 'ss'], [31, 0.998, 'ss'], [33, 1, 'ss'], [35, 1.02, 'in'], [36.4, 0.905, 'out'], [39.4, 1.04, 'ss'], [42, 1.025, 'ss']]);
  const bodyX = (f) => 0.055 * lean(f) / L, vy = (f) => (bodyY(f + 0.5) + (sq(f + 0.5) - sq(f - 0.5)) * 2 - bodyY(f - 0.5));
  const tail = follow(N, FPS, (f) => -vy(f) * 1.35 + lean(f - 1) * 0.5 + 0.10, 2.7, 0.30), hop = follow(N, FPS, (f) => 0.9 * Math.max(0, -vy(f)) - 0.25 * Math.max(0, vy(f)), 3.4, 0.35);
  const bigHop = keys(N, [[2.6, 0], [5.8, 0.285, 'out'], [8.8, 0, 'in'], [10.2, 0.055, 'out'], [11.6, 0, 'in']]), hatHit = keys(N, [[8.2, 0], [9.2, 0.085, 'out'], [12, 0, 'ss']]); // in frames: the hat stays up in the air while the body drops, and lands late

  const keyAngle = (f) => { const x = (w(f) - 40.45) / 10, s = step(f); return Math.PI * x - 0.12 * Math.sin(2 * Math.PI * x) + 0.16 * Math.exp(-0.8 * s) * Math.sin(1.9 * s); }; // half a turn a step, broadside on the poster, a little jolt on the landing
  const boom = (f) => { const g = wrap(f - 5, N); return Math.exp(-0.42 * g) * (g > 20 ? 0 : 1); };
  const lamp = (f, i) => { const s = step(f), odd = Math.floor(wrap(w(f) - 5, 20) / 10) === i % 2; return Math.max(odd ? 0.80 + 0.45 * Math.exp(-0.45 * s) : 0.32 + 0.5 * Math.exp(-1.1 * s), 1.32 * boom(f)); };

  const bodyRig = (f) => K.terminal({ x: X0 + bodyX(f), y: bodyY(f), lean: lean(f), yaw: YAW - 0.045 * lean(f) / L, sx: 1 / Math.sqrt(sq(f)), sy: sq(f) }), onBody = (f, p) => bodyRig(f).toWorld(p);
  function uniforms(f, hold = f) {
    const ln = lean(hold), sy = sq(hold), up = [upL(f), upR(f)], pt = [ptL(f), ptR(f)], back = ss(0, -L, ln);
    const rig = K.terminal({ x: X0 + bodyX(hold), y: bodyY(hold), lean: ln, yaw: YAW - 0.045 * ln / L, sx: 1 / Math.sqrt(sy), sy, feet: { liftL: 0.32, liftR: 0.32, fwdL: -0.22, fwdR: -0.22 }, key: keyAngle(hold + (f - hold) * 0.35), glass: 1 + 0.22 * boom(hold),
      bulbs: (i) => lamp(hold, i), hat: { x: -0.62 + 0.03 * back, y: 1.055 - 0.02 * back, tilt: lerp(15, 11, back) * D2R, tail: tail(hold), lag: tail(hold - 2), lift: Math.max(clamp(hop(hold), 0, 0.05), bigHop(hold)), squash: clamp(Math.max(0.9 * (1 - sq(hold - 1.4)) * (bigHop(hold) > 0.02 ? 0.3 : 1), hatHit(hold)), 0, 0.09) } });
    const c = Math.cos(YAW), s = Math.sin(YAW), F = [], H = [];
    [-1, 1].forEach((sd, i) => { const x = sd * 0.62, z = 0.02 + 2.0 * Math.min(up[i], 0.23) + 0.6 * Math.max(0, up[i] - 0.23); F.push(X0 + c * x + s * z, up[i], -s * x + c * z, pt[i]); H.push(...rig.toWorld([sd * 0.60, -0.92, -0.05]), 0); });
    return { ...K.camera({ scale: 1.035, x: -0.035, y: 1.885 }), ...K.STUDIO, ...rig.u, uFt: arr([...F, ...H]) };
  }
  const subframes = (f) => { const px = 105 * Math.max(Math.abs(upL(f + 0.42) - upL(f)), Math.abs(upR(f + 0.42) - upR(f))) * 1.8; return px < 3 ? [uniforms(f, f)] : K.blur(f, 0.42, Math.max(14, px), uniforms); }; // only the feet (and a little the key) blur

  // ---- the glass -----------------------------------------------------------------------------
  const M = K.MINT, W = '#F2FFF9', G = '#FFC64A', V = '#A99BFF';
  const CODE = [[[0, G, 92], [0, W, 128], [0, M, 70]], [[44, V, 84], [0, M, 150]], [[44, M, 118], [0, G, 60], [0, W, 74]], [[0, V, 120], [0, W, 62], [0, G, 96]]], ROW = 56, X = 86, GAP = 17, H = 34;
  function bars(g, line, y, u, a) { let x = X, tot = line.reduce((s, b) => s + b[2], 0), left = tot * u; g.globalAlpha = a; for (const [ind, c, w] of line) { x += ind; const q = Math.min(w, left); if (q > 3) { g.fillStyle = g.shadowColor = c; g.shadowBlur = 12; g.beginPath(); g.roundRect(x, y - H / 2, Math.max(q, H * 0.6), H, Math.min(H / 2, Math.max(q, H * 0.6) / 2)); g.fill(); } left -= w; if (left <= 0) { x += Math.max(q, 0) + GAP; break; } x += w + GAP; } g.globalAlpha = 1; return x; }
  // a focused eye: a tall pill whose top slopes down toward the nose, every corner round (sd -1 left, +1 right; k = how much brow)
  function focusEye(g, x, y, sd, op, k) { const W2 = 28.5, h = 57 * op, top = y - h, o = 0, n = 19 * k, r = lerp(28, 17, k), c = [[x + sd * W2, top + o], [x + sd * W2, y + h], [x - sd * W2, y + h], [x - sd * W2, top + n]];
    g.save(); g.fillStyle = g.shadowColor = M; g.shadowBlur = 20; g.beginPath(); g.moveTo(x, top + (o + n) / 2); g.arcTo(...c[0], x + sd * W2, y, r); g.arcTo(...c[1], x, y + h, 28); g.arcTo(...c[2], x - sd * W2, y, 28); g.arcTo(...c[3], x, top + (o + n) / 2, r); g.closePath(); g.fill(); g.restore(); }
  function screen(g, f) {
    const t = w(f) - 5, n = Math.floor(t / 10), s = t - n * 10, line = (k) => CODE[wrap(k, 4)], roll = 1 - outCubic(clamp((s + 0.6) / 2.6)), typed = clamp((s - 1.5) / 3.6), g5 = wrap(f - 5, N);
    K.termGlass(g); g.save();
    for (let r = 0; r < 4; r++) { const y = 380 - r * ROW + roll * ROW, a = clamp((y - 226) / 30); if (a <= 0 || (r === 0 && typed === 0)) continue; bars(g, line(n - r), y, r ? 1 : typed, a); }
    const cx = typed ? bars(g, line(n), 380, typed, 0) : X; g.fillStyle = g.shadowColor = '#ffffff'; g.shadowBlur = 16; g.beginPath(); if (s < 8 && s > 0.9) { g.roundRect(clamp(cx, X, 424), 380 - 23, 24, 46, 6); g.fill(); } g.restore();
    const look = s < 1.3 ? lerp(38, -38, ss(-0.3, 1.3, s)) : lerp(-38, 38, clamp((s - 1.3) / 3.4)), down = 11 * ss(0.4, 2, s) * (1 - ss(6.0, 7.6, s)); // they jump back to the start of the line with the landing, then read along it, a frame ahead of the cursor
    const shut = g5 >= 0 && g5 <= 2.5, op = g5 > 38 ? 0.62 : g5 > 2.5 && g5 < 4 ? 0.62 : 1; // eyes shut tight on the stomp
    if (!shut) for (const sd of [-1, 1]) focusEye(g, 256 + look + sd * 99, 152 + down, sd, op, 1 - 0.75 * ss(6.4, 8, s) * (1 - ss(9, 9.9, s)));
    K.termFace(g, { eyes: { x: look, y: down, open: op, mode: shut ? 1 : 0 }, lid: shut ? 0 : 9, cy: 152, size: 0.92, mouth: g5 <= 7 ? 'grin' : 'smile', my: 26, glow: 20 });
    K.termSheen(g);
  }
  // one glint on the key at the top of the big step
  function light(g, f, P) { const k = { 39: 0, 0: 1, 1: 2, 2: 3 }[Math.round(f) % N]; if (k === undefined) return; const p = P(onBody(f, [1.90, 0.45 + 0.02 * k, 0.06])); fx.glint(g, p[0], p[1], [14, 26, 20, 10][k], 0.10 + 0.07 * k, 1); }
  K.scene({ name: 'codex-working', frames: N, fps: 25, glsl: GLSL, uniforms, subframes, screen, fx: light });
})();
