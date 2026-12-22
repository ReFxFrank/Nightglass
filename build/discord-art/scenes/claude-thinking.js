/* claude-thinking: three baubles hop in a thought cloud like typing dots; Clawd follows them with his eyes, mitt at the chin.
 * 40 frames at 20 fps. Hops peak at 33 (red), 0 (gold), 7 (green); all rest 15-26 while he goes "hmm". */
(() => { 'use strict';
  const K = window.KIT, { D2R, clamp, lerp, ss, wrap, keys, follow, add, arr, fx, glsl } = K, N = 40, FPS = 20;

  const R = 0.31, GAP = 0.70, REST = -0.10, BZ = 0.50, HOP = 0.50, PEAK = [33, 0, 7];
  // kit text patched for this scene only
  const swap = (t, a, b) => { if (!t.includes(a)) throw new Error('kit text changed: ' + a); return t.replace(a, b); };
  // the catch-lights lean toward what he looks at, so the gaze reads in an all-dark eye
  let FACE = swap(glsl.face, 'vec2(-.040,.126*z-F.x*.055)', '(vec2(-.012,.095*z-F.x*.055)+uGz.xy*vec2(.056,.078))'); FACE = 'uniform vec4 uGz;' + swap(FACE, 'vec2(.046,-.112*z)', '(vec2(.022,-.100*z)+uGz.xy*vec2(.040,.045))');
  // brows rise out of the forehead instead of popping up; the tapping foot swings out a little (uGz.z)
  let BODY = swap(glsl.clawd, '.058*smoothstep(0.,.35,lid)', '.058*smoothstep(0.,.30,lid)-.060*(1.-smoothstep(.02,.16,lid))'); BODY = swap(BODY, 'vec3(.155,y0+.118*uCF.y,-.018)', 'vec3(.150,y0+.118*uCF.y,-.040)'); BODY = swap(BODY, 'uCF.w*kick', '(uCF.w+(q.x<0.?uGz.z:0.))*kick');
  const GLSL = glsl.common + FACE + glsl.hat + BODY + `
uniform vec4 uCl, uClS, uPf[2], uBb[3], uBs[3]; // cloud place + squash | dimples | little puffs | baubles: place + tilt | sx, sy, light, spin
const float BR=${R.toFixed(3)};
uniform vec4 uFa[5]; // his thinking arm in body space: shoulder, elbow, hand, finger from, finger to
float dThink(vec3 p){ vec3 q=toBody(p); float d=sdCone2(q,uFa[0].xyz,uFa[1].xyz,uFa[0].w,uFa[1].w); d=smin(d,sdCone2(q,uFa[1].xyz,uFa[2].xyz,uFa[1].w,.175),.10); d=smin(d,length((q-uFa[2].xyz)*vec3(.88,1.10,1.))/1.10-uFa[2].w,.09); d=smin(d,sdCapsule(q,uFa[3].xyz,uFa[4].xyz,uFa[3].w),.045); return d*clawdK(); }
float puff(vec3 q,vec3 c,float r){ return length(q-c)-r; }
float dCloud(vec3 p){ vec3 q=p-uCl.xyz; q.y/=uCl.w; q.x*=sqrt(uCl.w); float b=length(q*vec3(.75,1.,1.))-1.12; if(b>.3) return b*.9; q.z/=.74;
  float k=.12, d=puff(q,vec3(-.72,.06,-.06),.46); d=smin(d,puff(q,vec3(.02,.12,-.12),.62),k); d=smin(d,puff(q,vec3(.73,.08,-.06),.48),k); d=smin(d,puff(q,vec3(-.38,.44,-.10),.44),k); d=smin(d,puff(q,vec3(.36,.52,-.12),.42),k);
  d=smin(d,puff(q,vec3(-1.03,-.22,.02),.31),k); d=smin(d,puff(q,vec3(1.03,-.18,.02),.32),k); d=smin(d,puff(q,vec3(-.60,-.42,.22),.39),k); d=smin(d,puff(q,vec3(.05,-.52,.26),.42),k); d=smin(d,puff(q,vec3(.66,-.42,.22),.37),k);
  q.z*=.74; d*=.72;
  for(int i=0;i<3;i++){ vec3 c=vec3(float(i-1)*${GAP.toFixed(2)},${REST.toFixed(2)},${BZ.toFixed(2)}); d=smax(d,-(length(q-c)-BR-.012),.10); }
  return d; }
float dPuffs(vec3 p){ return min(length((p-uPf[0].xyz)*vec3(1.,1.12,1.))-uPf[0].w,length((p-uPf[1].xyz)*vec3(1.,1.12,1.))-uPf[1].w)*.88; }
vec3 bbSpace(vec3 p,int i){ vec3 q=p-uBb[i].xyz; q.xy=rot2(-uBb[i].w)*q.xy; q.xy/=uBs[i].xy; q.z/=uBs[i].x; return q; }
float dBb(vec3 p,int i){ float b=length(p-uBb[i].xyz)-BR*1.75; if(b>.2) return b; return dBauble(bbSpace(p,i),BR)*min(uBs[i].x,uBs[i].y); }
float map(vec3 p){ float d=min(min(dClawd(p),dThink(p)),min(dCloud(p),dPuffs(p))); for(int i=0;i<3;i++) d=min(d,dBb(p,i)); return d; }
Mat cloudM(vec3 p,vec3 n){ float low=clamp(.5-.62*n.y-.30*(p.y-uCl.y),0.,1.), rim=pow(1.-abs(dot(n,gRd)),2.); vec3 a=mix(S(.965,.965,.985),S(.74,.69,.93),smoothstep(.25,1.,low)); a=mix(a,S(.70,.68,.94),rim*.55); Mat m=paint(a,.85,.10); m.sss=.5; m.sheen=.12; return m; }
Mat material(vec3 p,inout vec3 n){ float c=dClawd(p), a=dThink(p), w=min(dCloud(p),dPuffs(p)); int id=-1; float best=min(min(c,a),w); for(int i=0;i<3;i++){ float d=dBb(p,i); if(d<best){ best=d; id=i; } }
  if(id<0){ if(a<min(c,w)) return vinylM(S(.800,.468,.372)); if(c<w){ vec3 q=toBody(p); Mat m=clawdM(p,n); if(dSkin(q)<dHat(q)) m.alb*=mix(vec3(1.),S(.44,.25,.34),exp(-max(a,0.)*max(a,0.)/.030)*.9); return m; } return cloudM(p,n); }
  vec3 col=id==0?S(.90,.07,.13):id==1?S(1.,.72,.18):S(.03,.56,.32); vec3 q=bbSpace(p,id); Mat m=baubleM(q,BR,col); if(m.metal<.9){ m.metal=.38; m.rough=.13; } m.emit=m.alb*uBs[id].z; return m; }
`;

  // ---- the baubles: crouch 2, up 4, down 4, a tiny second bounce -------------------------------
  function hop(f, i) { // t = frames from the peak, -20..20
    let t = wrap(f - PEAK[i] + 20, N) - 20, y = 0, sy = 1;
    if (t >= -7 && t < -4) { const u = t < -5 ? ss(-7, -5, t) : 1 - ss(-5, -4, t) * 1.5; sy = 1 - 0.14 * u; y = -0.02 * Math.max(u, 0); }
    else if (t >= -4 && t <= 4) { y = HOP * (1 - (t / 4) ** 2); sy = 1 + 0.10 * Math.min(1, Math.abs(t) / 3) * (1 - 0.0 * t); if (t < 0) sy = lerp(sy, 1.085, ss(-3.4, -4, t)); }
    else if (t > 4) { const a = t - 4; if (a < 2) { const u = Math.sin(Math.PI * a / 2); sy = lerp(1.10, 1, ss(0, 0.5, a)) - 0.15 * u; y = -0.025 * u; } else if (a < 6) { const v = (a - 4) / 2; y = 0.085 * (1 - v * v); sy = 1 + 0.02 * Math.abs(v); } else { const u = a - 6; sy = 1 - 0.045 * Math.exp(-0.9 * u) * Math.sin(Math.min(Math.PI, u * 1.6)); } }
    return { t, y, sy, sx: 1 / Math.sqrt(sy), up: clamp(y / HOP) };
  }
  const press = (f) => { let s = 0; for (let i = 0; i < 3; i++) { const t = wrap(f - PEAK[i] + 20, N) - 20; s += -0.055 * ss(-7, -5, t) * (1 - ss(-5, -4, t)) - 0.075 * ss(3.4, 4.4, t) * (1 - ss(4.4, 6.5, t)); } return s; };
  const cloudY = follow(N, FPS, press, 2.6, 0.32), cloudBreath = (f) => 0.030 * Math.sin((f - 13) / N * K.TAU);
  const puffY = [follow(N, FPS, press, 1.9, 0.3), follow(N, FPS, press, 1.6, 0.3)];

  // ---- Clawd --------------------------------------------------------------------------------------
  // eyes first (they jump 2 frames before a bauble leaves), the head 2-3 frames behind them
  const lean = keys(N, [[1.5, -5.2], [5.5, -5.7], [12, -5.3], [15, -5.4], [20.5, 6.1], [22.5, 5.0], [27, 5.3], [28.6, 6.0], [32.6, -3.4], [35, -3.0], [38.5, -5.2]]);
  const yaw = keys(N, [[1.5, 0.40], [5.5, 0.46], [14, 0.46], [20, 0.14], [28, 0.14], [32, 0.33], [35, 0.33], [38.5, 0.40]]);
  const eyeX = keys(N, [[1, 0.110], [2.8, 0.160], [15, 0.160], [18.5, -0.075], [26.4, -0.075], [28.2, 0.060], [33.8, 0.060], [35.6, 0.110]]);
  const eyeY = keys(N, [[1, 0.155], [2.8, 0.110], [6, 0.160], [8, 0.160], [11, 0.110], [15, 0.110], [18.5, 0.115], [26.4, 0.115], [28.2, 0.105], [32, 0.155], [34, 0.150], [35.6, 0.110], [39, 0.155]]);
  const gzX = keys(N, [[1, 0.85], [2.8, 1.15], [15, 1.15], [18.5, -0.9], [26.4, -0.9], [28.2, 0.55], [33.8, 0.55], [35.6, 0.85]]), gzY = (f) => 0.55 + 0.45 * ss(0.10, 0.155, eyeY(f));
  const lid = keys(N, [[15.5, 0], [20, 0.26], [24.5, 0.26], [28.5, 0]]);
  const OPEN = Array(N).fill(1); for (const [k, v] of Object.entries({ 16: 0.95, 17: 0.55, 18: 0.1, 19: 0.6, 20: 0.96, 28: 1.03, 29: 1.05, 30: 1.04, 31: 1.02 })) OPEN[k] = v;
  const dip = (f) => PEAK.reduce((q, p) => q + K.win(f - p + 20, N, 12.8, 14.6, 15.4, 17.4), 0); // a small dip each time his eyes jump on, then he rises with the bauble
  const nod = follow(N, FPS, (f) => hop(f - 0.5, 0).up + hop(f - 0.5, 1).up + hop(f - 0.5, 2).up - 0.6 * dip(f), 3.2, 0.55);
  const tap = (f) => { for (const a of [20.4, 24]) { const u = (wrap(f, N) - a) / 2.8; if (u > 0 && u < 1) return Math.sin(Math.PI * u) ** 0.8; } return 0; };
  const rub = (f) => { const g = wrap(f, N), w = ss(20, 21.5, g) * (1 - ss(25.5, 27, g)), a = (g - 20.5) / 4.6 * K.TAU; return [0.02 * Math.cos(a) * w, 0.075 * Math.sin(a) * w]; };
  const topY = (f) => 0.05 * nod(f), leanR = (f) => lean(f) * D2R, topF = follow(N, FPS, topY, 1.7, 0.3), leanF = follow(N, FPS, leanR, 1.7, 0.3);
  const tail = (f) => 3.0 * (topF(f) - topY(f)) + 0.7 * (leanF(f) - leanR(f)) + 0.7 * leanR(f);

  const BIG = 1.05; // as large as in his other three pictures
  function clawd(f) {
    const yw = yaw(f), plant = (x, z) => (Math.cos(yw) * x + Math.sin(yw) * z) * Math.sin(leanR(f)); // the feet stay on the floor when he leans
    const n = nod(f), sy = 1 + 0.024 * (n - 0.4), [rx, ry] = rub(f), o = { x: -0.795, lean: leanR(f), yaw: yaw(f), sx: BIG / Math.sqrt(sy), sy: BIG * sy, sz: BIG, legs: [plant(-0.88, 0.32) + 0.17 * tap(f), plant(0.88, 0.32), plant(-0.35, -0.24), plant(0.35, -0.24)],
      eyes: { x: eyeX(f), y: eyeY(f), open: OPEN[Math.round(wrap(f, N)) % N] }, lid: lid(f), lidTilt: -0.34 * clamp(lid(f) / 0.24), hat: { tail: tail(f), lag: tail(f - 2) }, armL: { angle: (-16 + 7 * n) * D2R } };
    const h = [0.52 + rx, -0.50 + 0.8 * ry, 1.02]; // elbow down in front of his hip, the mitt lies along the chin under his right eye (never in the middle: that reads as a nose), thumb up the cheek
    return { u: { ...K.clawd({ ...o, armR: { shoulder: [0.7, 0, 0], len: 0.01 } }).u, uGz: [gzX(f), gzY(f), 0.10 * tap(f), 0], uFa: arr([1.12, -0.10, 0.20, 0.20, 1.22 + 0.2 * rx, -0.80 + 0.3 * ry, 0.62, 0.195, ...h, 0.250, h[0] - 0.06, h[1] + 0.05, h[2] + 0.06, 0.112, h[0] - 0.20, h[1] + 0.28, h[2], 0]) } };
  }

  // the two little puffs hang between his head and the cloud: the lower one goes with the head, a little late
  const headX = (f) => 2.2 * Math.tan(leanR(f)), headF = follow(N, FPS, headX, 3.0, 0.6);
  const C = [1.33, 3.36, 0];
  function uniforms(f, hold = f) {
    const cy = cloudY(hold) + cloudBreath(hold), cc = [C[0], C[1] + cy, C[2]], B = [], BS = [];
    for (let i = 0; i < 3; i++) { const h = hop(f, i), t = h.t, sway = t > -4 && t < 14 ? 0.16 * Math.sin((t + 4) * 0.62) * Math.exp(-0.16 * Math.max(0, t - 3)) * (i === 1 ? -1 : 1) : 0;
      B.push(cc[0] + (i - 1) * GAP, cc[1] + REST + h.y - R * (1 - h.sy) * 0.8, cc[2] + BZ, sway); BS.push(h.sx, h.sy, 0.04 + 0.13 * h.up, 0); }
    const pf = (k, x, y, r) => [x, y + 1.1 * puffY[k](hold) + cloudBreath(hold - 3 - 3 * k), 0.10, r];
    return { ...K.camera({ scale: 0.89, x: -0.045, y: 1.96 }), ...K.STUDIO, ...clawd(hold).u, uCl: [...cc, 1 + 0.5 * cloudY(hold)], uPf: arr([...pf(0, 0.74 + 0.35 * headF(hold - 1), 2.44, 0.17), ...pf(1, 0.815 + 0.80 * headF(hold), 2.10, 0.105)]), uBb: arr(B), uBs: arr(BS) };
  }
  const subframes = (f) => { let px = 0; for (let i = 0; i < 3; i++) px = Math.max(px, Math.abs(hop(f + 0.4, i).y - hop(f, i).y) * 90); return px < 4 ? [uniforms(f, f)] : K.blur(f, 0.4, px, uniforms); };

  function light(g, f, P, u) { for (let i = 0; i < 3; i++) { const h = hop(f, i), k = 1 - Math.abs(h.t) / 2.6; if (k <= 0) continue; const b = u.uBb.arr.slice(i * 4, i * 4 + 3), p = P([b[0] - 0.13, b[1] + 0.15, b[2] + 0.24]); fx.glint(g, p[0], p[1], 30 * Math.pow(k, 0.6), 0.12 + h.t * 0.06, 0.95); } }
  K.scene({ name: 'claude-thinking', frames: N, fps: 20, glsl: GLSL, uniforms, subframes, fx: light });
})();
