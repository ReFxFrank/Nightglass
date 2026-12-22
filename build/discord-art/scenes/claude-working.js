/* BOARD — the shared choreography of the style samples ("Clawd forges a Christmas star").
 *
 * Pure maths, no drawing: BOARD.pose(frame) returns every transform for one frame, in a
 * 512 x 512 space (y down). Every style draws the SAME poses, so only the rendering differs.
 * Loop: 40 frames at 25 fps = 1.6 s, two strikes (frame 8 = a tap, frame 28 = the big one).
 * Frame 0 is the POSTER: hammer raised, star glowing, a few sparks in the air (phones and
 * paused players only ever show frame 0). Everything is periodic: pose(40) === pose(0).
 */
(function () {
  'use strict';
  const TAU = Math.PI * 2, FRAMES = 40, FPS = 25, GROUND = 438;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, u) => a + (b - a) * u;
  const frac = (x) => x - Math.floor(x);
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const inOut = (u) => { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
  const outCubic = (u) => 1 - Math.pow(1 - clamp(u), 3);
  const deg = (d) => d * Math.PI / 180;
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // the two strikes: frame of contact, power, how high the hammer is raised BEFORE it
  const HITS = [{ f: 8, power: 0.62, up: deg(-99) }, { f: 28, power: 1, up: deg(-114) }];
  const HIT_ANGLE = deg(9);
  // layout (512 space): body rest box, star, stump
  const BODY = { x: 200, w: 274, h: 188, bottom: GROUND - 46 }; // 46 px of leg under the body
  BODY.y = BODY.bottom - BODY.h / 2;
  const STAR = { x: 415, r: 64, base: 398 };                    // base = where its two feet stand
  const STUMP = { x: 415, w: 128, top: 396, bottom: GROUND + 6 };
  const HAMMER = { len: 86, headLong: 82, headThick: 54 };      // len = hand to head centre; headLong is along the strike

  /** Continuous frame f (0..40) -> which strike cycle we are in: k = strike index just PAST,
   *  a = frames since that contact, n = the next strike, b = frames until it. */
  function phase(f) {
    f = frac(f / FRAMES) * FRAMES;
    const a0 = frac((f - HITS[0].f) / FRAMES) * FRAMES, a1 = frac((f - HITS[1].f) / FRAMES) * FRAMES;
    const k = a0 < a1 ? 0 : 1, a = Math.min(a0, a1);
    return { k, a, n: 1 - k, b: 20 - a, u: a / 20 };
  }
  // the swing: frames before contact -> share of the way down (spaced like an ease-in)
  function swing(b) { return b >= 4.2 ? 0 : b <= 0 ? 1 : Math.pow(1 - b / 4.2, 1.75); }

  function strikeState(f) {
    const { k, a, n } = phase(f), P = HITS[k].power, up = HITS[n].up, b = 20 - a;
    const recoil = HIT_ANGLE - deg(16) * P;
    let ang;
    if (a < 2) ang = HIT_ANGLE;                                                       // contact, held 2 frames
    else if (a < 4) ang = lerp(HIT_ANGLE, recoil, outCubic((a - 2) / 2));             // the bounce off the metal
    else if (a < 11.5) ang = lerp(recoil, up * 0.9, inOut((a - 4) / 7.5));            // lift
    else if (b > 4.2) ang = lerp(up * 0.9, up, outCubic((a - 11.5) / (15.8 - 11.5))); // drift back: anticipation
    else ang = lerp(up, HIT_ANGLE, swing(b));                                         // down
    // squash of the star (and the hammer head riding on it) after the contact
    const dent = P * Math.exp(-a * 0.42) * Math.cos(a * 1.05);
    const contact = a < 4 ? 1 : 0;
    return { k, a, n, b, P, ang, dent, contact };
  }

  function bodyState(f) {
    const s = strikeState(f), { a, b, P } = s, nextP = HITS[s.n].power;
    // squash on contact, spring back; stretch + lean back in the anticipation; lean in on the swing
    const hit = P * Math.exp(-a * 0.36) * Math.cos(a * 0.92);
    const ant = nextP * inOut(seg(a, 8, 15.5)) * (1 - swing(b));
    const down = swing(b);
    const sy = 1 - 0.115 * hit + 0.05 * ant, sx = 1 + 0.075 * hit - 0.028 * ant;
    const rot = deg(4.6) * hit * 0.9 - deg(4.2) * ant + deg(3.2) * down * (b > 0 ? 1 : 0) * nextP;
    // the big hit bounces him off the floor for a few frames
    const hopT = s.k === 1 ? seg(a, 2.2, 8.2) : 0, hop = s.k === 1 ? 15 * 4 * hopT * (1 - hopT) : 0;
    return { sx, sy, rot, hop, hit, ant };
  }

  // hat tail: a damped pendulum driven by the body's motion, integrated until it is periodic
  const HAT = (() => {
    const sub = 12, dt = 1 / (FPS * sub), n = FRAMES * sub, out = new Float64Array(n);
    let th = 0, w = 0;
    const topY = (i) => { const b = bodyState(i / sub); return -(b.sy - 1) * BODY.h - b.hop; };            // + = down
    const tilt = (i) => bodyState(i / sub).rot;
    for (let loop = 0; loop < 14; loop++) for (let i = 0; i < n; i++) {
      const acc = (topY(i + 1) - 2 * topY(i) + topY(i - 1)) / (dt * dt);                                    // px/s2
      const ra = (tilt(i + 1) - 2 * tilt(i) + tilt(i - 1)) / (dt * dt);
      const F = clamp(acc * 0.012, -160, 160) + clamp(ra * 0.5, -120, 120) - 210 * th - 11 * w;
      w += F * dt; th += w * dt; out[i] = th;
    }
    return (f) => { const x = frac(f / FRAMES) * n, i = Math.floor(x), u = x - i; return clamp(lerp(out[i % n], out[(i + 1) % n], u), -0.75, 0.75); };
  })();

  // sparks: two bursts, ballistic, wrapped over the loop seam
  const SPARKS = (() => {
    const R = rng(20261221), list = [];
    HITS.forEach((h, k) => {
      const n = k ? 17 : 10;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, a = lerp(deg(-124), deg(-6), u) + (R() - 0.5) * 0.2; // never across his face
        const sp = lerp(230, 560, R()) * (0.72 + 0.4 * h.power);
        list.push({ hit: h.f, power: h.power, ang: a, speed: sp, life: lerp(0.34, 0.82, R()), size: lerp(3.6, 8.6, Math.pow(R(), 1.4)) * (0.8 + 0.3 * h.power), kind: i % 3 === 0 ? 'sparkle' : 'streak', spin: (R() - 0.5) * 7, seed: R() });
      }
    });
    return list;
  })();

  function pose(frame) {
    const f = frac(frame / FRAMES) * FRAMES;
    const s = strikeState(f), b = bodyState(f), prev = strikeState(f - 1);
    const starSy = 1 - 0.27 * s.dent, starSx = 1 + 0.16 * s.dent;
    // the hand travels a little too: up and back with the hammer, down onto the star
    const lift = clamp((HIT_ANGLE - s.ang) / (HIT_ANGLE - HITS[1].up));
    const starTop = STAR.base - (STAR.r * 1.809) * starSy;
    const hitHandY = starTop - HAMMER.headLong / 2 - Math.sin(HIT_ANGLE) * HAMMER.len + 2;
    const lean = Math.tan(b.rot) * (GROUND - 250);
    const hand = { x: lerp(332, 377, Math.pow(lift, 0.7)) + lean * 0.6, y: lerp(hitHandY, 208, Math.pow(lift, 0.8)) - b.hop * 0.7 };
    const head = { x: hand.x + Math.cos(s.ang) * HAMMER.len, y: hand.y + Math.sin(s.ang) * HAMMER.len };
    // heat: the star glows when struck and cools slowly, never to zero
    const h0 = frac((f - HITS[0].f) / FRAMES) * FRAMES, h1 = frac((f - HITS[1].f) / FRAMES) * FRAMES;
    const heat = clamp(0.2 + 0.62 * Math.exp(-h0 * 0.16) * smoothIn(h0) + 0.95 * Math.exp(-h1 * 0.105) * smoothIn(h1), 0, 1);
    const flash = Math.max(HITS[0].power * Math.exp(-h0 * 0.85), HITS[1].power * Math.exp(-h1 * 0.7)); // 1 at contact, gone in ~4 frames
    // eyes: on the star while he works; squeezed shut for the hit; a blink while lifting
    const squint = s.a < 3.2 ? 1 : s.a < 4.6 ? 1 - (s.a - 3.2) / 1.4 : (s.b < 0.8 ? 1 - s.b / 0.8 : 0);
    const sparks = [];
    for (const p of SPARKS) {
      const age = frac((f - p.hit) / FRAMES) * FRAMES / FPS;
      if (age >= p.life) continue;
      const drag = 1.9, k = (1 - Math.exp(-drag * age)) / drag, g = 760;
      const vx0 = Math.cos(p.ang) * p.speed, vy0 = Math.sin(p.ang) * p.speed;
      const x = STAR.x + 4 + vx0 * k, y = 296 + vy0 * k + 0.5 * g * age * age;
      const vx = vx0 * Math.exp(-drag * age), vy = vy0 * Math.exp(-drag * age) + g * age;
      const u = age / p.life;
      sparks.push({ x, y, vx, vy, u, age, life: p.life, size: p.size * (1 - u * u), kind: p.kind, rot: p.spin * age, seed: p.seed, a: u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3 });
    }
    const impacts = [];
    HITS.forEach((h) => { const a = frac((f - h.f) / FRAMES) * FRAMES; if (a < 7) impacts.push({ x: STAR.x + 2, y: starTop, age: a, u: a / 7, power: h.power }); });
    return {
      frame: f, t: f / FRAMES, ground: GROUND,
      body: { x: BODY.x, y: BODY.y, w: BODY.w, h: BODY.h, sx: b.sx, sy: b.sy, rot: b.rot, hop: b.hop, pivotX: BODY.x, pivotY: GROUND },
      legs: [-0.415, -0.17, 0.17, 0.415].map((x, i) => ({ x: BODY.x + x * BODY.w, w: 34, lift: b.hop * (1 + 0.12 * Math.sin(i * 2.1)) })),
      eyes: { dx: 0.26 * BODY.w, y: -0.06 * BODY.h, w: 23, h: 47, lookX: lerp(7, 4, lift), lookY: lerp(5, -1, lift), squint: clamp(squint), blink: 0 },   // squint 1 = squeezed shut, drawn as > < (left eye '>', right eye '<')
      armL: { angle: deg(-14) + deg(34) * b.hit * 0.9 + deg(-10) * b.ant }, // + = raised
      hand, head, hammer: { angle: s.ang, prevAngle: prev.ang, speed: Math.abs(s.ang - prev.ang), len: HAMMER.len, headLong: HAMMER.headLong, headThick: HAMMER.headThick, contact: s.contact, lift },
      hat: { tail: HAT(f), tailLag: HAT(f - 1.2) },   // radians added to the drooping tail's angle; tailLag for the pompom
      star: { x: STAR.x, base: STAR.base, r: STAR.r, sx: starSx, sy: starSy, rot: deg(5) * s.dent * (s.k ? 1 : -1) * (s.a > 2 ? 1 : 0), heat, flash, top: starTop },
      stump: STUMP, sparks, impacts,
    };
  }
  function smoothIn(a) { return a < 0 ? 0 : 1; }
  function bumpAt(f, c, w) { let d = Math.abs(frac((f - c) / FRAMES + 0.5) - 0.5) * FRAMES; return d >= w ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d / w); }

  window.BOARD = { FRAMES, FPS, W: 512, H: 512, GROUND, BODY, STAR, STUMP, HAMMER, pose, rng, clamp, lerp, frac, seg, inOut, outCubic, deg, TAU };
})();

