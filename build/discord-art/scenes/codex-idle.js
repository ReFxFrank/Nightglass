/* codex-idle: the wind-up terminal sleeps under fresh snow, a robin sleeps on top of it.
 * One breath per loop: full at 44-4 (poster), out until 22, a rest, in from 29. The robin breathes twice as fast, fluffs up at 26-34 and settles. */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, inOut, wrap, win, keys, follow, glsl } = K, N = 48, FPS = 1000 / 60;

  const GLSL = glsl.common + glsl.face + glsl.hat + glsl.terminal + `
uniform vec4 uRP, uRS, uDr, uPl; // robin in the toy's space: feet x y z, scale | yaw, squash, wings out, roll | the falling clump: xyz, r (world) | where it lands: x z, how much is there, length of the drip it comes from
float bmp(float x,float c,float w){ x=(x-c)/w; return exp(-x*x); }
// the cap follows the shell, thick on top, thin over the front edge, with plump drips
float capLine(float x){ return .905+.05*sin(x*2.3+1.)-.17*bmp(x,-.10,.17)-.12*bmp(x,.42,.13)-uPl.w*bmp(x,.93,.17)-.16*bmp(x,-1.02,.17); }
float dCap(vec3 q){ float t=mix(.085,.215,smoothstep(.80,1.12,q.y)); t+=(.030*sin(q.x*3.1+.7)+.022*sin(q.x*5.3+q.z*3.))*smoothstep(.95,1.1,q.y); return smax(dTermShell(q)-t,capLine(q.x)-q.y,.115)*.72; }
float dKeySnow(vec3 q){ vec3 k=q-vec3(TH.x+.56,.615,-.02); float d=(length(k/vec3(.235,.120,.165))-1.)*.120; return smin(d,(length((k-vec3(.075,-.030,.02))/vec3(.15,.125,.145))-1.)*.125,.05); }
float ell(vec3 p,vec3 r){ float a=length(p/r), b=length(p/(r*r)); return a*(a-1.)/max(b,1e-3); }
// one low slab with round ends and a straight front, plump mounds on it, cut flat by the floor
float dHeap(vec3 p){ vec3 k=p-vec3(clamp(p.x,-1.12,1.14),.0,clamp(p.z,.20,.42)); vec2 w=vec2(length(k.xz)-.30,abs(p.y)-.02); float d=min(max(w.x,w.y),0.)+length(max(w,0.))-.125;
  d=smin(d,ell(p-vec3(-1.05,.0,.28),vec3(.42,.29,.42)),.16); d=smin(d,ell(p-vec3(-.12,.0,.38),vec3(.68,.235,.45)),.16); d=smin(d,ell(p-vec3(.93,.0,.34),vec3(.56,.33,.46)),.16); if(uPl.z>.01) d=smin(d,ell(p-vec3(uPl.x,.17-.24*(1.-smoothstep(.0,.45,uPl.z)),uPl.y),vec3(.12+.12*uPl.z,.02+.16*uPl.z,.10+.09*uPl.z)),.13); return smax(d,-p.y,.05)*.9; }
// the robin: a round ball of feathers. +z is its front, feet at the origin, about .80 high
vec3 toRobin(vec3 q){ q-=uRP.xyz; q.xy=rot2(-uRS.w)*q.xy; float c=cos(uRS.x),s=sin(uRS.x); q.xz=vec2(c*q.x-s*q.z,s*q.x+c*q.z); q/=uRP.w; q.y/=uRS.y; q.xz*=sqrt(uRS.y); return q; }
float dRBody(vec3 r){ float d=ell(r-vec3(0,.335,-.01),vec3(.365,.345,.375)); return smin(d,length(r-vec3(0,.585,.055))-.262,.13); }
float dRWing(vec3 r){ vec3 w=vec3(abs(r.x),r.yz)-vec3(.315+.05*uRS.z,.375,-.075); w.xy=rot2(.16+.55*uRS.z)*w.xy; w.yz=rot2(-.42)*w.yz; return ell(w,vec3(.085,.165,.265)); }
float dRTail(vec3 r){ vec3 t=r-vec3(0,.36,-.30); t.yz=rot2(-.75)*t.yz; float w=.075+.045*smoothstep(.0,-.36,t.z); return sdRoundBox(t-vec3(0,0,-.17),vec3(w,.045,.23),.044)*.9; }
float dRBeak(vec3 r){ return sdCone2(r,vec3(0,.555,.290),vec3(0,.532,.415),.066,.016); }
float dRobin(vec3 q){ vec3 r=toRobin(q); float b=length(r-vec3(0,.42,-.05))-.72; if(b>.2) return b*uRP.w*.9; return min(min(smin(dRBody(r),dRWing(r),.025),dRTail(r)),dRBeak(r))*uRP.w*.85; }
Mat robinM(vec3 q){ vec3 r=toRobin(q); if(dRBeak(r)<min(dRBody(r),dRWing(r))) return paint(S(.98,.70,.22),.3,.8);
  vec3 brown=S(.500,.345,.245), dark=S(.360,.235,.165), red=S(.960,.335,.095), white=S(.965,.935,.895);
  float bib=length((r-vec3(0,.500,.30))/vec3(.265,.270,.34))-1., bel=length((r-vec3(0,.130,.20))/vec3(.32,.215,.34))-1.;
  vec3 c=mix(brown,white,smoothstep(.10,-.06,bel)); c=mix(c,red,smoothstep(.05,-.05,bib)); if(min(dRWing(r)-.012,dRTail(r))<dRBody(r)) c=mix(dark,brown,smoothstep(.20,.52,r.y)*.55);
  float ink=0.; if(r.z>.1){ vec2 e=vec2(abs(r.x)-.136,r.y-.640); ink=smoothstep(.008,-.004,arcD(vec2(e.x,-e.y),.059,1.08,.0205)); }
  Mat m=paint(mix(c,S(.13,.06,.05),ink),.62,.25*(1.-ink)); m.sheen=.55; m.sss=.7*(1.-ink); return m; }
float dDrop(vec3 p){ if(uDr.w<.005) return 9.; vec3 k=p-uDr.xyz; float r=uDr.w, d=length(k*vec3(.92,1.12,1.))-r*.95; d=smin(d,length(k-vec3(-.52,.10,.2)*r)-r*.62,r*.6); d=smin(d,length(k-vec3(.45,-.30,.2)*r)-r*.60,r*.6); return smin(d,length(k-vec3(.12,.55,0.)*r)-r*.50,r*.7)*.85; }
float dSnowAll(vec3 p,vec3 q){ float d=min(dCap(q),dKeySnow(q)); if(!gSh) d=min(d,dDrop(p)); return min(d,dHeap(p)); }
float map(vec3 p){ vec3 q=toTerm(p); float d=min(dTerm(p),min(dSnowAll(p,q),dRobin(q))); return d; }
Mat material(vec3 p, inout vec3 n){ vec3 q=toTerm(p); float t=dTerm(p), s=dSnowAll(p,q), r=dRobin(q); if(r<min(t,s)) return robinM(q); if(s<t) return snowM(); return termM(p,n); }`;

  // ---- acting ----------------------------------------------------------------------------
  const breath = keys(N, [[4, 1], [22, 0, 'ss'], [29, 0], [44, 1, 'ss']]);                        // 1 = lungs full; it rests at both ends
  const tail = follow(N, FPS, (f) => 0.27 * (0.5 - breath(f)), 0.9, 0.35);
  const PUFF = keys(N, [[0, 0], [23.5, 0], [25.6, -0.35], [28, 1, 'out'], [32.5, 0.86], [36, -0.16], [39, 0.05], [42, 0]]);
  const SHAKE = (f) => win(f, N, 27.5, 28.5, 32, 34.5) * Math.sin(Math.PI * (f - 28.5) + 0.9);
  const ROBIN = [0.70, 1.235, 0.02];

  function rig(f) {
    const b = breath(f), lean = lerp(-2.0, 0.6, b) * D2R, flat = 0.62 * Math.sin(lean), sy = lerp(0.965, 1.018, b);
    return K.terminal({ x: -0.12, lean, yaw: -0.22, sy, sx: 1 / Math.sqrt(sy), feet: { liftL: -flat, liftR: flat }, key: 0.12, glass: 1,
      bulbs: (i, u) => 0.45 + 0.20 * (0.5 + 0.5 * Math.cos(TAU * (f / N - u * 2))) ** 2,
      hat: { y: 1.20, x: -0.68, s: 0.78, tilt: 17 * D2R, tail: -0.05 + tail(f), lag: tail(f - 5) } });
  }
  function robin(f) { const p = PUFF(f), r = 0.5 + 0.5 * Math.cos(TAU * 2 * (f / N) - 0.5), s = 1.02 * (1 + 0.14 * p + 0.012 * r), h = SHAKE(f);
    return { uRP: [...ROBIN, s], uRS: [-0.36 + 0.26 * h, 1 + 0.018 * r - 0.03 * p, Math.max(0, p) * (0.8 + 0.4 * Math.abs(h)), 0.05 + 0.08 * h] }; }
  // the shaking robin sets the longest drip loose: it drops past the glass, plops into the heap and sinks in, while the drip slowly grows back
  const F0 = 31, FALLS = 8.2, HOME = rig(F0), FROM = HOME.toWorld([0.93, 0.70, 0.80]), TO = [FROM[0] + 0.06, 0.29, 0.60];
  const DRIP = keys(N, [[0, 0.225], [29, 0.27, 'ss'], [31, 0.30, 'in'], [32, 0.12, 'out'], [38, 0.13, 'ss']]), PLOP = keys(N, [[0, 0], [38.4, 0], [40, 1.1, 'out'], [42, 0.8, 'ss'], [47.5, 0, 'ss']]);
  function drop(f) { const u = (wrap(f, N) - F0) / FALLS, on = u > 0 && u < 1.06; return { uDr: on ? [lerp(FROM[0], TO[0], u), lerp(FROM[1], TO[1], u * u), lerp(FROM[2] + 0.04, TO[2], u ** 7), 0.125 * ss(0, 0.12, u + 0.04)] : [0, 0, -3, 0], uPl: [TO[0], TO[2], PLOP(f), DRIP(f)] }; }
  function uniforms(f) { return { ...K.camera({ scale: 1.08, x: 0.0, y: 1.78 }), ...K.STUDIO, ...rig(f).u, ...robin(f), ...drop(f) }; }

  function screen(g, f) {
    const b = breath(f), a = lerp(0.50, 1, b); K.termGlass(g, lerp(0.34, 0.62, b)); g.save(); g.globalAlpha = a;
    g.strokeStyle = g.shadowColor = K.MINT; g.shadowBlur = 14 + 22 * b; g.lineCap = 'round'; g.lineWidth = 26;
    for (const s of [-1, 1]) { g.beginPath(); g.arc(246 + s * 124, 208, 55, 0.50, Math.PI - 0.50); g.stroke(); }
    g.lineWidth = 17; g.beginPath(); g.arc(246, 316, 28, 0.45, Math.PI - 0.45); g.stroke(); g.restore(); K.termSheen(g, 0.8);
  }
  K.scene({ name: 'codex-idle', frames: N, fps: 1000 / 60, glsl: GLSL, uniforms, screen });
})();
