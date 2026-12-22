/* antigravity-idle: the tree topper has fallen asleep: the star leans in front of the tip of a small snowy fir, all four points free.
 * One deep breath: 0 full (poster) | out 3..24, it sinks, tips, the arms droop | rest 24..29 | in 29..48. The lamps breathe in turn. */
(() => { 'use strict';
  const K = window.KIT, { D2R, TAU, clamp, lerp, ss, wrap, win, keys, follow, fx, glsl } = K, N = 48, FPS = 1000 / 60;
  const TW = 3.55, TZ = 2.40, TH = 2.36, TY = -0.04, S = 0.96, NEST = 1.74, TIP = [-0.02, 1.27, 0.70], LAMPS = 9;               // tree width / height factor, its foot, star size, height of the snow nest
  const patch = (t, a, b) => { if (t.split(a).length !== 2) throw new Error('antigravity-idle: the kit text changed: ' + a); return t.replace(a, () => b); };
  const FACE = patch(glsl.face, 'arcD(vec2(e.x,-e.y+.095),.185,1.02,.046)', 'arcD(vec2(e.x,-e.y+.125),.232,1.06,.056)');              // sleeping eyes: wider, thicker, deeper
  const FIR = patch(glsl.fir, 'smax(t-.020,-(u-line)*h*.8,.03)', 'smax(t-.036,-(u-line-(i==2?9.:0.)+(i==1?.33*exp(-pow((a-1.5708)/.42,2.)):0.))*h*.8,.060)');                          // the snow lies on the green as a thick round ledge, and comes further down in front, where the star stands
  const GLSL = glsl.common + FACE + glsl.hat + glsl.star + FIR + `
uniform vec4 uFx, uTr, uNe, uLm[${LAMPS}];                                       // arm flex | tree: give, sway, -, - | lamps xyz + light
vec3 flex(vec3 p){ vec3 r=p-uAB.xyz; r.yz=rot2(uFx.z)*r.yz; r.xy=rot2(-uAB.w)*r.xy; float u=max(abs(r.x)-.35,0.); r.y-=(r.x<0.?uFx.x:uFx.y)*1.35*u*u/(u+.45); r.xy=rot2(uAB.w)*r.xy; return r+uAB.xyz; }
vec3 toTree(vec3 p){ p.y-=${TY.toFixed(3)}; float h=clamp(p.y/${TH.toFixed(3)},0.,1.); p.x-=uTr.y*h*h; return p/vec3(${TW.toFixed(3)},${TH.toFixed(3)}*(1.-uTr.x),${TZ.toFixed(3)}); }
float dTree(vec3 p,out float sn){ const float K=${(TH * .97).toFixed(3)}; float s, d=dFir(toTree(p),s); sn=s*K; return d*K; }
// a narrow collar of snow round the top of the fir; the star leans on it
float dNest(vec3 p){ vec3 u=p-uNe.xyz; u.xz/=vec2(1.16,1.); float a=atan(u.z,u.x), dr=.12+.058*sin(a*3.-1.4)+.030*sin(a*5.+.8); u.y/=uNe.w; dr*=.62; return sdCyl(u-vec3(0,.06-dr*.45,0),.50+.02*sin(a*4.+.6),.075+dr*.45,.105)*.78; }
// a low heap that grows out of the tree's own snow: the lower point stands in it, also when it sinks
float dLip(vec3 p){ vec3 q=p-vec3(-.01,1.075,.60); float b=length(q)-.45; if(b>.3) return b; q.y+=.35*q.x*q.x; vec3 r=vec3(.27,.145,.28); float k0=length(q/r), k1=length(q/(r*r)); return k0*(k0-1.)/max(k1,1e-3)*.80; }
float dMound(vec3 p){ float a=atan(p.z*1.6,p.x), w=1.+.035*sin(a*3.+.6)+.025*sin(a*5.); vec3 q=vec3(p.x/1.66,p.y,p.z)/vec3(w,1.,w); float pad=sdCyl(q-vec3(0,.10,0),1.13,.125,.12); vec3 r=vec3(1.05,.48,1.0); float k0=length(q/r), k1=length(q/(r*r)); return max(smin(pad,k0*(k0-1.)/max(k1,1e-3),.25)*.8,-p.y-.02); } // a plump cushion of snow
float dLamps(vec3 p,out int id){ float d=9.; id=0; for(int i=0;i<${LAMPS};i++){ float e=length(p-uLm[i].xyz)-.112; if(e<d){ d=e; id=i; } } return d; }
// presents: 0 = red with gold (right), 1 = cream with red (left)
vec3 giftP(vec3 p,int i){ vec3 q=p-(i==0?vec3(1.24,.50,.66):vec3(-1.27,.385,.62)); float a=i==0?-.42:.38; q.xz=rot2(a)*q.xz; q.xy=rot2(i==0?.04:-.02)*q.xy; return q; }
float giftH(int i){ return i==0?.33:.235; }
float dGift(vec3 p,int i,out int part){ vec3 q=giftP(p,i); float h=giftH(i); part=0; float b=length(q)-h*2.2; if(b>.3) return b; float d=sdRoundBox(q,vec3(h),.075), lid=sdRoundBox(q-vec3(0,h*.72,0),vec3(h*1.09,h*.30,h*1.09),.06); d=min(d,lid);
  float w=h*.20, o=sdRoundBox(q,vec3(h*1.03),.08), o2=sdRoundBox(q-vec3(0,h*.72,0),vec3(h*1.12,h*.33,h*1.12),.06); float rb=max(min(o,o2),min(abs(q.x),abs(q.z))-w); vec3 u=q-vec3(0,h*1.16,0); u/=h*1.15; vec3 l=vec3(abs(u.x),u.y,u.z); l.xy=rot2(-.55)*l.xy; l.x-=.30; float bw=(length(l/vec3(.30,.17,.17))-1.)*.17*.8; bw=min(bw,length(u-vec3(0,.04,.03))-.15)*h*1.1; rb=min(rb,bw); if(rb<d){ d=rb; part=1; } return d*.9; }
vec3 bulbC(int i){ int k=i%4; return k==0?vec3(1.,.045,.035):k==1?vec3(1.,.46,.015):k==2?vec3(.13,.27,1.):vec3(1.,.10,.42); }
Mat bulbM(vec3 c,float e,vec3 n){ float v=max(dot(n,-gRd),0.); Mat m=paint(c*(.42+.2*e)+.012,.08,1.); m.sss=.6; m.emit=c*e*(.62+.55*v)+vec3(1.,.80,.52)*e*e*.30*pow(v,4.); return m; }
float map(vec3 p){ float sn; int id; float d=dStar4(flex(p))*.86; float t=length(p-vec3(0,.95,0))-1.85; if(t<.3){ t=dTree(p,sn); sn=smin(sn,dLip(p),.13); t=min(min(t,sn),dNest(p)); t=min(t,dLamps(p,id)); } d=min(d,t);
  float m=dMound(p); return min(d,min(m,min(dGift(p,0,id),dGift(p,1,id)))); }
Mat material(vec3 p,inout vec3 n){ float sn; int id, p0, p1; vec3 f=flex(p); float s=dStar4(f)*.86, t=dTree(p,sn), lp=(sn=smin(sn,dLip(p),.13)), l=dLamps(p,id), m=dMound(p), w=dNest(p), a=dGift(p,0,p0), b=dGift(p,1,p1), z=min(min(min(s,min(t,sn)),min(l,min(m,w))),min(a,b));
  if(l<=z) return bulbM(bulbC(id),uLm[id].w,n); if(s<=z) return star4M(f,n); if(min(m,w)<=z) return snowM();
  if(a<=z){ if(p0==1) return goldM(); return glossM(S(.80,.07,.13)); } if(b<=z){ if(p1==1) return glossM(S(.84,.08,.14)); return glossM(S(.94,.90,.82)); }
  return firM(toTree(p),t,sn); }`;

  // ---- acting ----------------------------------------------------------------------------
  const breath = keys(N, [[0, 1, 'ss'], [3, .985, 'ss'], [24, 0, 'ss'], [29, .015, 'ss']]);   // 1 = lungs full
  const late = follow(N, FPS, breath, .95, .6);
  const tail = follow(N, FPS, (f) => .09 + (breath(f - 4) - .5) * .34, .8, .35);
  const give = follow(N, FPS, (f) => 1 - breath(f), 1.1, .5);
  // lamps: tier, angle round the tree (0 = toward us), height on the tier
  const PL = [[0, -50, .34], [0, -26, .10], [0, -3, .16], [0, 27, .09], [0, 74, .30], [1, -58, .15], [1, -28, .08], [1, 31, .10], [1, 58, .11]];
  const lamps = (f) => PL.flatMap(([t, a, v], i) => { const r = .40 - .105 * t, h = .46 - .055 * t, y0 = .16 + .235 * t, R = r * (1 - v) + .012, g = .5 + .5 * Math.cos(TAU * (f / N - (i % 3) / 3 - .04)); const y = y0 + h * v, G = 0, sw = swayOf(f);
    return [Math.sin(a * D2R) * R * TW + sw * y * y, y * TH * (1 - G) + TY, Math.cos(a * D2R) * R * TZ, .16 + 1.04 * Math.pow(g, 1.5)]; });
  const swayOf = () => .03;                                                 // the tree itself stands still (crisp and cheap); its snow cushion gives way

  function uniforms(f, hold = f) { const b = breath(f), l = late(f), lean = (10 - 6.5 * l) * D2R, back = (13 - 5 * (1 - l)) * D2R, sw = swayOf(f), nest = NEST - .05 * give(f), sy = .965 + .07 * b, sx = 1.03 - .055 * b, dr = -.20 + .11 * l;
    // it stands on its lower point and rocks round it; breathing out also lets it slide down a little
    const L = 1.68 * S * sy, sink = .10 * (1 - b), pt = [TIP[0] + sw * .5, TIP[1] - sink, TIP[2]], at = [pt[0] + Math.sin(lean) * L, pt[1] + Math.cos(lean) * L * Math.cos(back), pt[2] - Math.cos(lean) * L * Math.sin(back)];
    const r = K.star({ x: at[0], y: at[1], z: at[2], s: S, lean, yaw: .06, sx, sy, eyes: { mode: 2, y: -.02 }, blush: 1.35, glow: .04 + .32 * b, hat: { tilt: 13 * D2R, tail: tail(f), lag: tail(f - 4), len: 2.36, bend: 142 * D2R } });
    const F = .15 + 1.35 * b;
    return { ...K.camera({ x: .06, y: 2.07 }), ...K.STUDIO, ...r.u, uFx: [dr, dr * .68, back, 0], uTr: [0, sw, 0, 0], uNe: [sw * .6, nest, 0, 1 - .10 * give(f)], uLm: K.arr(lamps(f)), uFlashP: [.05, 1.75, 1.75, .3], uFlashC: [.72 * F, .62 * F, 1.0 * F] }; }
  K.scene({ name: 'antigravity-idle', frames: N, fps: 1000 / 60, glsl: GLSL, uniforms });
})();
