/* antigravity-waiting: the star shakes the two bells on its arms ("hey! over here!"), then holds still and looks at you.
 * Beats: 0 snap (poster) | peaks at 4 8 12 16 20, dying | 22-33 asks: leans in, head tipped, brows up, the right bell still trembles, a blink
 *        34-37 winds up | 40 = 0 */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, wrap, win, keys, follow, fx, glsl } = K, N = 40, FPS = 25;
  const S = 1.10, CX = 0, CY = 1.86, HANG = 1.42, BS = 0.74;           // star size, middle, where the ribbons sit (star space), bell size
  const GLSL = glsl.common + glsl.face + glsl.hat + glsl.star + `
uniform vec4 uBr, uFx, uBl[4]; // brows: height, slant                                                 // arm flex L R | per bell: pivot xyz + swing | clapper tilt, -, -, -
const float HG=${HANG.toFixed(3)}, BS=${BS.toFixed(3)};
// the arms are soft: they lag behind the body like wings
vec3 flex(vec3 p){ vec3 r=p-uAB.xyz; r.xy=rot2(-uAB.w)*r.xy; float u=max(abs(r.x)-.45,0.); r.y-=(r.x<0.?uFx.x:uFx.y)*1.35*u*u/(u+.45); r.xy=rot2(uAB.w)*r.xy; return r+uAB.xyz; }
float dBand(vec3 q){ float x=abs(q.x)-HG; return smax(smin(dStarSkin(q),dStarRim(q),.16)-.040,abs(x)-.062,.05); }
// a plump bow without tails sits where the bell hangs: two pillows with a dimple and a round knot
float dBow2(vec3 p,int i){ vec3 l=p-uBl[i*2].xyz-vec3(0.,-.02,.27); l.xy=rot2(-uBl[i*2].w*.55-uAB.w*.5)*l.xy; l/=.76; l.x=abs(l.x); float b=length(l)-.55; if(b>.3) return b*.76; vec3 e=l; e.xy=rot2(-.24)*e.xy; e.x-=.235; float t=smoothstep(-.24,.10,e.x); vec3 r=vec3(.235,.080+.110*t,.075+.060*t); float d=(length(e/r)-1.)*min(r.y,r.z)*.8; float dent=length((e-vec3(.03,0.,.165))/vec3(.115,.070,.085))-1.; d=smax(d,-dent*.07,.05); return min(d,length(l-vec3(0,0,.03))-.112)*.64; }
vec3 bellP(vec3 p,int i){ vec3 q=p-uBl[i*2].xyz; q.xy=rot2(-uBl[i*2].w)*q.xy; q/=BS; q.y+=1.24; return q; }
float dBellFull(vec3 p,int i,out int id){ vec3 q=bellP(p,i); id=0; float b=length(q-vec3(0,.5,0))-.95; if(b>.3) return b*BS; float d=dBell(q); vec3 r=q-vec3(0,1.20,0); float lp=length(vec2(length(r.zy)-.095,r.x))-.034; d=min(d,lp);
  float a=uBl[i*2+1].x; vec3 A=vec3(0,.55,0), B=A+vec3(sin(a),-cos(a),0.)*.69; float c=min(sdCapsule(q,A,B,.035),length(q-B)-.165); if(c<d){ d=c; id=1; } return d*BS; }
float map(vec3 p){ vec3 f=flex(p); int id; float d=dStar4(f)*.86; vec3 q=toStar(f); float k=starK()*.86;
  float b=length(vec3(abs(q.x)-HG,q.y,q.z))-.55; if(b<.3) b=dBand(q); d=min(d,b*k);
  return min(min(d,min(dBow2(p,0),dBow2(p,1))),min(dBellFull(p,0,id),dBellFull(p,1,id))); }
// two short painted brows: they carry the "please?"
float browD(vec2 q){ float sd=q.x<0.?-1.:1.; vec2 e=vec2((q.x-sd*.355-uAE.x)*sd,q.y-.03-uAE.y-uBr.x); e.y+=uBr.y*e.x+1.5*e.x*e.x; e.x-=clamp(e.x,-.105,.105); return length(e)-.036; }
Mat bellM(vec3 p,int i){ Mat g=goldM(); float t=smoothstep(.62,.86,bellP(p,i).y); g.rough=mix(g.rough,.42,t); g.coat=1.-t; return g; }                      // satin crown: no mirror picture of the bow
Mat faceM(vec3 f,inout vec3 n){ Mat m=star4M(f,n); vec3 q=toStar(f); if(q.z>.1&&dStarSkin(q)<min(dStarRim(q),dHat(q))){ float k=smoothstep(.0065,-.0065,browD(q.xy)*.8); m.alb=mix(m.alb,S(.10,.05,.16),k); m.emit*=1.-k; m.sss*=1.-k; m.coat*=1.-k; m.rough=mix(m.rough,.9,k); if(k>.5) gShine=0.; } return m; }
Mat material(vec3 p,inout vec3 n){ vec3 f=flex(p); vec3 q=toStar(f); int i0,i1; float k=starK()*.86, s=dStar4(f)*.86, r=min(dBand(q)*k,min(dBow2(p,0),dBow2(p,1))), a=dBellFull(p,0,i0), b=dBellFull(p,1,i1), m=min(min(s,r),min(a,b));
  if(m==a||m==b){ if((m==a?i0:i1)==1){ Mat g=goldM(); g.alb=S(1.,.62,.20); return g; } return bellM(p,m==a?0:1); }
  if(m==r){ Mat t=redFeltM(q*1.6,0.); t.alb=mix(t.alb,S(.86,.10,.14),.6); return t; }
  return faceM(f,n); }`;

  // ---- acting ----------------------------------------------------------------------------
  const lean = keys(N, [[0, -14, 'ss'], [4, 12.5, 'ss'], [8, -11, 'ss'], [12, 9, 'ss'], [16, -6, 'ss'], [20, 2.5, 'ss'], [21.6, -1.5, 'ss'], [25.2, 13.2, 'ss'], [28, 11.2, 'ss'], [32, 11.2, 'ss'], [36.6, 15, 'ss'], [37.2, 15, 'ss']]);
  const lift = keys(N, [[0, .10, 'ss'], [2, .02, 'ss'], [4, .07, 'ss'], [6, 0, 'ss'], [8, .05, 'ss'], [10, 0, 'ss'], [12, .03, 'ss'], [18, 0, 'ss'], [21.6, -.045, 'ss'], [25.2, .075, 'ss'], [28, .05, 'ss'], [32, .05, 'ss'], [36.6, -.16, 'ss'], [37.2, -.16, 'ss']]);
  const near = keys(N, [[0, 1, 'ss'], [20, 1, 'ss'], [21.6, .98, 'ss'], [25.4, 1.115, 'ss'], [28, 1.10, 'ss'], [32, 1.10, 'ss'], [36.6, .98, 'ss'], [37.2, .98, 'ss']]);  // leans in to look at you
  const sq = keys(N, [[0, .035, 'ss'], [3, -.01, 'ss'], [6, 0, 'ss'], [25, 0, 'ss'], [32, 0, 'ss'], [36.6, -.06, 'ss'], [37.2, -.06, 'ss']]);   // + = tall, - = flat
  const both = keys(N, [[0, .09, 'ss'], [5, .02, 'ss'], [20, 0, 'ss'], [21.6, -.03, 'ss'], [25.8, .13, 'ss'], [28, .10, 'ss'], [32, .10, 'ss'], [36.6, -.09, 'ss'], [37.2, -.09, 'ss']]); // both arms up / down: a shrug while it asks
  const brow = keys(N, [[0, .44, 'ss'], [4, .41, 'ss'], [20, .40, 'ss'], [22, .385, 'ss'], [25, .465, 'out'], [32, .455, 'ss'], [36.6, .395, 'ss'], [37.2, .395, 'ss']]), plead = keys(N, [[0, .22, 'ss'], [5, .12, 'ss'], [21, .10, 'ss'], [25, .46, 'out'], [32, .46, 'ss'], [36.6, .10, 'ss'], [37.2, .10, 'ss']]);
  const shake = (f) => { const g = wrap(f, N); return g < 23 || g > 34 ? 0 : 7.5 * Math.sin(TAU * (g - 23) / 3.4) * ss(23, 25, g) * (1 - ss(27, 34, g)); };          // the right bell cannot keep still
  const drag = follow(N, FPS, lean, 4.2, .35);
  const BELL = [ // outward swing in degrees: left, right
    keys(N, [[0, 30, 'out'], [2.6, 2, 'ss'], [5, 32, 'ss'], [9, -9, 'ss'], [13, 27, 'ss'], [17, -8, 'ss'], [21, 14, 'ss'], [25, -5, 'ss'], [29, 4, 'ss'], [33, -1, 'ss'], [37, -9, 'ss']]),
    keys(N, [[1, 35, 'out'], [5, -10, 'ss'], [9, 33, 'ss'], [13, -10, 'ss'], [17, 21, 'ss'], [21, -7, 'ss'], [25, 4, 'ss'], [30, 0, 'ss'], [33, 0, 'ss'], [37, -9, 'ss']])].map((b, i) => (f) => b(f) + (i ? shake(f) : 0));
  const CLAP = BELL.map((b) => follow(N, FPS, (f) => b(f + 1) * 1.5, 4.4, .25));
  const tail0 = follow(N, FPS, (f) => (lean(f) * -1.6 - (lift(f) - .02) * 120) * D2R, 2.6, .27), tail = (f) => { const v = tail0(f) + .05; return v < 0 ? -.22 * (1 - Math.exp(v / .22)) : v; };
  const OPEN = Array(N).fill(1); for (const [k, v] of Object.entries({ 0: 1.05, 23: 1.04, 24: 1.09, 25: 1.12, 26: 1.12, 27: 1.12, 28: 1.10, 29: .55, 30: .1, 31: .6, 32: 1.08, 33: 1.08, 34: 1.03, 36: .94, 37: .88, 38: .92 })) OPEN[k] = v;

  function act(f) { const g = wrap(f, N), e = (drag(g) - lean(g)) * D2R, k = .28, fl = both(g); return { g, lean: lean(g) * D2R, y: CY + lift(g), sx: (1 - sq(g)) * near(g), sy: (1 + sq(g)) * near(g), fx: [fl + e * k, fl - e * k] }; }
  function rigAt(f, hold) { const a = act(f), fr = Math.round(wrap(hold, N)) % N;
    const r = K.star({ x: CX, y: a.y, s: S, lean: a.lean, yaw: .10 - a.lean * .35, sx: a.sx, sy: a.sy, eyes: { x: .012 - a.lean * .12, y: -.035 + .035 * win(f, N, 21, 24, 33, 36), open: OPEN[fr] }, blush: 1.1, hat: { y: .70, tail: tail(f), lag: tail(f - 2), lift: .05 * Math.max(0, lift(f - 1.5)) / .1 } });
    // a point under the ribbon, bent with the arm
    const bells = [0, 1].map((i) => { const sd = i ? 1 : -1, w = r.toWorld([sd * HANG, -.21, 0]), dx = w[0] - CX, dy = w[1] - a.y, c = Math.cos(a.lean), s = Math.sin(a.lean); let x = c * dx - s * dy, y = s * dx + c * dy; const u = Math.max(Math.abs(x) - .45, 0); y += a.fx[i] * 1.35 * u * u / (u + .45); // roll = -lean
      return { p: [c * x + s * y + CX, -s * x + c * y + a.y, w[2]], th: sd * BELL[i](f) * D2R, cl: sd * clamp((CLAP[i](f) - BELL[i](f)) * D2R * 1.2, -.52, .52) }; });
    return { a, r, bells }; }
  function uniforms(f, hold = f) { const { a, r, bells } = rigAt(f, hold);
    return { ...K.camera({ x: -.01, y: 1.82, scale: .945 }), ...K.STUDIO, ...r.u, uBr: [brow(f), plead(f), 0, 0], uFx: [...a.fx, 0, 0], uBl: K.arr(bells.flatMap((b) => [...b.p, b.th, b.cl, 0, 0, 0])) }; }
  const subframes = (f) => { const g = wrap(f, N), h = g === 0 ? 0 : g > 37 ? .30 : .40, d = Math.abs(lean(g + h) - lean(g)) * D2R * 230 + Math.abs(BELL[0](g + h) - BELL[0](g)) * D2R * 60; return K.blur(f, h, d, uniforms); };
  const DING = [[0, 0, 1], [0, 1, 1], [5, 0, 1], [9, 1, .92], [13, 0, .86], [17, 1, .78]]; // frame, bell, strength
  function light(g, f, P) { const { bells } = rigAt(f, f);
    for (const [t, i, k] of DING) { const a = wrap(f - t, N); if (a >= 3) continue; const b = bells[i], L = 1.05 * BS, m = P([b.p[0] + Math.sin(b.th) * L, b.p[1] - Math.cos(b.th) * L, b.p[2]]), sd = i ? 1 : -1, ang = Math.PI / 2 - sd * 41 * D2R;
      fx.rings(g, m[0], m[1], { ang, spread: .56 * k, r0: 49 + a * 2.5, gap: 13 * k, n: 2, w: 8.5 * k, al: a < 1.5 ? 1 : .6 }); } }
  K.scene({ name: 'antigravity-waiting', frames: N, fps: 25, glsl: GLSL, uniforms, subframes, fx: light, floor: 0 });
})();
