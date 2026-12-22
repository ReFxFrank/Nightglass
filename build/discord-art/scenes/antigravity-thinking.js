/* antigravity-thinking: a little puzzle. Three baubles wait on a slim gold ring; the star keeps its eyes on the RED one.
 * Three slots: A upper right (the poster: "hmm ..."), B upper left behind the hat, C low in front. The red one inches on in its slot, then all hop on
 * one slot, the red one first. The gaze goes once round with it: up right, up left, down - and there it nods, happily: got it. */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, wrap, win, keys, follow, fx, glsl, arr } = K, N = 42, FPS = 1000 / 60;
  const patch = (s, a, b) => { if (!s.includes(a)) throw new Error('kit text changed: ' + a); return s.replace(a, () => b); };

  const OFF = 3; // the timing below counts from the landing of the red one; the poster is three frames later, when everything rests

  // the catch-lights lean toward what it looks at, so the gaze reads in an all-dark eye
  const FACE = 'uniform vec2 uGz;' + patch(patch(patch(glsl.face, 'if(lid>.02) d=max(d,(e.y-(.285-.150*lid+.78*tl*e.x*sd))/sqrt(1.+.61*tl*tl));', 'if(lid>.02) d=smax(d,(e.y-(.285-.150*lid+.78*tl*e.x*sd))/sqrt(1.+.61*tl*tl),.11*min(lid*5.,1.));'), 'vec2(-.040,.126*z-F.x*.055)', '(vec2(-.012,.095*z-F.x*.055)+uGz*vec2(.052,.075))'), 'vec2(.046,-.112*z)', '(vec2(.022,-.100*z)+uGz*vec2(.040,.045))');
  // eyes and brows are painted on a flat pane just in front of the face (seen along the camera ray), so no facet edge can bend them;
  // uBw = height and slant of the left and the right brow; uLd = a lid of its own for the left eye; uMo = the mouth: x, y, slant, bow
  const STAR = 'uniform vec4 uBw, uMo; uniform vec2 uLd;\n' + patch(patch(patch(glsl.star, 'const float K=1.10;', 'const float K=1.01;'),
    'vec2 e=(q.xy-vec2(sd*.355+uAE.x,.03+uAE.y))*K; float ed=q.z>.1?eyeShape(e,sd,uAE,uAF)/K:1.,',
    'vec4 F=vec4(sd<0.?uLd.x:uLd.y,uAF.yzw); vec3 ro=toStar(uCamP), rd=q-ro; vec2 fl=ro.xy+rd.xy*((.52-ro.z)/rd.z); vec2 e0=fl-vec2(sd*.355+uAE.x,.03+uAE.y), e=e0*K; float ed=q.z>.1?eyeShape(e,sd,uAE,F)/K:1.,'),
    'if(ink>=1.) return eyeM(e,dark,uAE,uAF);',
    `if(ink>=1.) return eyeM(e,dark,uAE,F);
  if(q.z>.1){ vec2 w=sd<0.?uBw.xy:uBw.zw, k=vec2((e0.x-uAE.x*.25)*sd,e0.y-w.x); k.y+=w.y*k.x+1.5*k.x*k.x; k.x-=clamp(k.x,-.120,.120); float bi=smoothstep(.0065,-.0065,(length(k)-.046)*.8); dark=mix(dark,S(.12,.06,.20),bi); ink=max(ink,bi);
    vec2 mo=fl-uMo.xy; mo.y-=uMo.z*mo.x+uMo.w*mo.x*mo.x; mo.x-=clamp(mo.x,-.120,.120); float mi=smoothstep(.0065,-.0065,(length(mo)-.047)*.8); dark=mix(dark,S(.12,.06,.20),mi); ink=max(ink,mi); }`);
  // (the lid closes with round corners, never as a hard cut)
  const GLSL = glsl.common + FACE + glsl.hat + STAR + `
uniform vec4 uRg, uRu, uRv, uBb[3], uBt[3];            // ring: middle + radius | two axes, thickness in uRu.w | baubles xyz radius | their tilt x z, spin
float dRing(vec3 p){ vec3 q=p-uRg.xyz; float x=dot(q,uRu.xyz), y=dot(q,uRv.xyz), z=dot(q,cross(uRu.xyz,uRv.xyz)); return length(vec2(length(vec2(x,y))-uRg.w,z))-uRu.w; }
vec3 bbSpace(vec3 p,int i){ vec3 q=p-uBb[i].xyz; q.xy=rot2(-uBt[i].x)*q.xy; q.yz=rot2(-uBt[i].y)*q.yz; q.xz=rot2(uBt[i].z)*q.xz; return q; }
float dBb(vec3 p,int i){ float b=length(p-uBb[i].xyz)-uBb[i].w*1.55; if(b>.3) return b; return dBauble(bbSpace(p,i),uBb[i].w); }
float map(vec3 p){ return min(min(dStar4(p),dRing(p)),min(dBb(p,0),min(dBb(p,1),dBb(p,2)))); }
Mat material(vec3 p,inout vec3 n){ float a=dStar4(p), r=dRing(p), b0=dBb(p,0), b1=dBb(p,1), b2=dBb(p,2), b=min(b0,min(b1,b2));
  if(a<=min(r,b)) return star4M(p,n); if(r<b) return goldM();
  int i=b==b0?0:b==b1?1:2; float R=uBb[i].w; vec3 q=bbSpace(p,i); vec3 col=i==0?S(.90,.07,.13):i==1?S(.04,.56,.32):S(1.,.72,.20); Mat m=baubleM(q,R,col); m.metal*=.80;
  if(q.y<R*.86){ float ang=atan(q.z,q.x), zig=abs(fract(ang/6.2831853*6.)-.5)*2.-.5; float band=smoothstep(.055,.035,abs(q.y/R-zig*.20)-.045); m.alb=mix(m.alb,S(1.,.97,.90),band); m.metal*=1.-band; m.rough=mix(m.rough,.25,band); }
  return m; }
`;

  // ---- the orbit ---------------------------------------------------------------------------
  // ring angle in degrees: 90 = right in front, 0 = right, falling = the way they travel (front -> right -> back -> left)
  const A = -4, B = -126, C = -230, CREEP = 8;                                            // the three slots (C = 130: low, in front, left of the point)
  const HOP = [{ t: 10, a: A, b: B }, { t: 22, a: B, b: C }, { t: 35, a: C, b: A - 360 }], DUR = 6;
  const hop = (u) => { if (u <= 0) return 0; if (u >= 1.3) return 1; const w = -0.045 * Math.sin(Math.PI * clamp(u / 0.26)) * (u < 0.26 ? 1 : 0), m = clamp((u - 0.12) / 0.88), e = m < 0.5 ? 4 * m * m * m : 1 - Math.pow(2 - 2 * m, 3) / 2; return w + e + 0.045 * Math.sin(Math.PI * clamp((u - 0.80) / 0.50)); };
  const LATE = [0, 0.7, 1.4], creep = keys(N, HOP.flatMap((h) => [[h.t, -CREEP / 2, 'lin'], [h.t + DUR, CREEP / 2, 'io']]));   // the red one inches on in its slot; the other two rest, so the eye goes where the star looks
  // 0 red (the hero, in slot A on frame 0), 1 green (B), 2 gold (C): the same course, one slot apart, the followers a moment late
  function course(i, f) { const loop = Math.floor((f - LATE[i]) / N), g = f - LATE[i] - loop * N; let v = [A, B, C][i] - 360 * loop + (i ? 0 : creep(g));
    for (let k = 0; k < 3; k++) { const leg = HOP[(k + i) % 3]; v += (leg.b - leg.a) * (hop((g - HOP[k].t) / DUR) + hop((g + N - HOP[k].t) / DUR) - 1); } return v; }   // (the last hop still settles after the seam)
  const angle = (i, f) => course(i, f) * D2R;
  const MID = [0, 1.72, 0], R = 2.12, ROLL = 18 * D2R, TIP = 41 * D2R;                     // the ring keeps still: a calm track
  const cr = Math.cos(ROLL), sr = Math.sin(ROLL), U = [cr, sr, 0], V = [sr * Math.sin(TIP), -cr * Math.sin(TIP), Math.cos(TIP)];
  const bauble = (i, f) => { const t = angle(i, f), c = Math.cos(t) * R, s = Math.sin(t) * R; return [0, 1, 2].map((k) => MID[k] + U[k] * c + V[k] * s); };

  // ---- acting ------------------------------------------------------------------------------
  // eyes: a jump of 2 frames ahead of the hop, then they ride with the red one. x right, y up, -1..1
  const eyeX = keys(N, [[0, 1], [8.5, 1], [11, 0.62, 'ss'], [13.5, -0.35, 'ss'], [15.5, -0.95, 'out'], [23.5, -0.95], [27, -0.85, 'ss'], [34.5, -0.85], [37, -0.10, 'ss'], [39, 0.70, 'ss'], [40.5, 1, 'out']]);
  const eyeY = keys(N, [[0, 0.80], [8.5, 0.80], [11, 0.95, 'ss'], [13.5, 1, 'ss'], [15.5, 0.78, 'out'], [21.5, 0.78], [23.5, 0.30, 'ss'], [27, -0.95, 'ss'], [34.5, -0.95], [37, -0.85, 'ss'], [39, 0.10, 'ss'], [40.5, 0.80, 'out']]);
  // the head: 2 frames behind the eyes, slower, a little overshoot, then really still (a quiet hold reads as thinking and costs no bytes)
  const turn = keys(N, [[1, 1.05, 'io'], [3, 1, 'ss'], [10.5, 1], [17, -1.05, 'io'], [19, -1, 'ss'], [36, -1]]);
  const hang = (f) => -turn(f) * 0.34, spring = follow(N, FPS, hang, 1.9, 0.34), loose = (f) => Math.max(win(f, N, 10, 11, 17.5, 20), win(f, N, 23, 24, 44, 47)), tail = (f) => hang(f) + (spring(f) - hang(f)) * loose(f);
  // the nod: up a touch, down fast, a small second one, rest
  const nod = keys(N, [[0, 0], [25.5, 0], [27, 0.35, 'io'], [29, -1, 'io'], [31, 0.12, 'io'], [33, -0.42, 'io'], [34.5, 0, 'io']]);
  const HAPPY = [29, 30, 31, 32, 33], OPEN = { 27: 0.62, 28: 0.12, 34: 0.6 }, at = (f) => Math.round(wrap(f, N)) % N;
  const look = (f) => ss(-0.25, 0.75, eyeX(f - 1));                                        // 1 = looking right, 0 = looking left
  const more = (f) => win(f, N, 4, 7, 9, 11);                                               // "hmm": the brow goes up once more while nothing else moves
  const wonder = keys(N, [[0, 1], [23, 1], [27, 0.2, 'io'], [35, 0.2], [40, 1, 'back']]);

  function pose(f, h) {
    const tx = turn(h), n = nod(h), r = look(h), w = wonder(h), st = 1 + 0.062 * n;
    // the brow on the side it looks to goes up, the other one stays low and flat over a sceptical lid
    const up = 0.468, low = 0.355, bl = lerp(0.40, lerp(0.485, low, r), w), br = lerp(0.40, lerp(low, up, r), w) + 0.035 * more(h);
    const star = K.star({ x: MID[0] + 0.05 * tx, y: MID[1] + 0.085 + 0.13 * n, s: 1.0, sx: 1 / st, sy: st, lean: tx * (tx < 0 ? 6 : 7.5) * D2R, yaw: 0.03 + tx * 0.17, blush: 1 + 0.6 * win(h, N, 27, 30, 35, 40),
      eyes: { x: 0.13 * eyeX(h), y: -0.065 + (eyeY(h) > 0 ? 0.055 : 0.11) * eyeY(h) + 0.05 * n, open: OPEN[at(h)] ?? 1, mode: HAPPY.includes(at(h)) ? 3 : 0 }, lidTilt: 0.05, glow: 0.08,
      hat: { s: 0.78, y: 0.80, tail: 0.50 + tail(h) + 0.10 * n, lag: 0.42 + tail(h - 1.5) + 0.16 * nod(h - 1.5) } });
    return { ...star.u, uGz: [clamp(eyeX(h), -1, 1), clamp(0.15 + 0.9 * eyeY(h), -1, 1)], uLd: [0.30 * r * w, 0.30 * (1 - r) * w], uMo: [0.13 * eyeX(h) + lerp(0, lerp(0.03, -0.03, r), w), -0.445 + 0.045 * eyeY(h) + 0.05 * n, lerp(0, lerp(-0.30, 0.30, r), w), lerp(3.2, -0.55, w)], uBw: [bl, lerp(0.05, lerp(0.10, -0.22, r), w), br, lerp(0.05, lerp(-0.22, 0.10, r), w)] };
  }
  function uniforms(f, h = f) { const Bb = [], T = [];
    for (let i = 0; i < 3; i++) { const p = bauble(i, f), v = bauble(i, f + 0.6)[0] - bauble(i, f - 0.6)[0]; Bb.push(...p, 0.335 * (1 + 0.12 * p[2] / R)); T.push(clamp(0.45 * v, -0.5, 0.5), 0.12, angle(i, f) * 2, 0); }
    return { ...K.camera({ x: 0.09, y: 1.70, scale: 1.0 }), ...K.STUDIO, ...pose(f, h), uRg: [...MID, R], uRu: [...U, 0.044], uRv: [...V, 0], uBb: arr(Bb), uBt: arr(T) }; }
  // only the baubles blur, and only while they hop
  const subframes = (f) => { const s = 0.20, m = Math.max(...[0, 1, 2].map((i) => { const a = K.project(bauble(i, f), K.camera()), b = K.project(bauble(i, f + s), K.camera()); return Math.hypot(a[0] - b[0], a[1] - b[1]); })); return m < 8 ? [uniforms(f, f)] : K.blur(f, s, m, uniforms); };
  // the red one catches the light as it lands in front: that is the "ah!"
  function light(g, f, P) { { const t0 = 26.8, L = 5.4, k = 30; const a = wrap(f - t0, N); if (a <= 0 || a >= L) return; const p = bauble(0, f), q = P([p[0] - 0.13, p[1] + 0.15, p[2] + 0.28]); fx.glint(g, q[0], q[1], k * Math.sin(Math.PI * a / L), 0.15 + a * 0.08, 0.95); } }
  K.scene({ name: 'antigravity-thinking', frames: N, fps: FPS, floor: 0, glsl: GLSL, uniforms: (f, h = f) => uniforms(f + OFF, h + OFF), subframes: (f) => subframes(f + OFF), fx: (g, f, P) => light(g, f + OFF, P) });
})();
