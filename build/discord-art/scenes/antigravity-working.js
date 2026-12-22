/* antigravity-working: a shooting star. It flies to the upper right with a fat golden toy tail.
 * Two pushes per loop: the big one arrives at frame 0 (the poster), a smaller one at frame 20. */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, wrap, win, keys, follow, fx, glsl, arr, add } = K, N = 40, FPS = 25;

  // ---- the tail: three swooshes. Each lives in its own frame: u runs along it away from the star, v across, z to the viewer.
  // centre line v = bend * u^2 + wave; radius = a drop shape. No segments, so the gloss runs over it without a facet.
  // The eyes are painted on a flat pane just in front of the face (seen along the camera ray), so no facet edge can bend them.
  const patch = (s, a, b) => { if (!s.includes(a)) throw new Error('kit text changed: ' + a); return s.replace(a, () => b); };
  const STAR = patch(glsl.star, 'vec2 e=(q.xy-vec2(sd*.355+uAE.x,.03+uAE.y))*K;', 'vec3 ro=toStar(uCamP), rd=q-ro; vec2 fl=ro.xy+rd.xy*((.52-ro.z)/rd.z); vec2 e=(fl-vec2(sd*.355+uAE.x,.03+uAE.y))*K;');
  // the lid closes with round corners, never as a hard cut
  const FACE = patch(glsl.face, 'if(lid>.02) d=max(d,(e.y-(.285-.150*lid+.78*tl*e.x*sd))/sqrt(1.+.61*tl*tl));', 'if(lid>.02) d=smax(d,(e.y-(.285-.150*lid+.78*tl*e.x*sd))/sqrt(1.+.61*tl*tl),.11*min(lid*5.,1.));');
  const GLSL = glsl.common + FACE + glsl.hat + STAR + `
uniform vec4 uT[12];                                  // per swoosh: root xyz, angle | length, radius, bend, tip radius | wave amp, wave number, phase, pulse u | pulse size, -, -, -
uniform vec4 uLs[5], uLr[5]; uniform vec4 uTC; uniform int uLn; // little stars: xyz radius | spin, turn | bounds of all
float swMid(float u,vec4 B,vec4 W){ return B.z*u*u+W.x*smoothstep(.2,2.6,u)*sin(W.y*u-W.z); }
float swRad(float u,vec4 B,vec4 W,float pu){ float s=clamp(u/B.x,0.,1.); float k=1.-s; return B.w+(B.y-B.w)*(.70+.30*smoothstep(0.,.26,s))*pow(k,.86)*(1.+.55*s)*(1.+pu*exp(-(u-W.w)*(u-W.w)/.20)); }
float dSw(vec3 p,int i){ vec4 A=uT[i*4],B=uT[i*4+1],W=uT[i*4+2]; float pu=uT[i*4+3].x; vec3 q=p-A.xyz; float c=cos(A.w),s=sin(A.w); q=vec3(c*q.x+s*q.y,-s*q.x+c*q.y,q.z);
  float b=length(vec2(q.y-B.z*B.x*B.x*.4,q.z))-1.25; if(b>.4) return b; float u=clamp(q.x,0.,B.x), e=.02, m=swMid(u,B,W), m2=swMid(u+e,B,W), r=swRad(u,B,W,pu), r2=swRad(min(u+e,B.x),B,W,pu), sl=(m2-m)/e, rs=(r2-r)/e;
  float v=(q.y-m), zz=q.z*1.06; float o=q.x-u; float d=o==0.?(length(vec2(v/sqrt(1.+sl*sl),zz))-r):(length(vec3(v,zz,o))-r); return d*.80/sqrt(1.+min(rs*rs,1.)*.6); }
float dLit(vec3 p,int i,out vec3 s){ vec4 A=uLs[i],R=uLr[i]; s=p-A.xyz; s.xy=rot2(-R.x)*s.xy; float c=cos(R.y),n=sin(R.y); s.xz=vec2(c*s.x-n*s.z,n*s.x+c*s.z); s/=A.w; float b=length(s)-1.25; if(b>.4) return b*A.w; float d2=sdStar5(s.xy,.94,.52); return (smax(d2*.66+s.z*.75,d2*.66-s.z*.75,.10)-.075)*A.w*.92; }
float dTail(vec3 p){ return min(dSw(p,0),min(dSw(p,1),dSw(p,2))); }
float dLits(vec3 p){ float d=9.; vec3 s; for(int i=0;i<uLn;i++) d=min(d,dLit(p,i,s)); return d; }
float map(vec3 p){ float d=min(dStar4(p),dTail(p)); float b=length(p-uTC.xyz)-uTC.w; if(gSh) return d; if(b<.2) b=dLits(p); return min(d,b); }
Mat swM(vec3 p,int i){ vec4 A=uT[i*4]; vec3 q=p-A.xyz; float u=(cos(A.w)*q.x+sin(A.w)*q.y)/uT[i*4+1].x, hot=smoothstep(.75,.0,u);
  if(i==0){ Mat m=goldSoftM(); m.alb=mix(S(1.,.70,.10),S(1.,.83,.24),hot); m.emit=vec3(1.,.50,.03)*(.07+.12*hot); return m; }
  if(i==1){ Mat m=glossM(mix(S(.96,.36,.07),S(1.,.52,.10),hot)); m.rough=.16; m.sss=.7; m.emit=vec3(1.,.22,.01)*(.03+.08*hot); return m; }
  Mat m=glossM(mix(S(1.,.92,.74),S(1.,.98,.92),hot)); m.rough=.18; m.sss=.25; return m; }
Mat material(vec3 p,inout vec3 n){ float a=dStar4(p), l=dLits(p), g=dSw(p,0), o=dSw(p,1), c=dSw(p,2), t=min(g,min(o,c));
  if(a<=min(t,l)) return star4M(p,n); if(l<t){ Mat m=goldSoftM(); m.emit=vec3(1.,.52,.03)*.13; return m; }
  return swM(p,t==g?0:t==o?1:2); }
`;

  // ---- acting --------------------------------------------------------------------------------
  const DIR = [Math.cos(46 * D2R), Math.sin(46 * D2R)];                                   // the way it flies
  // place along the flight line: draw back, shoot, hang at the front, drift back
  const push = keys(N, [[0, 0.17, 'out'], [3, 0.145, 'io'], [10, 0.03, 'io'], [14, -0.17, 'io'], [15.2, -0.19, 'lin'], [19, 0.165, 'out'], [22, 0.135, 'io'], [28, -0.03, 'io'], [33.5, -0.235, 'io'], [35.2, -0.25, 'lin']]);
  const stretch = keys(N, [[0, 1.045, 'io'], [3, 0.975, 'io'], [6, 1.005, 'io'], [10, 1], [15, 0.92, 'io'], [17.3, 1.075, 'out'], [21, 0.98, 'io'], [24, 1.005], [29, 1], [35, 0.90, 'io'], [37.5, 1.09, 'out']]);
  const lean = keys(N, [[0, 30, 'io'], [6, 27], [10, 27], [15, 19, 'io'], [18.3, 31, 'out'], [21, 28.5], [25, 27], [29, 26], [35, 17], [38.5, 32, 'out']]);
  const late = follow(N, FPS, push, 1.7, 0.42);
  const wind = follow(N, FPS, (f) => -(push(f + 1) - push(f - 1)) * 1.9, 3.0, 0.28);
  const low = (v) => v < 0 ? -0.20 * (1 - Math.exp(v / 0.20)) : v;                      // it never slaps through the star
  const flut = (f) => 0.16 * Math.sin(TAU * 4 * f / N) + 0.05 * Math.sin(TAU * 7 * f / N + 1);
  const OPEN = { 1: 1.04, 2: 1.04, 23: 0.55, 24: 0.1, 25: 0.6, 36: 1.0, 38: 0.9 }, at = (f) => Math.round(wrap(f, N)) % N, eyeOpen = (f) => OPEN[at(f)] ?? 1;
  const lid = keys(N, [[0, 0], [9, 0], [13, 0.34], [18, 0.34], [21, 0], [28, 0], [32, 0.35], [35, 0.35], [37, 0.25], [39, 0]]);
  const gx = keys(N, [[0, 0.085], [8, 0.07], [12, 0.03], [15, 0.095, 'out'], [22, 0.085], [28, 0.05], [32, 0.02], [35, 0.09, 'out']]), gy = keys(N, [[0, 0.085], [8, 0.07], [12, 0.045], [15, 0.09, 'out'], [22, 0.08], [28, 0.06], [32, 0.04], [35, 0.085, 'out']]), gaze = (f) => [gx(f), gy(f)];
  const gulp = (f, f0, k) => { const a = wrap(f - f0, N); return a > 17 ? [0, 0] : [k * ss(0, 2, a) * (1 - ss(9, 17, a)), 0.5 + 0.24 * a]; };

  const SW = [ // root (off the star's middle), angle, length, radius, bend, tip radius, wave amp, wave number, phase lag, z
    { x: -0.10, y: -0.12, z: -0.62, a: 218, L: 3.84, r: 0.56, b: 0.010, t: 0.05, w: 0.13, k: 2.3, ph: 0 },
    { x: -0.36, y: -0.26, z: -0.74, a: 229, L: 3.02, r: 0.44, b: 0.058, t: 0.05, w: 0.12, k: 2.3, ph: 0.5 },
    { x: -0.30, y: 0.22, z: -0.74, a: 207, L: 3.08, r: 0.44, b: -0.012, t: 0.05, w: 0.12, k: 2.3, ph: 0.5 }];
  const LITS = [{ t0: 35.4, life: 20, v: 1.62, r: 0.25, s: 1 }, { t0: 28, life: 20, v: -1.42, r: 0.23, s: -1 }, { t0: 15.4, life: 20, v: 1.66, r: 0.20, s: -1 }, { t0: 8, life: 20, v: -1.50, r: 0.24, s: 1 }];

  function pose(f) { const p = push(f), mid = [0.74 + DIR[0] * p, 2.41 + DIR[1] * p, 0]; return { p, mid, ex: p - late(f) }; }
  function uniforms(f, h = f) {
    const { mid, ex } = pose(f), g1 = gulp(f, 36, 0.22), g2 = gulp(f, 16, 0.20), gu = g1[0] > 0 ? g1 : g2, st = stretch(f), ln = lean(f) * D2R, T = [], fl = flut(f), fl2 = flut(f - 2.5);
    const star = K.star({ x: mid[0], y: mid[1], z: 0, s: 1.0, lean: ln, yaw: 0.15, sx: 1 / st, sy: st, lid: lid(f), lidTilt: 0.04 + 0.2 * lid(f), eyes: { x: gaze(f)[0], y: gaze(f)[1], open: eyeOpen(h), mode: at(h) >= 34 && at(h) <= 37 ? 1 : 0 }, glow: 0.09,
      hat: { s: 0.66, y: 0.64, bend: 126 * D2R, tail: 0.24 + low(fl + wind(f)), lag: 0.08 + low(fl2 + wind(f - 2)) } });
    SW.forEach((s) => { const k = 1 + ex * 0.42, L = s.L * k; T.push(mid[0] + s.x, mid[1] + s.y, s.z, s.a * D2R, L, s.r / Math.sqrt(k), s.b, s.t, s.w, s.k, TAU * 3 * f / N + s.ph, gu[1], gu[0], 0, 0, 0); });
    const ls = [], lr = []; for (const q of LITS) { const u = wrap(f - q.t0, N) / q.life; if (u >= 1) continue; const g = ss(-0.06, 0.16, u) * (1 - ss(0.78, 1.05, u)); if (g < 0.22) continue; const d = q.v > 0 ? 1.02 + 1.86 * u : 0.6 + 2.3 * u, a = 219 * D2R, c = Math.cos(a), n = Math.sin(a), v = q.v; ls.push([0.74 + c * d - n * v * -1, 2.41 + n * d - c * v, 0.25, q.r * g]); lr.push([q.s * (u * 4 + q.t0), 0.5 * Math.sin(u * 5), 0, 0]); }
    const A = new Float32Array(20), R = new Float32Array(20); ls.forEach((v, i) => { A.set(v, i * 4); R.set(lr[i], i * 4); });
    const c = [0, 1, 2].map((i) => ls.reduce((s, v) => s + v[i], 0) / (ls.length || 1)), rad = Math.max(0, ...ls.map((v) => Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]) + v[3] * 1.2));
    return { ...K.camera(), ...K.STUDIO, ...star.u, uT: arr(T), uLs: { arr: A }, uLr: { arr: R }, uLn: { int: ls.length }, uTC: [...c, rad] };
  }
  const subframes = (f) => { const g = at(f), sh = [15, 16, 17, 35, 36, 37].includes(g) ? 0.20 : 0; return K.blur(f, sh, Math.max(8, Math.abs(push(f + sh) - push(f)) * 400), (a) => uniforms(a, f)); };
  // twinkles stay behind the tail tips
  const TWINK = [[-1.93, 1.20, 17, 37, 48], [-1.86, 1.16, 14, 17, 28]];
  function light(g, f, P) { const a = 219 * D2R, c = Math.cos(a), n = Math.sin(a);
    for (const [x, y, R, t0, t1] of TWINK) { let q = wrap(f, N); if (q < t0 - 0.01 && t1 > N) q += N; if (q <= t0 || q >= t1) continue; const u = (q - t0) / (t1 - t0), p = P([x + 0.25 * c * u, y + 0.25 * n * u, 0]); fx.twinkle(g, p[0], p[1], Math.pow(Math.sin(Math.PI * u), 0.6) * R, (u - 0.5) * 0.7); } }
  K.scene({ name: 'antigravity-working', frames: N, fps: 25, floor: 0, glsl: GLSL, uniforms, subframes, fx: light });
})();
