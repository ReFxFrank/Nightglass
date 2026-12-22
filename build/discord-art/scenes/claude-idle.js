/* claude-idle: Clawd fell asleep in an open Christmas present, both paws over the rim, the lid leaning beside it. One deep breath a loop;
 * a snore bubble grows from his nose while he breathes out and pops: his head dips, the pompom swings, he sleeps on. */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, wrap, keys, follow, glsl } = K, N = 48, FPS = 1000 / 60;
  const BOX = { x: -0.86, z: -0.10, yaw: 0.16, h: 1.26 };

  const swap = (t, a, b) => { if (!t.includes(a)) throw new Error('claude-idle: the kit no longer has ' + a); return t.replaceAll(a, b); };
  const FACE = swap(glsl.face, 'arcD(vec2(e.x,-e.y+.095),.185,1.02,.046)', 'arcD(vec2(e.x,-e.y+.110),.228,1.03,.060)');          // the closed eyes: a third longer and thicker
  const BODY = swap(glsl.clawd, '.045:.12', '.15:.12');                                                                   // the shoulders melt into the body
  const GLSL = glsl.common + FACE + glsl.hat.replace('vec3(-.40,.55,0))-1.62', 'vec3(-.60,.20,.40))-2.05').replace('const float K=15.', 'const float K=11.').replace('/K+.070', '/K+.135').replace('uHat[15]', 'uHat[22]').replace('i<13', 'i<20').replaceAll('float(13)', 'float(20)').replaceAll('uHat[14]', 'uHat[21]').replace('smoothstep(-.05,.30,-w.x*.75-w.y*.35), m=smoothstep(.24,.38,bu)*smoothstep(.80,.60,bu), f=sin((bu-.26)*44.)', 'smoothstep(.0,.26,w.x*.6-w.y*.65), m=smoothstep(.16,.26,bu)*smoothstep(.58,.44,bu), f=sin((bu-.18)*64.)').replace('-(q.y+.02),.05)', '-(q.y+.02+3.*max(length(q.xz)-.80,0.))*.35,.05)') + BODY + `
uniform vec4 uBox, uLid, uLidR;                              // box: x z yaw height | lid: middle of its lower edge, bow scale | lid: yaw, lean back, roll
const vec3 GH=vec3(1.38,0.,.98);
vec3 toGift(vec3 p){ p.xz-=uBox.xy; float c=cos(uBox.z),s=sin(uBox.z); p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z); return p; }
float rr2(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float dPaper(vec3 q){ float H=uBox.w, u=q.y/H-.5; vec2 e=q.xz*(1.-.030*cos(u*2.6)); float r=rr2(e,GH.xz,.20);                 // slightly inflated walls
  vec2 w=vec2(r,max(-q.y,q.y-H+.02))+.09; float o=min(max(w.x,w.y),0.)+length(max(w,0.))-.09; float walls=smax(o,-(r+.13),.05);
  vec2 l=vec2(abs(r+.035)-.085,abs(q.y-H+.085)-.095)+.05; float lip=min(max(l.x,l.y),0.)+length(max(l,0.))-.05;          // the folded edge
  return min(walls,lip); }
float dBand(vec3 q,float paper){ return smax(paper-.045,min(abs(q.x)-.27,abs(q.z)-.27),.05); }
vec3 toLid(vec3 p){ p-=uLid.xyz; p.xz=rot2(-uLidR.x)*p.xz; p.xy=rot2(-uLidR.z)*p.xy; p.yz=rot2(-uLidR.y)*p.yz; return p-vec3(0.,LH.y,0.); }
float dLidPaper(vec3 q){ float k=1.-.02*cos(q.x*1.5)*cos(q.y*1.1); float d=sdRoundBox(vec3(q.xy,q.z*k),LH,.13); return d*.97; }
float dLidBand(vec3 q,float paper){ return smax(paper-.045,min(abs(q.x)-.19,abs(q.y)-.19),.05); }
float dLidBow(vec3 q){ float s=uLid.w; q-=vec3(0.,.05,LH.z+.13*s); float b=length(q)-.85*s; if(b>.3) return b; return dBow(q/s)*s; }
float dGift(vec3 p){ vec3 q=toGift(p); float b=length(q-vec3(0.,.68,0.))-1.95; if(b>.3) return b; float a=dPaper(q); return min(a,dBand(q,a))*.94; }
float dLid(vec3 p){ vec3 q=toLid(p); float b=length(q)-1.85; if(b>.3) return b; float a=dLidPaper(q); return min(min(a,dLidBand(q,a)),dLidBow(q))*.95; }
float map(vec3 p){ return min(dClawd(p),min(dGift(p),dLid(p))); }
Mat satin(vec3 alb,float r){ Mat m=paint(alb,r,1.); m.sheen=.35; m.sss=.2; return m; }
Mat paperM(vec2 u){ vec2 g=u*2.3; g.x+=.5*mod(floor(g.y),2.); float d=length(fract(g)-.5); return satin(mix(S(.045,.44,.305),S(.10,.58,.42),smoothstep(.16,.13,d)),.30); }
Mat ribbonM(){ Mat m=goldSoftM(); m.rough=.24; return m; }
Mat material(vec3 p, inout vec3 n){ float c=dClawd(p), g=dGift(p), l=dLid(p);
  if(c<=min(g,l)) { vec3 q=toBody(p); Mat m=clawdM(p,n); if(dHat(q)<dSkin(q)||q.z<.3) return m;                       // his cheeks: on the face only, not on the paws in front of it
    vec2 b=vec2(abs(q.x-.02)-.90,q.y+.175)/vec2(.20,.12); m.alb=mix(m.alb,S(.93,.30,.29),smoothstep(1.15,.2,length(b))*.80*smoothstep(.06,.12,min(dArm(q,0),dArm(q,1))));
    float t=smoothstep(-.52,-.86,q.x); m.coat*=1.-t; m.emit+=m.alb*vec3(1.,.85,.8)*.13*t; m.coat*=1.-smoothstep(.70,.85,q.x)*smoothstep(-.20,-.38,q.y); return m; }                  // under the hanging tail: no torn reflections, warm bounce light
  if(g<l){ vec3 q=toGift(p); float a=dPaper(q); if(dBand(q,a)<a) return ribbonM(); float r=rr2(q.xz,GH.xz,.20); if(r<-.09) return satin(S(.93,.86,.70),.5);
    vec3 k=abs(toGift(p+n)-q); return paperM(k.z>k.x?q.xy:q.zy+vec2(.3,0.)); }
  vec3 q=toLid(p); float a=dLidPaper(q); if(dLidBow(q)<=min(a,dLidBand(q,a))) return satin(S(.80,.055,.105),.22); if(dLidBand(q,a)<a) return ribbonM(); vec3 k=abs(q)-LH; return paperM(k.z>max(k.x,k.y)-.05?q.xy:k.x>k.y?q.zy:q.xz); }
`.replace(/LH\b/g, 'vec3(.66,.84,.17)');

  // ---- acting ------------------------------------------------------------------------------
  const POP = 16, BORN = 22;
  const breath = keys(N, [[11.5, 0, 'ss'], [31.5, 1, 'ss']]);                                                       // 0 = breathed out: 21 frames in, 27 out
  const nod = keys(N, [[16, 0], [18.4, 1, 'out'], [21.6, -0.42], [25, 0.14], [28.5, 0]]);                       // pop! the head dips, comes up a little too far, settles: still asleep
  const twitch = keys(N, [[17, 0], [19, 1, 'out'], [22, 0]]);                                                   // and one paw jumps
  const tail = follow(N, FPS, (f) => 0.34 * (breath(f) - 0.5) + 0.42 * nod(f), 0.85, 0.16);

  // the sleeping hat: slid to one side, its tail falls over the corner of the box. The spine is laid out in his body space.
  const HP = { x: -0.40, y: 0.93, z: 0.04, tilt: 25 * D2R, nod: 0.12, s: 0.88 }, up = [-Math.sin(HP.tilt), Math.cos(HP.tilt)];
  const SPINE = [[HP.x - 0.09 * up[0], HP.y - 0.09 * up[1], 0.04], [HP.x + 0.50 * up[0], HP.y + 0.50 * up[1], 0.06], [-0.84, 1.72, 0.16], [-1.18, 1.64, 0.36], [-1.40, 1.26, 0.62], [-1.36, 0.80, 0.90], [-1.17, 0.36, 1.12], [-1.15, -0.10, 1.26], [-1.36, -0.50, 1.30]];
  function hat(sway) { // sway(late): how far the hanging part has swung (radians), the end a few frames late
    const pts = SPINE.map(([x, y, z], i) => { const k = ss(3, 8, i), sw = sway(4 * k); return [x + sw * 0.55 * k, y + Math.abs(sw) * 0.1 * k, z + sw * 0.25 * k]; }), L = pts.length - 1;
    const at = (u) => { const g = clamp(u) * L, i = Math.min(L - 1, Math.floor(g)), t = g - i, P = (k) => pts[clamp(k, 0, L)], [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)]; return [0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)); };
    const loc = (q) => { let x = q[0] - HP.x, y = q[1] - HP.y, z = q[2] - HP.z; const c = Math.cos(HP.tilt), n = Math.sin(HP.tilt), e = Math.cos(HP.nod), m = Math.sin(HP.nod); [x, y] = [c * x + n * y, -n * x + c * y]; [y, z] = [e * y + m * z, -m * y + e * z]; return [x / HP.s, y / HP.s, z / HP.s]; };
    const len = [0]; for (let i = 1; i <= 120; i++) len.push(len[i - 1] + Math.hypot(...at(i / 120).map((v, j) => v - at((i - 1) / 120)[j])));
    const byLen = (v) => { let i = 1; while (i < 120 && len[i] < v * len[120]) i++; return at((i - 1 + (v * len[120] - len[i - 1]) / (len[i] - len[i - 1])) / 120); }, out = [];
    for (let k = 0; k < 21; k++) { const u = k < 3 ? k * 0.065 : 0.13 + (k - 2) / 18 * 0.825; const w = 0.10 * ss(0, 0.2, u) * ss(1, 0.8, u), q = [-1, -0.5, 0, 0.5, 1].map((t) => byLen(clamp(u + t * w))); out.push(...loc([0, 1, 2].map((j) => q.reduce((a, v) => a + v[j] / 5, 0))), 0.60 * Math.pow(1 - u, 1.5) + 0.185); }
    out.push(...loc(byLen(1)), 0.292); return { uHat: K.arr(out), uHatP: [HP.x, HP.y, HP.z, HP.s], uHatR: [HP.tilt, HP.nod, 0] }; }

  const cy = Math.cos(BOX.yaw), sy = Math.sin(BOX.yaw), gift = (x, y, z) => [BOX.x + cy * x + sy * z, y, BOX.z - sy * x + cy * z];
  const PAWS = [0.72, 0.78];
  const rig = (f) => { const b = breath(f), j = nod(f), up = BOX.h + 0.022 * b, tw = 0.07 * twitch(f);
    const r = K.clawd({ x: BOX.x, y: 0.72 + 0.03 * b - 0.075 * j, z: BOX.z - 0.02, yaw: BOX.yaw, lean: (5.7 - 3.3 * b + 2.6 * j) * D2R, sx: 1.085 + 0.035 * b + 0.012 * j, sy: 0.98 + 0.065 * b - 0.02 * j, sz: 1.02, blush: 0, eyes: { x: 0.02, y: 0.02 - 0.02 * j, mode: 2 },
      armL: { r: 0.215, hand: gift(-PAWS[0], up + 0.02, 0.98), shoulder: [-0.80, -0.30, 0.30] }, armR: { r: 0.215, hand: gift(PAWS[1], up + 0.02 + tw, 0.98), shoulder: [0.72, -0.40, 0.42] } });
    for (const [i, sd] of [[8, -1], [24, 1]]) { const t0 = sd > 0 ? tw : 0, a = r.toBody(gift(sd * PAWS[sd > 0 ? 1 : 0], up + 0.03 + t0, 1.02)), t = r.toBody(gift(sd * (PAWS[sd > 0 ? 1 : 0] - 0.03), up - 0.17 + 1.6 * t0, 1.10 + 0.6 * t0)); r.u.uCA.arr.set([...a, 0.20, ...t], i); }   // the paws hang over the rim
    Object.assign(r.u, hat((late) => tail(f - late))); return r; };
  function uniforms(f, hold = f) {
    return { ...K.camera({ scale: 1.0, x: -0.27, y: 2.07 }), ...K.STUDIO, ...rig(hold).u, uBox: [BOX.x, BOX.z, BOX.yaw, BOX.h], uLid: [1.44, 0.15, 0.42, 0.92], uLidR: [-0.16, 0.16, 14 * D2R, 0] };
  }
  // ---- the snore bubble: soap, drawn as light ------------------------------------------------
  const NOSE = [-0.02, -0.08, 0.90], DIR = 0.88; // it hangs at his nose and grows to the lower right, over the cheek
  function bubble(g, x, y, r, sq, rot, al = 1) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(1 + sq, 1 - sq); g.globalAlpha = al; // its neck points to -x
    const skin = (q) => { const t = 0.42, n = q * 1.17; g.beginPath(); g.arc(0, 0, q, Math.PI + t, Math.PI - t + 2 * Math.PI); g.quadraticCurveTo(-q * 1.0, q * 0.14, -n, 0); g.quadraticCurveTo(-q * 1.0, -q * 0.14, -q * Math.cos(t), -q * Math.sin(t)); g.closePath(); };
    const c = g.createRadialGradient(-r * 0.12, -r * 0.16, r * 0.30, 0, 0, r); c.addColorStop(0, 'rgba(242,240,255,.40)'); c.addColorStop(0.55, 'rgba(230,225,255,.54)'); c.addColorStop(0.88, 'rgba(204,194,255,.80)'); c.addColorStop(1, 'rgba(236,230,255,.85)');
    g.fillStyle = c; skin(r); g.fill(); g.lineJoin = 'round';
    const w = Math.min(3.4, r * 0.16); g.lineWidth = w; g.strokeStyle = '#efeaff'; skin(r - w * 0.9); g.stroke();
    g.lineWidth = Math.min(2.4, r * 0.14); g.strokeStyle = '#6a4fc4'; skin(r); g.stroke();
    if (r > 9) { g.rotate(-rot); g.lineCap = 'round'; g.lineWidth = r * 0.10; g.strokeStyle = 'rgba(255,170,214,.75)'; g.beginPath(); g.arc(0, 0, r * 0.76, 0.25, 1.15); g.stroke(); g.strokeStyle = 'rgba(150,232,255,.75)'; g.beginPath(); g.arc(0, 0, r * 0.76, 1.40, 1.85); g.stroke();
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(-r * 0.42, -r * 0.44, r * 0.25, r * 0.135, -0.78, 0, 7); g.fill(); g.beginPath(); g.arc(-r * 0.66, -r * 0.08, r * 0.065, 0, 7); g.fill(); }
    g.restore(); }
  const grow = keys(N, [[21.9, 0, 'hold'], [22, 1.5, 'hold'], [28, 12, 'out'], [34, 14.5, 'ss'], [48, 34, 'ss'], [58, 37.5, 'ss'], [62, 36.8], [63.9, 40, 'in']].map(([a, v, e]) => [a % N, v, e])), size = (f) => { const g = wrap(f, N); return g >= POP && g < BORN ? 0 : grow(g); };   // it swells as he breathes out
  function place(f, P) { const r = size(f), n = P(rig(f).toWorld(NOSE)), k = Math.sin(TAU * f / 12), d = DIR + 0.10 * Math.sin(TAU * f / 24); return { r, x: n[0] + Math.cos(d) * r * 1.17, y: n[1] + Math.sin(d) * r * 1.17, sq: 0.022 * k * clamp(r / 30), rot: d }; }
  function light(g, f, P) { const b = place(f, P); if (b.r > 1.5) bubble(g, b.x, b.y, b.r, b.sq, b.rot);
    const a = Math.round(wrap(f - POP, N)); if (a < 3) { const q = place(POP - 0.01, P); g.save(); g.lineCap = 'round'; // it bursts into four little arcs
      for (let i = 0; i < 4; i++) { const t = 0.06 + i * TAU / 4, r = q.r * [0.98, 1.12, 1.2][a], h = [0.42, 0.27, 0.12][a]; for (const [w, c] of [[[8, 6.5, 4.6][a], '#6a4fc4'], [[4.4, 3.4, 2.2][a], '#f4f0ff']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.arc(q.x, q.y, r, t - h, t + h); g.stroke(); } } g.restore(); } }
  K.scene({ name: 'claude-idle', frames: N, fps: 1000/60, glsl: GLSL, uniforms, fx: light });
})();
