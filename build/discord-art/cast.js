/* CAST: the wind-up terminal, the four-point star, the Nightglass snow globe and the fir. Needs kit.js. */
(function () {
  'use strict';
  const K = window.KIT, { D2R, TAU, clamp, arr } = K, G = K.glsl;
  const place = (B, S) => `p-=${B}.xyz; p.xy=rot2(-${B}.w)*p.xy; float c=cos(${S}.w),s=sin(${S}.w); p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z); p/=${S}.xyz;`;
  const rigOf = (pv, roll, yaw, sc, cy) => ({
    toBody: (w) => { let x = w[0] - pv[0], y = w[1] - pv[1]; const z = w[2] - pv[2], cr = Math.cos(-roll), sr = Math.sin(-roll); [x, y] = [cr * x - sr * y, sr * x + cr * y]; const k = Math.cos(yaw), s = Math.sin(yaw); return [(k * x - s * z) / sc[0], y / sc[1] - cy, (s * x + k * z) / sc[2]]; },
    toWorld: (l) => { const X = l[0] * sc[0], Y = (l[1] + cy) * sc[1], Z = l[2] * sc[2], k = Math.cos(yaw), s = Math.sin(yaw), x = k * X + s * Z, z = -s * X + k * Z, cr = Math.cos(roll), sr = Math.sin(roll); return [cr * x - sr * Y + pv[0], sr * x + cr * Y + pv[1], z + pv[2]]; } });

  // ==== the terminal ====================================================================
  const TH = [1.34, 1.05, 0.56], TCY = 1.50, TR = 0.42, GC = 0.05, BULBS = 12;
  G.terminal = `
uniform vec4 uTB, uTS, uTF, uTL[${BULBS}], uTK; // place + roll | scale + yaw | feet: lift L R, forward L R | bulbs xyz + light | key angle, glass light, -, -
const vec3 TH=vec3(${TH.map((v) => v.toFixed(3))}); const float TCY=${TCY.toFixed(3)};
vec3 toTerm(vec3 p){ ${place('uTB', 'uTS')} p.y-=TCY; return p; }
float rr2(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float termZ(vec2 p){ vec2 m=max(abs(p)-TH.xy+${TR},0.); return TH.z-${TR}+sqrt(max(${TR}*${TR}-dot(m,m),0.)); }
float dTermGlass(vec3 q){ vec2 c=q.xy-vec2(0,${GC}), u=c/vec2(1.10,.80); float g=rr2(c,vec2(1.11,.81),.36), bu=.10*(1.-min(dot(u,u),1.)); vec2 w=vec2(g,abs(q.z-.335)-.10-bu*step(.335,q.z)); return min(max(w.x,w.y),0.)*.9+length(max(w,0.))*.9; }
float dTermShell(vec3 q){ float k=1.+.030*q.y; vec3 a=vec3(q.x/k,q.y,q.z); float d=sdRoundBox(a,TH,${TR}), g=rr2(q.xy-vec2(0,${GC}),vec2(1.045,.745),.33); return smax(d,-max(g,.30-q.z),.10)*.95; }
float dTermFeet(vec3 q){ bool L=q.x<0.; vec3 l=vec3(abs(q.x)-.62,q.y+TCY-(L?uTF.x:uTF.y),q.z-(L?uTF.z:uTF.w)); return smin(sdCapsule(l,vec3(0,.62,-.03),vec3(0,.22,-.03),.165),sdRoundBox(l-vec3(0,.225,.08),vec3(.315,.225,.39),.215),.07); }
float dTermKey(vec3 q){ vec3 k=q-vec3(TH.x-.06,.12,-.02); float sh=sdCapsule(k,vec3(0),vec3(.40,0,0),.075), col=sdCyl(k.yxz-vec3(0,.075,0),.165,.055,.03); vec3 w=k-vec3(.62,0,0); w.yz=rot2(-uTK.x)*w.yz; vec2 e=vec2(w.x,abs(w.y)-.250); return min(min(sh,col),length(vec2(length(e*vec2(1.,.92))-.178,w.z*.9))-.072)*.92; }
float dTermWire(vec3 q){ float g=rr2(q.xy-vec2(0,${GC}),vec2(1.175,.875),.40); return length(vec2(g+.016*sin(atan(q.y*1.3,q.x)*21.),q.z-termZ(q.xy)-.010))-.026; }
float dTermBulbs(vec3 q,out int id){ float d=9.; id=0; for(int i=0;i<${BULBS};i++){ float e=length(q-uTL[i].xyz)-.098; if(e<d){ d=e; id=i; } } return d; }
float termK(){ return min(uTS.x,min(uTS.y,uTS.z)); }
float dTerm(vec3 p){ vec3 q=toTerm(p); float b=length(q-vec3(.05,.2,0.))-2.75; if(b>.3) return b*termK(); int id; float d=min(min(dTermShell(q),dTermGlass(q)),min(dTermFeet(q),dTermKey(q)));
  if(q.z>.0){ if(d<.25) d=min(d,min(dTermWire(q)*.8,dTermBulbs(q,id))); else d-=.15; } return min(d,dHat(q))*termK(); } // from afar: the lamps stand out .143, so promise no more than that
vec3 bulbC(int i){ int k=i%4; return k==0?vec3(1.,.045,.035):k==1?vec3(1.,.46,.015):k==2?vec3(.03,.70,.16):vec3(.13,.27,1.); }
// a little glass lamp: deep colour at the rim, a hot heart when it is lit (e 0..1.4)
Mat bulbM(vec3 c,float e,vec3 n){ float v=max(dot(n,-gRd),0.); Mat m=paint(c*(.42+.2*e)+.012,.17,1.); m.sss=.6; m.emit=c*e*(.62+.55*v)+vec3(1.,.80,.52)*e*e*.62*pow(v,4.); return m; }
Mat shoeM(float y){ Mat m=vinylM(mix(S(.950,.905,.835),S(.735,.685,1.),smoothstep(.092,.106,y))); m.rough=.2; m.sss=.55; return m; }
Mat termM(vec3 p,inout vec3 n){ vec3 q=toTerm(p); int id; float a=dTermShell(q), g=dTermGlass(q), f=dTermFeet(q), k=dTermKey(q), w=dTermWire(q), l=dTermBulbs(q,id), h=dHat(q), b=min(min(min(a,g),min(f,k)),min(min(w,l),h));
  if(h<=b) return hatM(q,n); if(l<=b) return bulbM(bulbC(id),uTL[id].w,n); if(w<=b) return paint(S(.10,.34,.22),.5,.4);
  if(k<=b) return goldM(); if(f<=b) return shoeM(q.y+TCY-(q.x<0.?uTF.x:uTF.y));
  if(g<=b){ Mat m=paint(S(.03,.07,.07),.06,.45); vec2 u=(q.xy-vec2(0,${GC}))/2.06+.5; m.emit=texture(uTex,u).rgb*uTK.y; return m; }
  Mat m=vinylM(S(.950,.905,.835)); m.rough=.20; m.sss=.6; if(q.z>.2){ float o=smoothstep(.022,.002,rr2(q.xy-vec2(0,${GC}),vec2(1.045,.745),.33)); m.alb=mix(m.alb,S(.12,.11,.16),o); m.sss*=1.-o; } return m; }
`;
  // the string of bulbs lies on the rounded front, clockwise from the top left corner
  const bulbAt = (() => { const a = 1.175, b = 0.875, r = 0.40, sx = 2 * (a - r), sy = 2 * (b - r), c = Math.PI / 2 * r, L = 2 * (sx + sy) + 4 * c, z = (x, y) => { const mx = Math.max(Math.abs(x) - TH[0] + TR, 0), my = Math.max(Math.abs(y) - TH[1] + TR, 0); return TH[2] - TR + Math.sqrt(Math.max(TR * TR - mx * mx - my * my, 0)) + 0.045; };
    return (u) => { let s = ((u % 1) + 1) % 1 * L, x, y; const arc = (cx, cy, t0) => { const t = t0 - s / r; x = cx + Math.cos(t) * r; y = cy + Math.sin(t) * r; };
      if (s < sx) { x = -a + r + s; y = b; } else if ((s -= sx) < c) arc(a - r, b - r, Math.PI / 2); else if ((s -= c) < sy) { x = a; y = b - r - s; } else if ((s -= sy) < c) arc(a - r, -b + r, 0); else if ((s -= c) < sx) { x = a - r - s; y = -b; } else if ((s -= sx) < c) arc(-a + r, -b + r, -Math.PI / 2); else if ((s -= c) < sy) { x = -a; y = -b + r + s; } else { s -= sy; arc(-a + r, b - r, Math.PI); }
      y += GC; return [x, y, z(x, y)]; }; })();
  /** The terminal. x y z feet; lean, yaw, sx, sy like clawd(); feet { liftL, liftR, fwdL, fwdR }; key = angle of the wind-up key (radians, half a turn looks the same);
   *  glass = brightness of its picture (1 normal, .35 asleep); bulbs = one number, 12 numbers (0..1.4) or a function (i, u) -> number; hat = options of hat().
   *  Its picture is the scene's screen(ctx, f): 512 x 512, the glass shows x 0..512, y 74..438; draw with KIT.termGlass, then KIT.termFace. */
  K.terminal = function (o = {}) {
    const c = { x: -0.10, y: 0, z: 0, lean: 0, yaw: -0.24, sx: 1, sy: 1, feet: {}, key: 0, glass: 1, bulbs: 0.8, hat: {}, ...o }, sc = [c.sx, c.sy, c.sz || Math.min(1.08, 1 / Math.sqrt(c.sx * c.sy))], pv = [c.x, c.y, c.z], L = [];
    for (let i = 0; i < BULBS; i++) { const u = (i + 0.5) / BULBS, v = typeof c.bulbs === 'function' ? c.bulbs(i, u) : Array.isArray(c.bulbs) ? c.bulbs[i] : c.bulbs; L.push(...bulbAt(u), v); }
    return { u: { uTB: [...pv, -c.lean], uTS: [...sc, c.yaw], uTF: [c.feet.liftL || 0, c.feet.liftR || 0, c.feet.fwdL || 0, c.feet.fwdR || 0], uTL: arr(L), uTK: [c.key, c.glass, 0, 0], ...K.hat({ x: -0.66, y: 1.07, z: -0.02, s: 0.78, tilt: 17 * D2R, ...c.hat }) }, ...rigOf(pv, -c.lean, c.yaw, sc, TCY) };
  };
  K.BULBS = BULBS; K.bulbAt = bulbAt; K.MINT = '#4FE0A6';
  /** the terminal's face on its glass. eyes { x, y (look, px), open 0..1.1, mode 0 open | 1 > < | 2 asleep | 3 happy }, lid 0..1 (determined brows cut the eyes),
   *  mouth: 'smile' | 'flat' | 'o' | 'grin' | '' ; size 1, cy = height of the eyes (px), col, glow */
  K.termFace = function (g, o = {}) {
    const e = { x: 0, y: 0, open: 1, mode: 0, ...o.eyes }, col = o.col || K.MINT, S = o.size || 1, cx = 256 + e.x, cy = (o.cy ?? 232) + e.y, dx = (o.dx || 108) * S, lid = o.lid || 0; g.save(); g.fillStyle = g.strokeStyle = col; g.lineCap = g.lineJoin = 'round'; g.shadowColor = col; g.shadowBlur = o.glow ?? 26;
    for (const s of [-1, 1]) { const x = cx + s * dx, w = 31 * S, h = 62 * S * clamp(e.open, 0.12, 1.1); g.lineWidth = 19 * S; g.beginPath();
      if (e.mode === 1) { g.moveTo(x + s * 24 * S, cy - 31 * S); g.lineTo(x - s * 24 * S, cy); g.lineTo(x + s * 24 * S, cy + 31 * S); g.stroke(); } else if (e.mode === 2) { g.arc(x, cy - 16 * S, 40 * S, 0.56, Math.PI - 0.56); g.stroke(); } else if (e.mode === 3) { g.arc(x, cy + 26 * S, 40 * S, Math.PI + 0.56, -0.56); g.stroke(); }
      else { g.save(); if (lid > 0.02) { const y0 = cy - h + 2 * h * 0.36 * lid, k = 26 * S * lid; g.beginPath(); g.moveTo(x - w * 2, y0 - s * -k); g.lineTo(x + w * 2, y0 - s * k); g.lineTo(x + w * 2, cy + h * 2); g.lineTo(x - w * 2, cy + h * 2); g.closePath(); g.clip(); g.beginPath(); } g.roundRect(x - w, cy - h, w * 2, h * 2, Math.min(w, h)); g.fill(); g.restore(); } }
    const mx = 256 + e.x * 0.8, my = cy + (o.my ?? 78) * S, m = o.mouth ?? 'smile'; g.lineWidth = 15 * S; g.beginPath();
    if (m === 'smile') { g.arc(mx, my - 14 * S, 30 * S, 0.45, Math.PI - 0.45); g.stroke(); } else if (m === 'flat') { g.moveTo(mx - 20 * S, my); g.lineTo(mx + 20 * S, my); g.stroke(); } else if (m === 'o') { g.ellipse(mx, my + 4 * S, 15 * S, 19 * S, 0, 0, 7); g.fill(); } else if (m === 'grin') { g.moveTo(mx - 34 * S, my - 10 * S); g.quadraticCurveTo(mx, my - 2 * S, mx + 34 * S, my - 10 * S); g.quadraticCurveTo(mx + 26 * S, my + 34 * S, mx, my + 34 * S); g.quadraticCurveTo(mx - 26 * S, my + 34 * S, mx - 34 * S, my - 10 * S); g.closePath(); g.fill(); }
    g.restore(); };
  /** the glass itself: deep green with a soft glow, faint scan lines and a diagonal sheen. Call it first in screen(); call KIT.termSheen(g) last. */
  K.termGlass = function (g, k = 1) { const r = g.createRadialGradient(256, 240, 20, 256, 256, 310); r.addColorStop(0, `rgb(${12 * k},${74 * k},${60 * k})`); r.addColorStop(0.6, `rgb(${6 * k},${42 * k},${37 * k})`); r.addColorStop(1, `rgb(${2 * k},${15 * k},${16 * k})`); g.fillStyle = r; g.fillRect(0, 0, 512, 512); g.fillStyle = 'rgba(0,0,0,.14)'; for (let y = 0; y < 512; y += 10) g.fillRect(0, y, 512, 3); };
  K.termSheen = function (g, a = 1) { g.save(); g.globalCompositeOperation = 'lighter'; for (const [x, w, k] of [[26, 74, 0.115], [122, 24, 0.075]]) { const q = g.createLinearGradient(0, 74, 0, 300); q.addColorStop(0, `rgba(190,255,235,${k * a})`); q.addColorStop(1, 'rgba(190,255,235,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(x + 110, 60); g.lineTo(x + 110 + w, 60); g.lineTo(x + w - 40, 320); g.lineTo(x - 40, 320); g.closePath(); g.fill(); } g.restore(); };

  // ==== the four-point star ==============================================================
  G.star = `
uniform vec4 uAB, uAS, uAE, uAF; // place + roll | scale + yaw | eyes x y open mode | lid, lid tilt, blush, inner glow
vec3 toStar(vec3 p){ ${place('uAB', 'uAS')} return p; }
float star4(vec2 p){ float R=p.y>0.?1.17:1.68; p=sqrt(p*p+.0016); vec2 A=vec2(0,R), B=vec2(.53), C=vec2(1.60,0), e1=B-A, p1=p-A, e2=C-B, p2=p-B; float d=min(length(p1-e1*clamp(dot(p1,e1)/dot(e1,e1),0.,1.)),length(p2-e2*clamp(dot(p2,e2)/dot(e2,e2),0.,1.)));
  bool in_=p.x<p.y?e1.x*p1.y-e1.y*p1.x<0.:e2.x*p2.y-e2.y*p2.x<0.; return in_?-d:d; }
float dStarSkin(vec3 q){ float d=star4(q.xy); return (d*.66+sqrt(q.z*q.z+.004)*.75-.125)*.96; }
float dStarRim(vec3 q){ return length(vec2(star4(q.xy)-.085,q.z))-.060; }
float starK(){ return min(uAS.x,min(uAS.y,uAS.z)); }
float dStar4(vec3 p){ vec3 q=toStar(p); float b=length(q-vec3(-.1,.25,0.))-2.35; if(b>.3) return b*starK(); return min(min(dStarSkin(q),dStarRim(q)),dHat(q))*starK(); }
Mat star4M(vec3 p,inout vec3 n){ vec3 q=toStar(p); float a=dStarSkin(q), r=dStarRim(q), h=dHat(q); if(h<min(a,r)) return hatM(q,n); if(r<a) return goldM();
  const float K=1.10; float sd=q.x<0.?-1.:1.; vec2 e=(q.xy-vec2(sd*.355+uAE.x,.03+uAE.y))*K; float ed=q.z>.1?eyeShape(e,sd,uAE,uAF)/K:1., ink=smoothstep(.0065,-.0065,ed); vec3 dark=ink>0.?eyeInk(e,uAE):vec3(0); if(ink>=1.) return eyeM(e,dark,uAE,uAF);
  float t=smoothstep(-1.25,1.25,q.x*.80-q.y*.62); vec3 c=mix(S(.56,.76,1.),S(.52,.38,1.),t); vec2 b=(vec2(abs(q.x-uAE.x*.5)-.66,q.y+.235-uAE.y*.3))/vec2(.15,.090); c=mix(c,S(1.,.46,.72),smoothstep(1.15,.2,length(b))*.60*uAF.z);
  Mat m=vinylM(mix(c,dark,ink)); m.rough=.20; m.sss=.5*(1.-ink); m.coat=1.-ink; m.emit=c*uAF.w*(1.-ink); return m; }
`;
  /** The star. x y z = its MIDDLE; s = size (1.32 fills the frame); lean, yaw, sx, sy; eyes / lid / lidTilt / blush like clawd(); glow = light from inside 0..1; hat = options of hat() */
  K.star = function (o = {}) {
    const c = { x: 0.02, y: 1.80, z: 0, s: 1.32, lean: 0, yaw: 0.12, sx: 1, sy: 1, eyes: {}, lid: 0, blush: 1, glow: 0.07, hat: {}, ...o }, e = { x: 0, y: 0, open: 1, mode: 0, ...c.eyes }, sc = [c.sx * c.s, c.sy * c.s, (c.sz || 1) * c.s], pv = [c.x, c.y, c.z];
    return { u: { uAB: [...pv, -c.lean], uAS: [...sc, c.yaw], uAE: [e.x, e.y, e.open, e.mode], uAF: [c.lid, c.lidTilt ?? c.lid, c.blush, c.glow], ...K.hat({ x: -0.02, y: 0.66, z: 0, s: 0.62, tilt: 8 * D2R, ...c.hat }) }, ...rigOf(pv, -c.lean, c.yaw, sc, 0) };
  };

  // ==== the fir ===========================================================================
  // stands on y = 0, about 1.0 high and .84 wide (scale it yourself); three tiers with snow on their shoulders
  G.fir = `
float firTier(vec3 p,float r,float h,out float up){ float a=atan(p.z,p.x), sc=.5+.5*cos(a*8.); float rr=length(p.xz)*(1.-.0*sc)+.030*sc*smoothstep(h*.7,0.,p.y); vec2 e=normalize(vec2(h,r)); float side=dot(vec2(rr,p.y)-vec2(r,0.),e), bot=-p.y-.035*sc; up=p.y/h; return smax(side,bot,.07)*.86; }
float dFir(vec3 p,out float snow){ if(p.y<.0&&length(p.xz)<.2){} float u, d=9., s=9.; float a=atan(p.z,p.x);
  for(int i=0;i<3;i++){ float f=float(i), r=.40-.105*f, h=.46-.055*f, y=.16+.235*f; vec3 q=p-vec3(0,y,0); float t=firTier(q,r,h,u); d=min(d,t); float line=.42+.13*sin(a*4.+f*1.7)+.07*sin(a*7.+f*3.1); s=min(s,smax(t-.020,-(u-line)*h*.8,.03)); }
  float tr=sdCyl(p-vec3(0,.09,0),.075,.10,.02); snow=s; return min(d,tr); }
Mat firM(vec3 p,float d,float snow){ if(snow<=d) return snowM(); if(p.y<.15&&length(p.xz)<.09) return paint(S(.42,.25,.17),.7,.2); float w=vnoise(p*vec3(60.,16.,60.)); Mat m=paint(mix(S(.05,.30,.20),S(.12,.50,.31),w),.55,.35); m.sheen=.25; return m; }
`;

  // ==== the Nightglass snow globe =========================================================
  const OR = 1.47, OA = -40 * D2R, FL = 14;
  G.globe = G.fir + `
uniform vec4 uOB, uOS, uOM, uOF[${FL}]; // place + roll | scale + yaw | lamp, window light, sky light, - | flakes xyz r
const float OR=${OR}, OCY=2.06; const vec3 OP=vec3(${(Math.cos(OA) * OR).toFixed(4)},${(Math.sin(OA) * OR).toFixed(4)},.10);
vec3 toGlobe(vec3 p){ ${place('uOB', 'uOS')} p.y-=OCY; return p; }
float rrg(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float dGRing(vec3 q){ float d=rrg(vec2(length(q.xy)-OR,q.z),vec2(.185,.30),.15); return smax(d,-(length(q.xy-OP.xy)-.430),.10); }
float dGCup(vec3 q){ float r=length(q.xy-OP.xy), core=smax(rrg(vec2(length(q.xy)-OR,q.z),vec2(.150,.262),.12),r-.50,.04); return min(core,rrg(vec2(r,q.z-.05),vec2(.376,.320),.080)); }
float dGLamp(vec3 q){ return length((q-OP-vec3(0,0,.21))*vec3(1.,1.,1.06))/1.06-.279; }
float dGBase(vec3 q,out float band){ vec3 l=q-vec3(0,-1.80,0); float w=.98-.16*smoothstep(-.24,.24,l.y); float d=sdCyl(l,w,.27,.09)*.95; band=sdCyl(l-vec3(0,-.02,0),1.0-.10*smoothstep(-.24,.24,l.y),.055,.03); return min(d,band); }
// the little world inside: a night sky bowl, snow hills, a house with a warm window, a fir, big soft flakes
float hillY(vec2 x){ return -.56+.10*sin(x.x*1.9+.6)+.07*cos(x.x*3.1-x.y*2.)-.10*smoothstep(-.3,.20,x.y); }
float dGSky(vec3 q){ return max(abs(length(q*vec3(1.,1.,1.25))-1.37)*.8-.032,q.z+.02); }
float dGHill(vec3 q){ vec3 r=vec3(1.37,1.37,q.z>0.?.26:1.1); float k0=length(q/r), k1=length(q/(r*r)), ball=k0*(k0-1.)/max(k1,1e-3); return smax((q.y-hillY(q.xz))*.80,ball*.9,.26)-.02; }
vec3 toHouse(vec3 q){ q-=vec3(-.30,-.50,-.30); float c=cos(.42),s=sin(.42); q.xz=vec2(c*q.x-s*q.z,s*q.x+c*q.z); return q; }
float dGHouse(vec3 q,out int id){ vec3 h=toHouse(q); float b=sdRoundBox(h-vec3(0,.19,0),vec3(.29,.21,.23),.02); vec3 r=h-vec3(0,.40,0); vec2 e=normalize(vec2(.30,.36)); float roof=max(dot(vec2(abs(r.x),r.y)-vec2(0.,.30),vec2(e.x,e.y)),abs(r.z)-.31); roof=max(max(roof,-(dot(vec2(abs(r.x),r.y)-vec2(0.,.17),vec2(e.x,e.y)))),abs(r.x)-.37); roof=(roof-.035)*.9;
  float gable=max(max(dot(vec2(abs(r.x),r.y)-vec2(0.,.24),e),abs(r.z)-.23),-r.y-.02); float ch=sdRoundBox(h-vec3(.17,.62,-.05),vec3(.050,.14,.050),.012), cs=sdRoundBox(h-vec3(.17,.77,-.05),vec3(.066,.028,.066),.025); id=0; float d=min(b,gable); if(roof<d){ d=roof; id=1; } if(ch<d){ d=ch; id=2; } if(cs<d){ d=cs; id=1; } return d; }
vec3 toFir(vec3 q){ return (q-vec3(.52,-.66,-.34))/.98; }
float dGFlakes(vec3 q){ float d=9.; for(int i=0;i<${FL};i++) d=min(d,length(q-uOF[i].xyz)-uOF[i].w); return d; }
float dGIn(vec3 q){ int id; float s; float d=min(dGSky(q),dGHill(q)); d=min(d,dGHouse(q,id)); vec3 f=toFir(q); d=min(d,min(dFir(f,s),s)*.98); d=min(d,length(q-vec3(.52,.40,-.34))-.055); return gSh?d:min(d,dGFlakes(q)); }
float globeK(){ return min(uOS.x,min(uOS.y,uOS.z)); }
float dGlobe(vec3 p){ vec3 q=toGlobe(p); float b=length(q-vec3(0.,.1,0.))-2.75; if(b>.3) return b*globeK(); float t, d=min(min(dGRing(q),min(dGCup(q),dGLamp(q))),min(dGBase(q,t),dHat(q))); float i=length(q)-1.45; if(i<.2) i=dGIn(q); return min(d,i)*globeK(); }
Mat globeM(vec3 p,inout vec3 n){ vec3 q=toGlobe(p); float t, a=dGRing(q), c=dGCup(q), m_=dGLamp(q), s=dGBase(q,t), h=dHat(q), i=length(q)<1.6?dGIn(q):9., b=min(min(a,min(c,m_)),min(min(s,h),i));
  if(h<=b) return hatM(q,n); if(m_<=b){ float v=max(dot(n,-gRd),0.); Mat m=paint(S(.31,.88,.65),.17,1.); m.sss=1.; m.emit=S(.25,.90,.63)*uOM.x*(.35+.75*v*v)+vec3(.7,1.,.85)*uOM.x*.30*pow(v,6.); return m; } if(c<=b){ Mat m=glossM(S(.13,.12,.17)); m.rough=.22; return m; } if(s<=b){ if(t<=s+.0005) return goldM(); Mat m=vinylM(S(.31,.25,.56)); m.rough=.24; return m; }
  if(i<=b){ int id; float sn, fd=dFir(toFir(q),sn), ho=dGHouse(q,id), hi=dGHill(q), fl=dGFlakes(q), sk=dGSky(q), top=length(q-vec3(.52,.40,-.34))-.055;
    if(top<=i+1e-4) return glowM(vec3(1.3,.95,.30)*uOM.y); if(fl<=i+1e-4){ Mat m=snowM(); m.emit=vec3(.42,.46,.60)*uOM.z; return m; } if(min(fd,sn)*.98<=i+1e-4) return firM(toFir(q),fd,sn); if(hi<=i+1e-4){ Mat m=snowM(); m.emit=vec3(.10,.11,.20)*uOM.z; return m; }
    if(ho<=i+1e-4){ if(id==1){ Mat m=snowM(); m.emit=vec3(.08,.09,.16)*uOM.z; return m; } if(id==2) return paint(S(.62,.28,.24),.7,.2); vec3 w=toHouse(q); vec2 k=abs(w.xy-vec2(-.105,.20)); float win=max(k.x,k.y)-.085, dr=max(abs(w.x-.13)-.062,w.y-.26); if(w.z>.2&&win<0.&&min(k.x,k.y)>.012) return glowM(vec3(1.5,.86,.24)*uOM.y); if(w.z>.2&&dr<0.) return paint(S(.52,.20,.18),.6,.3); return paint(S(.70,.45,.34),.7,.2); }
    vec3 z=normalize(q*vec3(1.,1.,1.25)); float y=q.y; vec3 sky=mix(S(.40,.34,.82),S(.075,.07,.20),smoothstep(-.55,.75,y)); vec2 mo=q.xy-vec2(.48,.66); sky=mix(sky,vec3(1.,.95,.78)*1.05,smoothstep(.150,.140,length(mo))*smoothstep(.115,.128,length(mo-vec2(-.065,.045)))); vec2 g=q.xy*5.2, gi=floor(g); vec3 r=h33(vec3(gi,3.)); float st=length(fract(g)-.2-.6*r.xy); sky+=vec3(.9,.92,1.)*smoothstep(.10,.03,st)*step(.60,r.z)*step(-.05,y); Mat m=glowM(sky*uOM.z); return m; }
  Mat m=vinylM(S(.560,.490,1.)); m.rough=.18; m.sss=.5; return m; }
`;
  /** The globe stands on x y z (its base). lamp = mint point light 0..1.4, window = the house light, sky = night light; flakes = [[x, y, z, r], ...] (up to 14, inside radius 1.2, z -.7...0) */
  K.globe = function (o = {}) {
    const c = { x: 0, y: 0, z: 0, s: 1.04, lean: 0, yaw: -0.06, sx: 1, sy: 1, lamp: 0.8, window: 1, sky: 1, flakes: [], hat: {}, ...o }, sc = [c.sx * c.s, c.sy * c.s, c.s], pv = [c.x, c.y, c.z], F = new Float32Array(FL * 4).fill(0); for (let i = 0; i < FL; i++) F.set(c.flakes[i] || [0, 0, 5, 0], i * 4);
    return { u: { uOB: [...pv, -c.lean], uOS: [...sc, c.yaw], uOM: [c.lamp, c.window, c.sky, 0], uOF: { arr: F }, ...K.hat({ x: -0.92, y: 1.22, z: 0.02, s: 0.66, tilt: 38 * D2R, ...c.hat }) }, ...rigOf(pv, -c.lean, c.yaw, sc, 2.06) };
  };
  /** light on the glass: two crisp crescents that follow the globe. Call it in fx() with the rig that made the frame. */
  K.globeShine = function (g, P, rig, a = 1) { const cres = (r, w, a0, a1, al) => { const N = 26, pt = (t, q) => P(rig.toWorld([Math.cos(t) * q, Math.sin(t) * q, 0.20])); g.save(); g.globalAlpha = al * a; g.fillStyle = '#ffffff'; g.beginPath(); for (let i = 0; i <= N; i++) { const u = i / N, h = Math.sin(Math.PI * u) ** 0.6; g.lineTo(...pt((a0 + (a1 - a0) * u) * D2R, r + w * h * 0.5)); } for (let i = N; i >= 0; i--) { const u = i / N, h = Math.sin(Math.PI * u) ** 0.6; g.lineTo(...pt((a0 + (a1 - a0) * u) * D2R, r - w * h * 0.5)); } g.closePath(); g.fill(); g.restore(); };
    cres(1.12, 0.115, 158, 214, 0.42); cres(1.12, 0.10, 221, 231, 0.36); cres(1.15, 0.06, 18, 52, 0.26); };
})();