/* claude-working: Clawd forges a gold Christmas star. A light tap on frame 8, the big one on 28.
 * The board above gives the beats; this adds the acting: hit-stop, eyes, brows, hat flop, grip, landing. */
(function () {
  'use strict';
  const { D2R, clamp, ss, wrap: wr, win: wn, keys, add, arr, fx, camera, STUDIO, glsl } = window.KIT, B = window.BOARD, N = 40;
  const wx = (x) => (x - 256) / 100, wy = (y) => (B.GROUND - y) / 100, wrap = (a) => wr(a, N), win = (f, a, b, c, d) => wn(f, N, a, b, c, d);

  // kit text patched for this scene only
  const swap = (t, a, b) => { if (!t.includes(a)) throw new Error('kit text changed: ' + a); return t.replace(a, b); };
  // the catch-lights slide toward the star with uGz, so the gaze reads in an all-dark eye (0 = the kit's place)
  const FACE = 'uniform vec2 uGz;' + swap(swap(glsl.face, 'vec2(-.040,.126*z-F.x*.055)', '(vec2(-.040,.126*z-F.x*.055)+uGz*vec2(.078,.100))'), 'vec2(.046,-.112*z)', '(vec2(.046,-.112*z)+uGz*vec2(.020,.050))');
  // brows rise out of the forehead instead of popping up
  const BODY = swap(swap(swap(swap(glsl.clawd, 'vec3(.155,y0+.118*uCF.y,-.018)', 'vec3(.150,y0+.118*uCF.y,-.030)'), 'vec3(-.155,y0-.118*uCF.y,-.018)', 'vec3(-.120,y0-.080*uCF.y,-.034)'), 'y0=.320-.150*lid', 'y0=.345-.150*lid'), '.058*smoothstep(0.,.35,lid)', '.056*smoothstep(0.,.35,lid)-.060*(1.-smoothstep(.02,.16,lid))');
  const GLSL = glsl.common + FACE + glsl.hat + BODY + `
uniform vec4 uHam[2], uStar, uStarS, uStump, uHeat, uSn[16], uSnC; uniform int uSnN; // uHeat: glow, flash, how flat the snow cap is pressed
float dHamHandle(vec3 p){ return sdCapsule(p,uHam[0].xyz,uHam[1].xyz+normalize(uHam[1].xyz-uHam[0].xyz)*.36,.078); }
vec3 hamSpace(vec3 p){ vec3 ax=normalize(uHam[1].xyz-uHam[0].xyz), up=normalize(cross(vec3(0,0,1),ax)), sd=cross(ax,up); vec3 r=p-uHam[1].xyz; return vec3(dot(r,sd),dot(r,up)-.045,dot(r,ax)); }
float dHamHead(vec3 p, out float band){ vec3 c=hamSpace(p); float y=abs(c.y); float core=sdCyl(c,.262,.44,.02), cap=sdCyl(vec3(c.x,y-.375,c.z),.312,.092,.042), ring=sdCyl(c,.300,.105,.032); band=ring; return min(core,min(cap,ring)); }
vec3 starSpace(vec3 p){ vec3 s=p-uStar.xyz; s.xy=rot2(-uStarS.z)*s.xy; float c=cos(uStarS.w),n=sin(uStarS.w); s.xz=vec2(c*s.x-n*s.z,n*s.x+c*s.z); s.xy/=uStarS.xy; s.y-=.80*uStar.w; return s; }
float dStar(vec3 p){ vec3 s=starSpace(p); float b=length(s)-uStar.w*1.25; if(b>.4) return b*.7; float d2=sdStar5(s.xy,uStar.w*.96,.50); float a=d2*.66+s.z*.75, c=d2*.66-s.z*.75; return (smax(a,c,.09)-.055)*min(uStarS.x,uStarS.y)*.95; }
float stumpR(float a){ return uStump.w*(1.+.022*sin(a*7.)+.016*sin(a*11.+1.3)); }
float dBark(vec3 p){ vec3 u=p-vec3(uStump.x,0,uStump.z); float a=atan(u.z,u.x), h=uStump.y*.5; float d=sdCyl(u-vec3(0,h,0),stumpR(a)*(1.+.10*smoothstep(.22,0.,u.y)),h,.06); if(d<.15) d-=.022*(vnoise(vec3(cos(a)*9.,u.y*2.2,sin(a)*9.))-.5); return d*.85; }
float dSnow(vec3 p){ vec3 u=p-vec3(uStump.x,uStump.y,uStump.z); u.y=(u.y+.10)/(1.-uHeat.z)-.10; u.xz/=1.+.20*uHeat.z; float a=atan(u.z,u.x), drip=.07+.055*sin(a*3.+.4)+.035*sin(a*5.+2.2); return sdCyl(u-vec3(0,.055-drip*.5,0),stumpR(a)+.035,.05+drip*.5,.075)*.82*min(1.,1.-uHeat.z); }
float dClumps(vec3 p){ float d=9.; for(int i=0;i<uSnN;i++) d=min(d,length(p-uSn[i].xyz)-uSn[i].w); return d; }
float map(vec3 p){ float t, d=dClawd(p);
  float e=length(p-vec3(uStump.x,.75,uStump.z))-1.2; if(e<.3) e=min(dStar(p),min(dBark(p),dSnow(p))); d=min(d,e);
  float g=sdCapsule(p,uHam[0].xyz,uHam[1].xyz,.66); if(g<.25) g=min(dHamHandle(p),dHamHead(p,t)); d=min(d,g);
  if(uSnN>0){ float k=length(p-uSnC.xyz)-uSnC.w; if(k<.15) k=dClumps(p); d=min(d,k); }
  return d; }
Mat material(vec3 p, inout vec3 n){ float band, d[7]; d[0]=dClawd(p); d[1]=dHamHead(p,band); d[2]=dHamHandle(p); d[3]=dStar(p); d[4]=dBark(p); d[5]=dSnow(p); d[6]=uSnN>0?dClumps(p):9.;
  int id=0; float best=d[0]; for(int i=1;i<7;i++) if(d[i]<best){ best=d[i]; id=i; }
  if(id==0) return clawdM(p,n);
  if(id==1){ if(band<=d[1]+.0005) return goldM(); return steelM(); }
  if(id==2){ vec3 ax=normalize(uHam[1].xyz-uHam[0].xyz), r=p-uHam[1].xyz; return candyM(vec3(dot(r,vec3(0,0,1)),dot(r,normalize(cross(vec3(0,0,1),ax))),dot(r,ax))); }
  if(id==3){ vec3 s=starSpace(p); float R=uStar.w, h=uHeat.x, fl=uHeat.y, q=min(fl*1.4,1.); Mat m=goldSoftM(); m.alb*=1.-.88*q; m.metal*=1.-q; m.coat=1.-.9*q;
    // white-hot where it was struck, gold along the arms, deep orange at the rim; the facets keep their contrast
    vec2 tp=s.xy-vec2(0,R*.55); float core=clamp(exp(-dot(tp,tp)/(R*R)*4.6),0.,1.), facet=.60+.40*clamp(.5+n.x*-.8+n.y*.7,0.,1.), rim=smoothstep(.0,-.20*R,sdStar5(s.xy,R*.96,.50));
    vec3 hot=mix(vec3(1.,.30,.010),mix(vec3(1.10,.64,.035),vec3(1.75,1.62,1.02),core),.10+.90*rim), warm=mix(vec3(1.,.34,.010),vec3(1.,.52,.02),rim);
    m.emit=(hot*fl*1.02+warm*(.12+h*h*.46)*(1.-.85*fl))*facet; return m; }
  if(id==4) return barkM(p-vec3(uStump.x,0,uStump.z));
  if(id==6){ Mat m=snowM(); m.rough=.6; return m; }
  return snowM(); }
`;

  // ---- acting ----------------------------------------------------------------------------
  // the big hit sticks for two frames before he bounces (sparks and light keep real time)
  const STOP = [[28, 28], [29, 28.25], [30, 29.0], [31, 30.3], [32, 31.7], [33, 33]];
  const warp = (f) => { const g = wrap(f); if (g < 28 || g > 33) return g; for (let i = 1; i < STOP.length; i++) if (g <= STOP[i][0]) { const [a, b] = STOP[i - 1], [c, d] = STOP[i]; return b + (d - b) * (g - a) / (c - a); } return g; };
  const OPEN = Array(N).fill(1); for (const [k, v] of Object.entries({ 6: .95, 7: .82, 8: .56, 9: .55, 10: .62, 11: .78, 12: .93, 18: .97, 19: .94, 20: .92, 21: .9, 22: .9, 23: .9, 24: .9, 25: .9, 26: .86, 27: .58, 33: .78, 34: 1.05, 35: 1.03 })) OPEN[k] = v;
  const flop = (a) => 0.55 * Math.exp(-0.15 * a) * Math.sin(0.62 * a), jolt = (a, k, w) => Math.exp(-k * a) * Math.cos(w * a);
  const Z_ACT = 0.62, SHIFT = 4;
  // his eyes: half on the star on the poster, right on it before each blow (they get there before the arm moves) and right after it
  const gaze = keys(N, [[0, 0.55], [2.4, 0.55], [4.4, 1, 'ss'], [33, 1], [35.6, 0.55, 'ss']]);

  function act(f) {
    const g = wrap(f), p = B.pose(warp(g)), b = { ...p.body }, w = win(g, 15, 20, 26, 27.4), back = win(g, 36, 39.5, 41.5, 44.5), big = wrap(g - 28), tap = wrap(g - 8), land = wrap(g - 36.2);
    b.rot *= 1 + 0.25 * w; b.sy = 1 + (b.sy - 1) * (1 + 0.3 * w); b.sx = 1 + (b.sx - 1) * (1 + 0.3 * w);
    const lead = ss(26.2, 27.6, g) * (g < 28 ? 1 : 0); b.sy -= 0.035 * lead; b.sx += 0.02 * lead; b.rot += 1.8 * D2R * lead; // the body leads the blow
    const sq = land < 12 ? 0.055 * Math.exp(-0.55 * land) * Math.cos(0.9 * land) * ss(0, 0.6, land) : 0; b.sy *= 1 - sq; b.sx *= 1 + sq * 0.5; // he lands
    const hammer = { ...p.hammer }, hand = { ...p.hand };
    hammer.angle += (-11 * w + 11 * back + 0.8 * Math.sin(g * 2.6) * win(g, 19, 23.5, 24.5, 25.5)) * D2R; hand.y -= 13 * w;
    const tail = p.hat.tail + flop(big) + 0.4 * flop(tap), lag = p.hat.tailLag + flop(wrap(big - 1.8)) + 0.4 * flop(wrap(tap - 1.8));
    const squash = 0.10 * jolt(big, 0.6, 0.7) + 0.04 * jolt(tap, 0.7, 0.7), lift = 0.055 * jolt(big, 0.55, 0.9) + 0.02 * jolt(tap, 0.7, 0.9);
    const lid = Math.max(0.80 * win(g, 15, 19.5, 27.6, 28), 0.31 * win(g, 35.5, 39, 47.6, 49.5)), look = gaze(g), aim = win(g, 15.5, 19.5, 28, 33); // aim: he turns to the star
    const heat = Math.min(1, 0.22 + 0.10 * back + 0.42 * Math.exp(-0.17 * tap) * (tap < 20 ? 1 : 0) + 0.95 * Math.exp(-0.105 * big) * ss(0, 0.5, big + 0.5)), flash = Math.max(0.42 * Math.exp(-0.95 * tap), Math.exp(-0.72 * big));
    return { g, p, b, hammer, hand, tail, lag, squash, lift, lid, heat, flash, big, tap, w, look, aim, cap: 0.42 * jolt(big, 0.42, 0.95) * ss(0, 0.6, big + 0.4) + 0.34 * jolt(tap, 0.5, 0.95) * ss(0, 0.6, tap + 0.4), star: { ...p.star, x: p.star.x + SHIFT, sx: 1 + (p.star.sx - 1) * 0.75 }, stump: { ...p.stump, x: p.stump.x + SHIFT } };
  }
  // the big hit throws three plump snowballs off the cap: up, out and gone in 5 frames; the tap only makes the cap squash and bounce
  function snow(a) { const out = [], t = a.big;
    if (t > 0.2 && t < 6.2) for (const [dx, vx, h, sz, dz, life] of [[-0.56, -0.105, 0.56, 0.105, 0.42, 5.0], [-0.30, -0.060, 0.82, 0.085, 0.62, 4.8], [0.46, 0.012, 0.60, 0.095, 0.46, 5.0]]) {
      const u = t / life; if (u >= 1) continue; const r = sz * ss(0, 0.9, t) * (1 - ss(0.80, 1, u)); if (r >= 0.012) out.push([wx(a.stump.x) + dx + vx * t, wy(a.stump.top) + 0.10 + h * 4 * u * (1 - u) * 1.05, Z_ACT + dz, r]); }
    const A = new Float32Array(64); if (!out.length) return { uSn: { arr: A }, uSnC: [0, 0, 0, 0], uSnN: { int: 0 } };
    const lo = [9, 9, 9], hi = [-9, -9, -9]; out.slice(0, 16).forEach((v, n) => { A.set(v, n * 4); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v[i] - v[3]); hi[i] = Math.max(hi[i], v[i] + v[3]); } });
    const c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2); return { uSn: { arr: A }, uSnC: [...c, Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2])], uSnN: { int: Math.min(16, out.length) } }; }

  /** f = the moment for mallet, hand and snow; hold = the moment for everything else (open shutter: he holds still) */
  function uniforms(f, hold = f) {
    const a = act(f), o = act(hold), b = o.b, e = o.p.eyes, hm = a.hammer, st = o.star, fr = Math.round(wrap(hold)) % N, lift = clamp(hm.lift), low = 1 - ss(0.25, 0.75, lift);
    const t = -hm.angle, ax = [Math.cos(t), Math.sin(t), 0], side = [Math.sin(t), -Math.cos(t), 0], base = [wx(a.hand.x), wy(a.hand.y), Z_ACT], head = add(base, [ax, hm.len / 100]), grip = add(base, [ax, 0.23 * (1 - lift)]), air = clamp(b.hop / 12);
    const rig = window.KIT.clawd({ x: wx(b.pivotX - 4), y: b.hop / 100, lean: b.rot, sx: b.sx, sy: b.sy, yaw: 15 * D2R - 0.06 * o.p.hammer.lift + 0.05 * clamp(1 - o.big / 5) + 0.03 + 0.10 * o.aim * (1 - 0.6 * ss(27.5, 28.5, wrap(hold))), legs: [0.015 * air, 0.015 * air, 0.060 * air, 0.060 * air], kick: 0.055 * air,
      eyes: { x: fr >= 28 && fr <= 32 ? 0.05 : 0.035 + 0.095 * o.look, y: 0.01 - 0.105 * o.look, open: OPEN[fr], mode: fr >= 28 && fr <= 32 ? 1 : 0 }, lid: o.lid,
      armL: { angle: o.p.armL.angle + 0.25 * flop(o.big) + 0.1 * flop(o.tap) }, armR: { hand: grip, shoulder: [0.98, -0.02 - 0.22 * low, 0.30 + 0.16 * low], grip: { ax, side } },
      hat: { tail: o.tail, lag: o.lag, squash: o.squash, lift: o.lift } });
    const F = o.flash * 4.2 + o.heat * o.heat * 1.25;
    return { ...camera(), ...STUDIO, ...rig.u, uHam: arr([...add(grip, [ax, -0.345]), 0, ...head, 0]), uStar: [wx(st.x), wy(st.base) + 0.035, Z_ACT, st.r / 100], uStarS: [st.sx, st.sy, -st.rot, 0.22],
      uStump: [wx(o.stump.x), wy(o.stump.top), Z_ACT, o.stump.w / 200], uGz: [o.look, -o.look], uHeat: [o.heat, o.flash, o.cap, 0], uFlashP: [wx(st.x) - 0.28, wy(st.base) + 1.00, Z_ACT + 0.62, 0.22], uFlashC: [F, 0.47 * F, 0.12 * F], ...snow(o) };
  }
  function subframes(f) {
    const g = wrap(f), sh = [0, 8, 28, 29, 30].includes(g) ? 0 : g === 7 || g === 27 ? 0.86 : 0.42; // contact and poster frames are razor sharp
    const a = act(f), b = act(f + sh); return window.KIT.blur(f, sh, Math.abs(b.hammer.angle - a.hammer.angle) * 130 + Math.hypot(b.hand.x - a.hand.x, b.hand.y - a.hand.y), uniforms); }

  // ---- sparks: thin white-hot needles from the point of contact, in fans that miss the mallet
  const NEEDLES = (() => { const r = B.rng(4242), L = [], put = (hit, a, v, drag, life, size, z) => L.push({ hit, a: (a + (r() - 0.5) * 7) * D2R, v: v * (0.86 + 0.28 * r()), drag, life: life * (0.85 + 0.3 * r()), size: size * (0.75 + 0.5 * r()), z });
    for (const a of [-57, -45, -32, -20, -8, 5, 16]) put(28, a, 15.5, 12.0, 0.36, 0.027, 0.30);   // right, in front
    for (const a of [-131, -146, -160, -172]) put(28, a, 9.5, 13, 0.19, 0.022, 0.42);              // left, short-lived: never reach him
    for (const a of [-64, -78, -92, -106, -119]) put(28, a, 21, 9.5, 0.34, 0.026, -0.60);         // up, behind the mallet
    for (const a of [-38, -14, -150, -70]) put(8, a, 8.5, 13, 0.22, 0.018, a < -60 && a > -120 ? -0.6 : 0.30);
    return L; })();
  // the kit's glint, but the arm toward the picture's right edge ends (tapered) before xMax
  function flash(g, x, y, R, rot, k, xMax) { const s = (xMax - x) / (R * Math.cos(rot)); if (s >= 1) return fx.glint(g, x, y, R, rot, k);
    const half = (x0, w, q) => { g.save(); g.beginPath(); g.rect(x0, 0, w, 512); g.clip(); if (q !== 1) { g.translate(x, 0); g.scale(q, 1); g.translate(-x, 0); } fx.glint(g, x, y, R, rot, k); g.restore(); };
    half(0, x, 1); half(x, 512, s); }
  function light(g2, f, P0, u) {
    const g = wrap(f), a = act(f), P = (x, y, z) => P0([x, y, z]), sx = wx(a.star.x), y0 = { 8: wy(B.pose(8).star.top), 28: wy(B.pose(28).star.top) };
    const H = Array.from(u.uHam.arr), hc = H.slice(4, 7), ax = [hc[0] - H[0], hc[1] - H[1]], al = Math.hypot(...ax), A = ax.map((v) => v / al), U = [-A[1], A[0]], box = [[-0.33, -0.44], [0.33, -0.44], [0.33, 0.53], [-0.33, 0.53]].map(([p, q]) => P(hc[0] + A[0] * p + U[0] * q, hc[1] + A[1] * p + U[1] * q, hc[2] + 0.2));
    for (const s of NEEDLES) { const t = wrap(g - s.hit) / 25 + 0.040; if (t > s.life) continue;
      const at = (q) => { q = Math.max(0.004, q); const k = s.v / s.drag * (1 - Math.exp(-s.drag * q)); return P(sx + Math.cos(s.a) * k, y0[s.hit] - 0.05 - Math.sin(s.a) * k - 3.2 * q * q, Z_ACT + s.z); };
      const h = at(t), tl = at(t - (0.016 + 0.085 * Math.exp(-4 * t))), fade = clamp((s.life - t) / 0.12 + 0.05) * clamp((499 - h[0]) / 10); if (fade <= 0.02) continue;
      g2.save(); if (s.z < 0) { g2.beginPath(); g2.rect(0, 0, 512, 512); box.forEach((p, i) => i ? g2.lineTo(...p) : g2.moveTo(...p)); g2.closePath(); g2.clip('evenodd'); } // the steel hides what flies up behind it
      fx.needle(g2, h, tl, s.size * 100 * (0.55 + 0.45 * fade), clamp(1.25 - 1.56 * t / s.life), Math.min(1, fade * 1.4)); g2.restore(); }
    for (const [x, y, R, a0, a1] of [[474, 292, 15, 34.5, 46], [372, 276, 11, 36, 47], [446, 248, 9, 37.5, 48], [476, 312, 11.5, 13.5, 23], [368, 288, 9, 17, 26]]) { let q = g; if (q < a0 - 0.01 && a1 > N) q += N; if (q <= a0 || q >= a1) continue; const v = (q - a0) / (a1 - a0), q2 = P(wx(x), wy(y), Z_ACT); fx.twinkle(g2, q2[0], q2[1], Math.pow(Math.sin(Math.PI * v), 0.7) * R, (v - 0.5) * 0.5); }
    const top = P(sx, wy(a.star.top) + 0.02, Z_ACT + 0.2), b = Math.round(a.big), c = Math.round(a.tap);
    if (b < 3) flash(g2, top[0], top[1], [104, 80, 44][b], 0.10 + b * 0.05, [1, 0.85, 0.5][b], 500);
    if (c < 2) fx.glint(g2, top[0], top[1], [48, 30][c], 0.1, [0.95, 0.6][c]);
    for (const t0 of [0.5, 20.5]) { const v = (g - t0) / 4; if (v > 0 && v < 1) { const q = -0.36 + 0.80 * v, p = P(hc[0] + U[0] * q, hc[1] + U[1] * q + 0.17, hc[2] + 0.28); fx.glint(g2, p[0], p[1], 24 * Math.sin(Math.PI * v), 0.2 + v * 0.5, 0.95); } }
  }
  window.KIT.scene({ name: 'claude-working', frames: N, fps: 25, glsl: GLSL, uniforms, subframes, fx: light });
})();
