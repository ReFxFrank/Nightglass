/* KIT: everything the 3D toy set shares: maths, camera, lights, materials, props, the hat, Clawd, the light layer.
 *
 * World units: 1 = 100 px of the 512 px frame. x to the right, y up, z toward the viewer. The floor is y = 0.
 * With the default camera a point (x, y) lands at about px = 256 + 97*(x + .085), py = 256 - 97*(y - 1.86).
 * A scene file calls KIT.scene({...}); see README.md. */
(function () {
  'use strict';
  const D2R = Math.PI / 180, TAU = Math.PI * 2, HAT_N = 14;

  // ---- maths -------------------------------------------------------------------------------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, u) => a + (b - a) * u;
  const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };            // smooth step a..b
  const inOut = (u) => { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
  const outCubic = (u) => 1 - Math.pow(1 - clamp(u), 3), inQuad = (u) => clamp(u) ** 2;
  const outBack = (u, k = 1.7) => { u = clamp(u) - 1; return 1 + (k + 1) * u * u * u + k * u * u; };
  const wrap = (f, n) => ((f % n) + n) % n;
  /** a window over the loop: up a..b, holds, down c..d. It may run past the seam (d > n). */
  const win = (f, n, a, b, c, d) => { let g = wrap(f, n); if (g < a) g += n; return g > d ? 0 : ss(a, b, g) * (1 - ss(c, d, g)); };
  const EASE = { io: inOut, in: inQuad, out: outCubic, back: outBack, lin: (u) => clamp(u), hold: (u) => (u >= 1 ? 1 : 0), ss: (u) => ss(0, 1, u) };
  /** key poses over a loop of n frames: keys(40, [[0, 1], [8, 0.8, 'in'], [12, 1.1, 'out']]) -> value(f). The third item says how it ARRIVES at that key. */
  function keys(n, list) { const L = list.slice().sort((a, b) => a[0] - b[0]);
    return (f) => { const g = wrap(f, n); let j = L.findIndex((k) => k[0] > g); if (j < 0) j = L.length; const a = L[(j - 1 + L.length) % L.length], b = L[j % L.length], span = wrap(b[0] - a[0], n) || n, u = wrap(g - a[0], n) / span; return lerp(a[1], b[1], (EASE[b[2]] || EASE.io)(u)); }; }
  /** a damped spring chasing target(f), run until it repeats: hat tails, cords, bows. freq in Hz, damp .15 floppy .. 1 no overshoot */
  function follow(n, fps, target, freq = 2.2, damp = 0.3) { const sub = 16, m = n * sub, dt = 1 / (fps * sub), w = TAU * freq, out = new Float64Array(m), tg = Float64Array.from({ length: m }, (_, i) => target(i / sub)); let x = tg[0], v = 0;
    for (let loop = 0; loop < 24; loop++) for (let i = 0; i < m; i++) { v += (w * w * (tg[i] - x) - 2 * damp * w * v) * dt; x += v * dt; out[(i + 1) % m] = x; }
    return (f) => { const u = wrap(f, n) * sub, i = Math.floor(u), k = u - i; return out[i % m] * (1 - k) + out[(i + 1) % m] * k; }; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const add = (p, ...m) => p.map((v, i) => v + m.reduce((s, [q, k]) => s + q[i] * k, 0));
  const arr = (a) => ({ arr: new Float32Array(a) });

  // ---- camera and studio -------------------------------------------------------------------
  const CAMERA = { dist: 15, pitch: 9 * D2R, yaw: 0, scale: 0.968, x: -0.085, y: 1.86, z: 0.1 };
  function camera(o = {}) { const c = { ...CAMERA, ...o }, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), fwd = [-sy * cp, -sp, -cy * cp];
    return { uCamP: [c.x - fwd[0] * c.dist, c.y - fwd[1] * c.dist, c.z - fwd[2] * c.dist], uCamX: [cy, 0, -sy], uCamY: [-sy * sp, cp, -cy * sp], uCamZ: fwd, uFocal: c.dist / 5.12 * c.scale }; }
  const project = (p, u) => { const r = p.map((v, i) => v - u.uCamP[i]), d = (q) => r[0] * q[0] + r[1] * q[1] + r[2] * q[2], k = u.uFocal * 512 / d(u.uCamZ); return [256 + d(u.uCamX) * k, 256 - d(u.uCamY) * k]; };
  const STUDIO = {
    uKeyP: [-4.3, 6.4, 6.0, 1.5], uKeyC: [1.62, 1.50, 1.36], uKeyF: 8.0,             // big warm soft box, upper left front
    uRimP: [5.6, 3.6, -6.6, 1.0], uRimC: [1.55, 1.45, 2.9],                          // cool violet light from behind right
    uKickP: [-6.0, 1.6, 3.0, 2.2], uKickC: [0.16, 0.15, 0.20],
    uDomeT: [0.34, 0.36, 0.46], uDomeH: [0.25, 0.24, 0.31], uDomeB: [0.24, 0.17, 0.16], uEnvSpec: 1.0,
    uFloor: [0, 0], uFlashP: [0, 0, 9, 0.2], uFlashC: [0, 0, 0],
  };

  // ---- GLSL --------------------------------------------------------------------------------
  const G = {};
  G.common = `
vec3 S(float r,float g,float b){ return pow(vec3(r,g,b),vec3(2.2)); }   // a colour as you would write it in sRGB (0..1)
// wool: a smooth union of round curls; about -.44 in the gaps, 0 on top of a curl
float wool(vec3 x){ vec3 i=floor(x), f=fract(x); float s=0.; for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){ vec3 g=vec3(a,b,c), o=h33(i+g)*.66+.17, r=g+o-f; s+=exp(-8.5*dot(r,r)); } return max(log(max(s,1e-5))/8.5,-.44); }
// a flash or a glowing thing that lights the others: set uFlashP (xyz, radius) and uFlashC (colour x power) from the scene
uniform vec4 uFlashP; uniform vec3 uFlashC; vec4 flashLight(){ return uFlashP; } vec3 flashColor(){ return uFlashC; }

// ---- materials
Mat paint(vec3 alb,float rough,float coat){ Mat m; m.alb=alb; m.rough=rough; m.coat=coat; m.metal=0.; m.emit=vec3(0); m.sheen=0.; m.sss=0.; return m; }
Mat vinylM(vec3 alb){ Mat m=paint(alb,.24,1.); m.sss=1.; return m; }                                         // Clawd's skin
Mat glossM(vec3 alb){ Mat m=paint(alb,.10,1.); m.sss=.3; return m; }                                         // hard shiny plastic
Mat lacquerM(vec3 alb){ Mat m=paint(alb,.09,1.); m.metal=.82; return m; }                                    // mirror baubles
Mat steelM(){ Mat m=paint(S(.84,.87,.93),.13,1.); m.metal=1.; return m; }
Mat goldM(){ Mat m=paint(S(1.,.76,.30),.14,1.); m.metal=1.; return m; }
Mat goldSoftM(){ Mat m=paint(S(1.,.80,.20),.18,1.); m.metal=.45; return m; }                                 // the forged star: brighter, less mirror
Mat snowM(){ Mat m=paint(S(.95,.965,1.),.55,.35); m.sss=.6; m.sheen=.15; return m; }
Mat feltM(vec3 q,vec3 alb,vec3 dark,float fold){ float w=vnoise(q*38.)*.5+vnoise(q*77.)*.5; Mat m=paint(mix(alb,dark,clamp(fold*.85,0.,1.))*(.93+.14*w),.8,.12); m.sheen=.75; m.sss=.3; return m; }
Mat redFeltM(vec3 q,float fold){ return feltM(q,S(.690,.125,.170),S(.42,.060,.105),fold); }                  // hat, stocking, bows
Mat fleeceM(vec3 q,inout vec3 n){ n=normalize(n+.42*(vec3(vnoise(q*46.),vnoise(q*46.+7.3),vnoise(q*46.+13.1))-.5)); Mat m=paint(S(.955,.955,.975),.9,0.); m.sheen=.30; m.sss=.9; return m; }
Mat barkM(vec3 u){ float a=atan(u.z,u.x), g=vnoise(vec3(cos(a)*14.,u.y*2.5,sin(a)*14.)); return paint(mix(S(.38,.215,.150),S(.62,.40,.275),g),.75,.3); }
Mat candyM(vec3 c){ float f=fract(c.z*2.3+atan(c.y,c.x)/(2.*PI)); return paint(mix(S(.96,.955,.965),S(.82,.10,.16),smoothstep(.0,.03,f)*smoothstep(.53,.50,f)),.18,1.); } // c.z along the stick
Mat glowM(vec3 e){ Mat m=paint(vec3(.02),.6,0.); m.emit=e; return m; }                                       // light: 1.0 = full white, only this spills a halo

// ---- props (p is local to the prop)
// bauble of radius r hanging from its cap (centre at the origin, cap on +y)
float dBauble(vec3 p,float r){ float d=length(p)-r; float c=sdCyl(p-vec3(0,r*1.02,0),r*.27,r*.15,r*.05); vec3 q=p-vec3(0,r*1.30,0); float t=length(vec2(length(q.xy)-r*.13,q.z))-r*.045; return min(d,min(c,t)); }
Mat baubleM(vec3 p,float r,vec3 col){ if(p.y>r*.86&&length(p)>r*1.004) return goldM(); return lacquerM(col); }
// bell: mouth at y=0 (radius .60), top at y=1, a little ball on top. Scale it yourself. The clapper hangs from (0,.55,0).
float bellR(float y){ return .350+.250*pow(1.-clamp(y,0.,1.),3.6); }
float dBell(vec3 p){ float r=length(p.xz), y=p.y; float dome=sqrt(max(0.,1.-pow(clamp((y-.52)/.48,0.,1.),2.2))); float R=bellR(y)*dome; float o=max((r-R)*.74,max(-y,y-1.)*.8);
  float in_=max((r-(bellR(y)-.055)*sqrt(max(0.,1.-pow(clamp((y-.46)/.48,0.,1.),2.2))))*.74,y-.94); float lip=length(vec2(r-.585,y-.035))-.060; float ring=length(vec2(r-.392,y-.30))-.022; float knob=length(p-vec3(0,1.05,0))-.105; return min(min(max(o,-in_),min(lip,ring)),knob)*.9; }
// jingle bell of radius 1: a ball with a belt and a slot; the slot side is -y. dark = inside the slot
float dJingle(vec3 p,out float dark){ float b=length(p)-1.; float slot=min(sdRoundBox(p-vec3(0,-.72,0),vec3(.62,.60,.055),.05),length(p-vec3(.60,-.72,0))-.17); slot=min(slot,length(p-vec3(-.60,-.72,0))-.17); dark=smoothstep(.03,-.03,slot+.02); float belt=length(vec2(length(p.xz)-1.,p.y))-.075; float loop=length(vec2(length(p.xy-vec2(0,1.12))-.15,p.z))-.055; return min(min(smax(b,-slot,.05),belt),loop)*.9; }
float dClapper(vec3 p,vec2 tilt){ vec3 a=vec3(0,.55,0), b=a+normalize(vec3(tilt.x,-1.,tilt.y))*.60; return min(sdCapsule(p,a,b,.03),length(p-b)-.105); }
// bow: knot at the origin, two plump loops, two tails with a notch; about 1.15 wide and .75 high
float dBow(vec3 p){ vec3 q=vec3(abs(p.x),p.yz); vec3 l=q; l.xy=rot2(-.20)*l.xy; float x=clamp(l.x,0.,.6), h=.055+.185*smoothstep(-.02,.36,x)-.05*smoothstep(.36,.56,x), t=.060+.075*smoothstep(0.,.28,x); float body=(length(vec2(l.y/h,l.z/t))-1.)*min(h,t)*.80; float loop=smax(body,l.x-.545,.12);
  float dent=length((l-vec3(.345,-.01,.150))/vec3(.150,.105,.085))-1.; loop=smax(loop,-dent*.085,.05); loop+=.010*smoothstep(.30,.08,l.x)*cos(l.y*62.);
  vec3 e=q-vec3(.05,-.06,-.02); e.xy=rot2(-.50)*e.xy; float ty=clamp(-e.y,0.,.6); float w=.060+.085*smoothstep(0.,.45,ty); float tail=sdRoundBox(e-vec3(0.,-.27,.030*sin(ty*11.)),vec3(w,.27,.030),.028); tail=smax(tail,-(e.y+.40+abs(e.x)*1.1),.015); float knot=sdRoundBox(p-vec3(0.,0.,.03),vec3(.095,.100,.100),.08); return min(min(loop,tail),knot)*.80; }
`;

  // Eyes are paint. e = position from the eye's centre in units where an open eye is .584 high and .274 wide, sd = -1 left / +1 right.
  // E = (.., .., open, mode), F = (lid, lid tilt, ..). Modes: 0 open | 1 squeezed > < | 2 asleep (closed, hanging arcs) | 3 happy (closed, raised arcs)
  G.face = `
float arcD(vec2 p,float r,float a,float w){ p.x=abs(p.x); vec2 sc=vec2(sin(a),cos(a)); return (sc.y*p.x>sc.x*p.y?length(p-sc*r):abs(length(p)-r))-w; }
float eyeShape(vec2 e,float sd,vec4 E,vec4 F){
  if(E.w>2.5) return arcD(e+vec2(0.,.135),.185,1.02,.050); if(E.w>1.5) return arcD(vec2(e.x,-e.y+.095),.185,1.02,.046);
  if(E.w>.5){ vec2 m=vec2(e.x*sd,abs(e.y)), a=vec2(-.115,0), b=vec2(.130,.155), pa=m-a, ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.))-.054; }
  float H=.292*E.z, r=.137, hh=max(H-r,0.); vec2 k=e; if(H<r) k.y*=r/H; k.y-=clamp(k.y,-hh,hh); float d=length(k)-r;
  float lid=F.x, tl=F.y; if(lid>.02) d=max(d,(e.y-(.285-.150*lid+.78*tl*e.x*sd))/sqrt(1.+.61*tl*tl)); return d; }
vec3 eyeInk(vec2 e,vec4 E){ return E.w>.5?S(.10,.045,.075):mix(S(.075,.045,.085),S(.235,.125,.215),smoothstep(.02,-.30,e.y)); }
Mat eyeM(vec2 e,vec3 dark,vec4 E,vec4 F){ gShine=0.; Mat m=paint(dark,.9,0.);
  if(E.w<.5&&E.z>.35){ float z=min(E.z,1.), s=.55+.45*z; vec2 c1=(e-vec2(-.040,.126*z-F.x*.055))/vec2(1.,1.14), c2=e-vec2(.046,-.112*z); float c=min(length(c1)-.056*s,length(c2)-.027*s); if(c<0.) m.emit=vec3(1.12); }
  return m; }
`;

  // The hat, in the wearer's space: trim ring at uHatP.xyz, scale uHatP.w, uHatR = (tilt in the picture, tilt toward the viewer, turn)
  G.hat = `
uniform vec4 uHat[${HAT_N + 1}], uHatP; uniform vec3 uHatR;
vec3 toHat(vec3 q){ q-=uHatP.xyz; q.xy=rot2(-uHatR.x)*q.xy; q.yz=rot2(-uHatR.y)*q.yz; return q/uHatP.w; }
float dHatCone(vec3 q,out float fold){ const float K=15.; float sm=0., bu=0.; vec2 w=vec2(0);
  for(int i=0;i<${HAT_N - 1};i++){ vec4 a=uHat[i], b=uHat[i+1]; vec3 pa=q-a.xyz, ba=b.xyz-a.xyz; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); vec3 o=pa-ba*h; float g=exp(-K*min(length(o)-mix(a.w,b.w,h),4.)); sm+=g; bu+=g*(float(i)+h); w+=g*o.xy; }
  bu/=sm*float(${HAT_N - 1}); w/=sm; float d=-log(sm)/K+.070; fold=0.;
  if(d<.22){ float in_=smoothstep(-.05,.30,-w.x*.75-w.y*.35), m=smoothstep(.24,.38,bu)*smoothstep(.80,.60,bu), f=sin((bu-.26)*44.); fold=in_*m*(.5-.5*f); d+=in_*m*(.018-.019*f); d-=.022*exp(-pow((bu-.12)/.06,2.)); }
  return smax(d*.78,-(q.y+.02),.05); }
float dTrim(vec3 t){ float d=length(vec2(length(t.xz)-.790,t.y*.92))-.158; if(d<.2) d-=.165*(wool(t*6.2)+.22); return d*.64; }
float dPom(vec3 q){ vec3 t=q-uHat[${HAT_N}].xyz; float d=length(t)-uHat[${HAT_N}].w+.02; if(d<.2) d-=.165*(wool(t*6.2+3.)+.22); return d*.64; }
float dHat(vec3 q){ vec3 h=toHat(q); float b=length(h-vec3(-.40,.55,0))-1.62; if(b>.3) return b*uHatP.w; float f; return min(dHatCone(h,f),min(dTrim(h),dPom(h)))*uHatP.w; }
Mat hatM(vec3 q,inout vec3 n){ vec3 h=toHat(q); float f, c=dHatCone(h,f); if(min(dTrim(h),dPom(h))<c) return fleeceM(h,n); return redFeltM(h,f); }
`;

  // Clawd: feet on uCB.xyz, body space has its origin at the middle of the block
  G.clawd = `
uniform vec4 uCB, uCS, uCL, uCA[8], uCE, uCF; // place + roll | scale + yaw | leg lifts FL FR BL BR | arms | eyes x y open mode | lid, lid tilt, blush, kick
const vec3 BH=vec3(1.22,.94,.74); const float BCY=1.40;
vec3 toBody(vec3 p){ p-=uCB.xyz; p.xy=rot2(-uCB.w)*p.xy; float c=cos(uCS.w),s=sin(uCS.w); p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z); p/=uCS.xyz; p.y-=BCY; return p; }
float faceZ(vec3 q){ vec2 e=q.xy/BH.xy; return (1.+.045*cos(q.y*1.5)-.03*q.y)*(1.10-.20*min(dot(e,e),1.7)); }
float dClay(vec3 q){ float k=1.+.045*cos(q.y*1.5)-.03*q.y; vec3 a=vec3(q.x/k,q.y,q.z/faceZ(q)); float d=sdRoundBox(a,BH,.47);
  float sx=sign(q.x); vec3 l=vec3(abs(q.x),q.yz); vec2 lf=q.x<0.?uCL.xz:uCL.yw; float kick=smoothstep(-.80,-1.40,q.y);
  float g=min(sdRoundBox(l-vec3(.88+uCF.w*kick,-1.07+lf.x,.32),vec3(.225,.34,.235),.15),sdRoundBox(l-vec3(.35,-1.07+lf.y,-.24),vec3(.225,.34,.235),.15)); d=smin(d,g,.13);
  if(uCF.x>.02&&q.z>.4){ float lid=uCF.x; vec3 e=vec3((q.x-sx*.63-uCE.x)*sx,q.y-.10-uCE.y,q.z-BH.z*faceZ(q)); float y0=.320-.150*lid; d=smin(d,sdCapsule(e,vec3(-.155,y0-.118*uCF.y,-.018),vec3(.155,y0+.118*uCF.y,-.018),.058*smoothstep(0.,.35,lid)),.05); }
  return d; }
float dArm(vec3 q,int s){ vec4 A=uCA[s*4], B=uCA[s*4+1], T=uCA[s*4+2], U=uCA[s*4+3]; float r=sdCone2(q,A.xyz,B.xyz,A.w,B.w); if(U.w>0.){ r=smin(r,length((q-B.xyz)*vec3(1.,1.,1.06))-U.w,.09); if(T.w>0.) r=smin(r,sdCapsule(q,T.xyz,U.xyz,T.w),.045); } return r; }
float dSkin(vec3 q){ float d=dClay(q); d=smin(d,dArm(q,0),uCA[3].w>0.?.045:.12); return smin(d,dArm(q,1),uCA[7].w>0.?.045:.12); }
float clawdK(){ return min(uCS.x,min(uCS.y,uCS.z)); }
float dClawd(vec3 p){ vec3 q=toBody(p); float b=length(q-vec3(0.,.35,0.))-2.75; if(b>.3) return b*clawdK(); return min(dSkin(q),dHat(q))*clawdK(); }
float eyeD(vec3 q,out vec2 e){ float sd=q.x<0.?-1.:1.; e=vec2(q.x-sd*.63-uCE.x,q.y-.10-uCE.y); return eyeShape(e,sd,uCE,uCF); }
Mat clawdM(vec3 p,inout vec3 n){ vec3 q=toBody(p); if(dHat(q)<dSkin(q)) return hatM(q,n);
  vec2 e; float ed=q.z>.35&&q.y<.75?eyeD(q,e):1., ink=smoothstep(.0075,-.0075,ed); vec3 dark=ink>0.?eyeInk(e,uCE):vec3(0);
  if(ink>=1.) return eyeM(e,dark,uCE,uCF);
  Mat m=vinylM(S(.800,.468,.372)); vec2 b=vec2(abs(q.x-uCE.x*.4)-.87,q.y+.225-uCE.y*.3)/vec2(.20,.12); m.alb=mix(m.alb,S(.90,.33,.30),smoothstep(1.15,.25,length(b))*step(.3,q.z)*.62*uCF.z);
  m.alb=mix(m.alb,dark,ink); m.coat*=1.-ink; m.sss*=1.-ink; return m; }
`;

  // ---- rigs --------------------------------------------------------------------------------
  const soft = (v) => v > 0 ? 0.42 * (1 - Math.exp(-v / 0.42)) : v; // the tail can fly up, but not out of the frame
  /** the hat. tail / lag: radians the tail / its end are lifted from hanging (about -.5 .. +.6); squash 0..0.1 on a hit; lift = trim hops off the head.
   *  Where: x y z = middle of the trim in the wearer's space, s = scale, tilt / nod in radians, len / bend for another shape */
  function hat(o = {}) {
    const h = { x: -0.10, y: 0.955, z: -0.02, s: 1, tilt: 7 * D2R, nod: 0, tail: 0, lag: 0, squash: 0, lift: 0, len: 2.27, bend: 134 * D2R, pom: 0.292, ...o };
    const out = [], n = 78, L = h.len * (1 - h.squash), fat = 1 + h.squash * 0.6, R = (u) => (0.735 * Math.pow(1 - u, 1.04) + 0.098) * fat, pts = [];
    let x = -0.012, y = -0.094 + h.lift * 0.2;
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push([x, y, u]); const t = Math.PI / 2 - 2 * D2R + h.bend * ss(0.26, 0.84, u) - soft(h.tail) * 0.95 * ss(0.22, 0.72, u) - soft(h.lag) * 0.85 * ss(0.55, 1, u); x += Math.cos(t) * L / n; y += Math.sin(t) * L / n; }
    for (let k = 0; k < HAT_N; k++) { const p = pts[Math.round(k * n / (HAT_N - 1))]; out.push(p[0], p[1], 0.10 * p[2], R(p[2])); }
    const e = pts[n], q = pts[n - 3], dl = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1; out.push(e[0] + (e[0] - q[0]) / dl * 0.16, e[1] + (e[1] - q[1]) / dl * 0.16, 0.12, h.pom);
    return { uHat: arr(out), uHatP: [h.x, h.y + h.lift * 0.8, h.z, h.s], uHatR: [h.tilt, h.nod, 0] };
  }

  /** Clawd. Everything is optional.
   *  x, y, z      where his feet stand (y also = how high he hops)
   *  lean         radians, + = leans to the viewer's right;  yaw + = turns toward the viewer's left... keep .15-.35
   *  sx, sy       squash and stretch (keep sx*sy about 1)
   *  legs         [front left, front right, back left, back right] lifts, 0 .. .25;  kick = feet apart, 0 .. .08
   *  eyes         { x, y (look, about +-.08), open 0..1.06, mode 0 open | 1 > < | 2 asleep | 3 happy }
   *  lid, lidTilt eyelids: lid 0..1, lidTilt + = determined, - = worried (default = lid);  blush 0..1.6
   *  armL, armR   a stub: { angle (radians, + = up), len .5 }
   *               or a mitt that reaches a WORLD point: { hand: [x,y,z], shoulder: [x,y,z] in body space, r: .238, grip: { ax: [..], side: [..] } }  (grip = thumb around a handle)
   *  hat          options of hat() */
  function clawd(o = {}) {
    const c = { x: -0.60, y: 0, z: 0, lean: 0, yaw: 0.20, sx: 1, sy: 1, legs: [0, 0, 0, 0], kick: 0, eyes: {}, lid: 0, blush: 1, armL: {}, armR: {}, hat: {}, ...o };
    const e = { x: 0, y: 0, open: 1, mode: 0, ...c.eyes }, sc = [c.sx, c.sy, c.sz || Math.min(1.08, 1 / Math.sqrt(c.sx * c.sy))], roll = -c.lean, pv = [c.x, c.y, c.z];
    const toL = (w) => { let x = w[0] - pv[0], y = w[1] - pv[1]; const z = w[2] - pv[2], cr = Math.cos(-roll), sr = Math.sin(-roll); [x, y] = [cr * x - sr * y, sr * x + cr * y]; const k = Math.cos(c.yaw), s = Math.sin(c.yaw); return [(k * x - s * z) / sc[0], y / sc[1] - 1.40, (s * x + k * z) / sc[2]]; };
    const toW = (l) => { const X = l[0] * sc[0], Y = (l[1] + 1.40) * sc[1], Zz = l[2] * sc[2], k = Math.cos(c.yaw), s = Math.sin(c.yaw), x = k * X + s * Zz, z = -s * X + k * Zz, cr = Math.cos(roll), sr = Math.sin(roll); return [cr * x - sr * Y + pv[0], sr * x + cr * Y + pv[1], z + pv[2]]; };
    const Z = [0, 0, 1], A = [];
    for (const [a, sd] of [[c.armL, -1], [c.armR, 1]]) {
      if (!a.hand) { const s0 = a.shoulder || [sd * 1.10, -0.05, 0.12], g = a.angle ?? -14 * D2R, L = a.len ?? 0.5; A.push(...s0, 0.205, s0[0] + sd * L * Math.cos(g), s0[1] + L * Math.sin(g), s0[2] + 0.08, 0.205, 0, 0, 0, 0, 0, 0, 0, 0); continue; }
      const s0 = a.shoulder || [sd * 0.98, -0.02, 0.30], r = a.r || 0.238, H = toL(a.hand); A.push(...s0, 0.205, ...H, 0.175);
      if (a.grip) { const { ax, side } = a.grip; A.push(...toL(add(a.hand, [Z, 0.185], [side, -0.115], [ax, 0.015])), 0.074, ...toL(add(a.hand, [Z, 0.215], [side, 0.085], [ax, 0.085])), r); } else A.push(0, 0, 0, 0, 0, 0, 0, r);
    }
    return { u: { uCB: [...pv, roll], uCS: [...sc, c.yaw], uCL: c.legs, uCA: arr(A), uCE: [e.x, e.y, e.open, e.mode], uCF: [c.lid, c.lidTilt ?? c.lid, c.blush, c.kick], ...hat(c.hat) }, toBody: toL, toWorld: toW };
  }

  // ---- the light layer (2D, board pixels, drawn over the render) --------------------------------
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const fx = {
    /** a flash: long four-way glint with a white heart. R = reach in px, k = strength 0..1 */
    glint(g, x, y, R, rot = 0.1, k = 1, long = [1, 0.62]) { if (R < 2 || k <= 0) return; g.save(); g.translate(x, y); g.rotate(rot);
      for (let i = 0; i < 8; i++) { const r = R * (i % 2 ? 0.34 : long[(i >> 1) % 2]), w = R * (i % 2 ? 0.045 : 0.070), gr = g.createLinearGradient(0, 0, r, 0); gr.addColorStop(0, `rgba(255,252,238,${k})`); gr.addColorStop(0.35, `rgba(255,232,150,${0.95 * k})`); gr.addColorStop(0.75, `rgba(255,184,46,${0.75 * k})`); gr.addColorStop(1, 'rgba(255,150,20,0)'); g.save(); g.rotate(i * Math.PI / 4); g.fillStyle = gr; g.beginPath(); g.moveTo(0, -w); g.quadraticCurveTo(r * 0.22, -w * 0.32, r, 0); g.quadraticCurveTo(r * 0.22, w * 0.32, 0, w); g.closePath(); g.fill(); g.restore(); }
      const c = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.22); c.addColorStop(0, `rgba(255,255,250,${k})`); c.addColorStop(0.5, `rgba(255,244,200,${0.8 * k})`); c.addColorStop(1, 'rgba(255,214,110,0)'); g.fillStyle = c; g.beginPath(); g.arc(0, 0, R * 0.22, 0, 7); g.fill(); g.restore(); },
    /** a small four-point star, gold with a light heart: holds on white and on black. R 8..16 px */
    twinkle(g, x, y, R, rot = 0) { if (R < 1.2) return; g.save(); g.translate(x, y); g.rotate(rot);
      for (const [k, c] of [[1, '#ffb01f'], [0.62, '#ffe08a'], [0.30, '#fffbea']]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2, r = R * k * (i % 2 ? 1 : 0.74), q = R * k * 0.17, t2 = t + Math.PI / 4, r2 = R * k * ((i + 1) % 2 ? 1 : 0.74), t3 = t + Math.PI / 2; if (!i) g.moveTo(r, 0); g.quadraticCurveTo(Math.cos(t2) * q, Math.sin(t2) * q, Math.cos(t3) * r2, Math.sin(t3) * r2); } g.closePath(); g.fill(); } g.restore(); },
    /** a spark streak from tail t to head h ([x, y] px), w = half width in px (1.5..3), hot 0..1 white core, al = opacity */
    needle(g, h, t, w, hot = 1, al = 1) { const dx = h[0] - t[0], dy = h[1] - t[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      for (const [k, len, c0, c1, a1] of [[2.5, 1, [255, 122, 10], [255, 140, 18], 0.50], [1.25, 1, [255, 150, 20], [255, 190, 50], 1], [0.62, 0.72, [255, 214, 110], [255, 250, 226], hot]]) {
        const ww = w * k, a = [h[0] - dx * len, h[1] - dy * len], m = [h[0] - dx * 0.24 * len, h[1] - dy * 0.24 * len], e = [h[0] + dx / L * ww * 0.7, h[1] + dy / L * ww * 0.7], gr = g.createLinearGradient(a[0], a[1], h[0], h[1]);
        gr.addColorStop(0, rgba(c0, 0)); gr.addColorStop(0.75, rgba(c1, a1 * al)); gr.addColorStop(1, rgba(c1, a1 * al)); g.fillStyle = gr; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0] + nx * ww, m[1] + ny * ww, e[0], e[1]); g.quadraticCurveTo(m[0] - nx * ww, m[1] - ny * ww, a[0], a[1]); g.closePath(); g.fill(); } },
    /** ringing marks: n tapered arcs around (x, y). ang = the way they open (radians, 0 = right, y down), spread = half angle, r0 = first radius, gap, al */
    rings(g, x, y, { ang = 0, spread = 0.5, r0 = 60, gap = 16, n = 2, w = 5, al = 1 } = {}) { if (al <= 0.01) return; for (let i = 0; i < n; i++) { const r = r0 + i * gap, s = spread * (1 - i * 0.12), N = 18;
      for (const [k, c] of [[1.36, 'rgba(196,92,0,.62)'], [1, '#ff9d14'], [0.44, '#ffdf7e']]) { g.save(); g.globalAlpha = al * (1 - i * 0.18); g.fillStyle = c; g.beginPath(); for (let j = 0; j <= N; j++) { const u = j / N * 2 - 1, t = ang + u * s, h = w * k * 0.5 * Math.sqrt(1 - u * u * 0.98); g.lineTo(x + Math.cos(t) * (r + h), y + Math.sin(t) * (r + h)); } for (let j = N; j >= 0; j--) { const u = j / N * 2 - 1, t = ang + u * s, h = w * k * 0.5 * Math.sqrt(1 - u * u * 0.98); g.lineTo(x + Math.cos(t) * (r - h), y + Math.sin(t) * (r - h)); } g.closePath(); g.fill(); g.restore(); } } },
  };

  // ---- running a scene -------------------------------------------------------------------------
  /** a reset of the graphics card leaves empty pictures behind without any error: ask after every frame */
  const alive = (T) => { if (T.gl.isContextLost()) throw new Error('the graphics card was reset while drawing, please render again'); };
  /** true motion blur: the poses f .. f + shutter; px = how far the fastest thing moves in that time (sets the number of sub-frames) */
  const blur = (f, shutter, px, pose) => { if (shutter <= 0 || px < 1.5) return [pose(f, f)]; const n = Math.max(3, Math.min(40, Math.ceil(px / 2))); return Array.from({ length: n }, (_, k) => pose(f + shutter * (k + 0.5) / n, f)); };
  /** ?check: SAMPLE.check(i) counts the pixels whose ray ended in the wrong place, SAMPLE.rgba(i) paints them (red inside, orange jumped, blue missed, green shades itself) */
  function runCheck(sc) {
    const T = window.makeTracer(sc.glsl, true), W = 512, n = W * W, COL = [0, [255, 40, 60], [255, 170, 0], [60, 120, 255], [40, 255, 120]]; let at = -1, lin, kind;
    if (sc.screen) { const c = document.createElement('canvas'); c.width = c.height = 512; sc.screen(c.getContext('2d'), 0); T.picture(c); }
    const probe = (i) => { if (at === i) return; at = i; kind = new Uint8Array(n); lin = T.render(W, 1, [sc.uniforms(i, i)], { raw: true, per: 1 }); alive(T); for (let k = 0; k < n; k++) { const [inside, jumped, z] = [lin[k * 4], lin[k * 4 + 1], lin[k * 4 + 2]]; kind[k] = z >= 0.9 ? 3 : inside > 0.004 ? 1 : jumped > 0.02 ? 2 : z > 0.2 ? 4 : 0; } };
    window.SAMPLE = { frames: sc.frames, fps: sc.fps,
      check(i) { probe(i); const c = [0, 0, 0, 0, 0], m = [0, 0]; for (let k = 0; k < n; k++) { c[kind[k]]++; if (kind[k] === 1) { m[0] += k % W; m[1] += Math.floor(k / W); } } return { inside: c[1], jumped: c[2], missed: c[3], own: c[4], at: c[1] ? m.map((v) => Math.round(v / c[1])) : null }; },
      async rgba(i, size) { probe(i); const px = new Uint8ClampedArray(size * size * 4), f = W / size; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let v = 0, a = 0, g = 0, m = 0; for (let v0 = Math.floor(y * f); v0 < (y + 1) * f; v0++) for (let u0 = Math.floor(x * f); u0 < (x + 1) * f; u0++) { const k = v0 * W + u0; v = kind[k] || v; a += lin[k * 4 + 3]; g += lin.glow[k * 3]; m++; } px.set(v ? [...COL[v], 255] : [g / m * 200, g / m * 200, g / m * 210, a / m * 255], (y * size + x) * 4); } return px; } };
    window.READY = true;
  }
  function run(sc, Q) {
    if (Q.has('check')) return runCheck(sc);
    const T = window.makeTracer(sc.glsl), SPP = Number(Q.get('spp') || 96), SUB = Number(Q.get('sub') || 2), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }), pc = document.createElement('canvas'), pg = pc.getContext('2d'); pc.width = pc.height = 512;
    window.SAMPLE = { frames: sc.frames, fps: sc.fps, async rgba(i, size) {
      const t0 = performance.now(), one = sc.uniforms(i, i), subs = SUB > 1 && sc.subframes ? sc.subframes(i) : [one];
      if (sc.screen) { pg.setTransform(1, 0, 0, 1, 0, 0); pg.globalAlpha = 1; pg.globalCompositeOperation = 'source-over'; pg.clearRect(0, 0, 512, 512); sc.screen(pg, i); T.picture(pc); }
      const lin = T.bloom(T.render(size, size < 300 ? SPP * 1.5 : SPP, subs, { raw: Q.has('raw') }), size, sc.bloom || {}); let px = T.develop(lin, { exposure: Number(Q.get('ex') || sc.exposure || 1), saturation: 1.04 });
      if (sc.fx && !Q.has('nofx')) { cv.width = cv.height = size; g.putImageData(new ImageData(new Uint8ClampedArray(px), size, size), 0, 0); g.setTransform(size / 512, 0, 0, size / 512, 0, 0); sc.fx(g, i, (p) => project(p, one), one); g.setTransform(1, 0, 0, 1, 0, 0); px = g.getImageData(0, 0, size, size).data; }
      if (sc.floor !== 0) T.onShadow(px, T.floorShadow(size, subs), [20, 12, 30], sc.floor || 0.42);
      if (Q.has('log')) console.log('frame ' + i + ' @' + size + ': ' + Math.round(performance.now() - t0) + ' ms');
      alive(T); return px; } };
    window.READY = true;
  }

  window.KIT = { D2R, TAU, clamp, lerp, ss, inOut, outCubic, inQuad, outBack, wrap, win, keys, follow, rng, add, arr, CAMERA, camera, project, STUDIO, glsl: G, hat, clawd, fx, blur, run, scene: (s) => { window.THE_SCENE = s; } };
})();
