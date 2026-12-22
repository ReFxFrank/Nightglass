/* A small SDF path tracer for the "3D toy" style (WebGL2, no dependencies, build-time only).
 *
 * makeTracer(sceneGLSL) compiles the common tracer around a scene. The scene GLSL provides
 *   float map(vec3 p)                      signed distance of everything
 *   Mat  material(vec3 p, vec3 n)          what is at p (called once per hit)
 *   vec4 flashLight()                      xyz = position, w = radius of the scene's own moving light
 *   vec3 flashColor()                      its colour x power (0 = off)
 * uTex is a 512 x 512 picture the scene can repaint every frame (a screen, a view through glass);
 * gRd is the direction of the ray that hit the surface (for looking into glass). gSh is true while a shadow ray marches:
 * in map() you can leave out small airborne things then (falling flakes, bubbles), so they throw no spots.
 * render(size, spp, subframes) returns linear RGB (averaged over the covered samples) + coverage,
 * so an edge pixel keeps its true colour and gets a true alpha.
 *
 * The work is cut into small tiles with a GPU sync between them: no single draw is long enough to
 * stall the desktop or trip the driver watchdog.
 */
(function () {
  'use strict';
  const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uRes; uniform int uFirst; uniform int uCount; uniform int uSeed;
uniform vec3 uCamP, uCamX, uCamY, uCamZ; uniform float uFocal;
uniform int uZero, uMode;
layout(location=0) out vec4 outColor; layout(location=1) out vec4 outGlow; layout(location=2) out vec4 outN; layout(location=3) out vec4 outA;
uniform sampler2D uTex; uniform vec2 uFloor; vec3 gRd=vec3(0,0,-1);
bool gSh=false; vec3 gGlow, gN, gA; float gM; float gShine=1.; // material() sets gShine=0 for paint that is only drawn bright (eye catch-lights)
#define PI 3.14159265358979
struct Mat { vec3 alb; float rough; float metal; float coat; vec3 emit; float sheen; float sss; };
mat2 rot2(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }

// ---- random numbers: a rank-1 lattice (R2) shifted per pixel, one shift per dimension pair
uint gRng; int gIdx; uvec2 gPix;
uint pcg(uint v){ uint s=v*747796405u+2891336453u; uint w=((s>>((s>>28u)+4u))^s)*277803737u; return (w>>22u)^w; }
float rnd(){ gRng=pcg(gRng); return float(gRng>>8u)/16777216.; }
vec2 lds(int dim){ uint h=pcg(gPix.x+pcg(gPix.y*4099u+pcg(uint(dim)*7919u+uint(uSeed)))); uint h2=pcg(h);
  return fract(vec2(float(h>>8u),float(h2>>8u))/16777216. + float(gIdx)*vec2(0.7548776662466927,0.5698402909980532)); }

// ---- noise
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
// distance to the nearest jittered cell centre (soft tufts)
float cells(vec3 x){ vec3 i=floor(x), f=fract(x); float m=8.; for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){ vec3 g=vec3(a,b,c); vec3 o=h33(i+g)*.8+.1; vec3 r=g+o-f; m=min(m,dot(r,r)); } return sqrt(m); }

// ---- distance helpers
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
float sdRoundBox(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-r; }
float sdCone2(vec3 p, vec3 a, vec3 b, float r1, float r2){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-mix(r1,r2,h); }
float sdCyl(vec3 p, float r, float h, float e){ vec2 d=vec2(length(p.xz)-r+e, abs(p.y)-h+e); return min(max(d.x,d.y),0.)+length(max(d,0.))-e; }
float sdStar5(vec2 p, float r, float rf){ const vec2 k1=vec2(0.809016994375,-0.587785252292), k2=vec2(-k1.x,k1.y); p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r;
  vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r); return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }
`;
  const TRACE = `
// ---- the studio: soft boxes (seen by reflections, sampled as lights) and a gentle dome
uniform float uKeyF; uniform vec4 uKeyP, uRimP, uKickP; uniform vec3 uKeyC, uRimC, uKickC; uniform vec3 uDomeT, uDomeH, uDomeB; uniform float uEnvSpec;
vec3 dome(vec3 d){ return d.y>0. ? mix(uDomeH,uDomeT,pow(d.y,.7)) : mix(uDomeH,uDomeB,pow(-d.y,.6)); }
float softbox(vec3 d, vec3 c, vec2 half_, float roll){ vec3 w=normalize(c); float k=dot(d,w); if(k<=0.) return 0.; vec3 u=normalize(cross(vec3(0,1,0),w)), v=cross(w,u); vec2 q=vec2(dot(d,u),dot(d,v))/k; q=rot2(roll)*q; vec2 e=smoothstep(half_+.06,half_-.06,abs(q)); return e.x*e.y; }
vec3 envSpec(vec3 d){ vec3 c=dome(d);
  c+=uKeyC*2.6*softbox(d,uKeyP.xyz-vec3(0,1.8,0),vec2(.80,.30),.16);
  
  c+=vec3(1.9,1.8,1.7)*softbox(d,vec3(-.86,.30,.46),vec2(.07,.62),.05); c+=uRimC*1.2*softbox(d,uRimP.xyz-vec3(0,1.6,0),vec2(.3,.5),0.);
  return c*uEnvSpec; }

vec3 envMetal(vec3 d){ float y=d.y; vec3 c=mix(vec3(.030,.030,.060),vec3(.30,.35,.50),smoothstep(.03,.16,y)); c=mix(c,vec3(.62,.70,.88),smoothstep(.16,.42,y)); c=mix(c,vec3(1.45,1.45,1.5),smoothstep(.44,.52,y)); c=mix(c,vec3(.78,.84,.98),smoothstep(.72,.86,y));
  if(y<.03){ float g=-y; c=mix(vec3(.030,.030,.060),vec3(.42,.31,.27),smoothstep(-.03,.14,g)); c=mix(c,vec3(.72,.56,.47),smoothstep(.22,.50,g)); c=mix(c,vec3(.26,.19,.20),smoothstep(.62,.90,g)); }
  float strip=softbox(d,vec3(-.62,.10,.78),vec2(.10,1.3),0.); c+=vec3(1.25,1.2,1.15)*strip+uRimC*.5*softbox(d,uRimP.xyz-vec3(0,1.6,0),vec2(.18,.8),0.); return c*uEnvSpec; }
// A step that lands INSIDE something (a shape whose distance is a little too big, or one that is only looked at from near by) is taken back:
// the surface lies between the last point outside (lo) and here (hi). Without this such points get no light at all: dead lamps, dark patches.
float march(vec3 ro, vec3 rd, float tmax){ float t=0., lo=0., hi=-1.; for(int i=0;i<220;i++){ float d=map(ro+rd*t);
  if(hi<0.){ if(d<-.0012){ hi=t; t=.5*(lo+hi); continue; } if(d<.0007+t*.00004) return t; lo=t; t+=d*.92; if(t>tmax) break; }
  else { if(d<0.) hi=t; else lo=t; if(hi-lo<.0005) return lo; t=.5*(lo+hi); } } return -1.; }
float visible(vec3 ro, vec3 rd, float tmax){ float t=.012, v=1.; gSh=true; for(int i=0;i<90;i++){ float d=map(ro+rd*t); if(d<.0009){ v=0.; break; } t+=max(d*.95,.004); if(t>tmax) break; } gSh=false; return v; }
vec3 calcN(vec3 p, float e){ vec3 n=vec3(0); for(int i=min(uZero,0);i<4;i++){ vec3 k=.5773*(2.*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.); n+=k*map(p+k*e); } return normalize(n); }
mat3 frame3(vec3 n){ float s=n.z>=0.?1.:-1.; float a=-1./(s+n.z), b=n.x*n.y*a; return mat3(vec3(1.+s*n.x*n.x*a,s*b,-s*n.x),vec3(b,s+n.y*n.y*a,-n.y),n); }
vec3 cosDir(vec3 n, vec2 u){ float r=sqrt(u.x), f=2.*PI*u.y; return normalize(frame3(n)*vec3(r*cos(f),r*sin(f),sqrt(max(0.,1.-u.x)))); }
vec3 ball(vec2 u, float w){ float z=1.-2.*u.x, r=sqrt(max(0.,1.-z*z)), f=2.*PI*u.y; return vec3(r*cos(f),r*sin(f),z)*pow(w,1./3.); }

// all lights in one loop (one inlined copy of the shadow march = a much faster shader build).
// Each is a jittered sphere = a soft shadow; the terminator of a soft material (sss) bleeds a
// little red past the edge, like vinyl. The last one is the scene's own moving flash.
vec3 direct(vec3 p, vec3 n, float sss, int b){ vec3 E=vec3(0);
  for(int i=min(uZero,0);i<4;i++){ vec4 L=uKeyP; vec3 col=uKeyC; float ss=sss;
    if(i==1){ L=uRimP; col=uRimC; ss*=.5; } else if(i==2){ L=uKickP; col=uKickC; ss*=.5; } else if(i==3){ L=flashLight(); col=flashColor(); ss=0.; }
    if(max(col.x,max(col.y,col.z))<=.001) continue;
    vec2 u=b==0?lds(10+i):vec2(rnd(),rnd());
    vec3 q=L.xyz+ball(u,b==0?lds(20+i).x:rnd())*L.w-p; float d2=dot(q,q), dist=sqrt(d2); vec3 l=q/dist; float nl=dot(n,l); vec3 k=vec3(max(nl,0.));
    if(ss>0.){ vec3 wr=vec3(.34,.13,.08)*ss; k=max((vec3(nl)+wr)/(1.+wr),0.); k*=k*.35+.65; }
    if(i==0) k*=uKeyF*uKeyF/d2; if(i==3) k=vec3(max(nl*.85+.15,0.)/(d2+.35));
    if(max(k.x,max(k.y,k.z))<=0.) continue;
    E+=col*k*visible(p+n*.005,l,dist-L.w*.5); }
  return E; }

vec4 path(vec3 ro, vec3 rd){
  vec3 L=vec3(0), T=vec3(1); bool spec=true; float mk=0.; float cov=0.;
  for(int b=0;b<4;b++){
    float t=march(ro,rd,b==0?22.:9.);
    if(t<0.){ if(b==0) return vec4(0); L+=T*(spec?mix(envSpec(rd),envMetal(rd),mk):dome(rd)); break; }
    if(b==0) cov=1.; else if(spec&&mk<.5) T*=.35;
    vec3 p=ro+rd*t; vec3 n=calcN(p,.0016+t*.00005); gRd=rd; gShine=1.; Mat m=material(p,n);
    float nv=dot(n,-rd); if(nv<.02){ n=normalize(n-rd*(.03-nv)); nv=max(dot(n,-rd),.02); }
    if(spec) L+=T*m.emit; if(b==0){ gGlow=m.emit*gShine; gN=n; gM=m.metal; gA=m.metal>.3?vec3(1):max(m.alb,vec3(.02)); }
    vec2 u3=b==0?lds(4):vec2(rnd(),rnd()), u5=b==0?lds(6):vec2(rnd(),rnd());
    vec3 F0=mix(vec3(.04),m.alb,m.metal); float f5=pow(1.-nv,5.);
    vec3 F=(F0+(max(vec3(1.-m.rough),F0)-F0)*f5)*mix(m.coat,1.,m.metal); F=min(F,mix(vec3(.34),vec3(1),step(.3,m.metal))); // soft paint never turns into a mirror at its rim

    float ps=clamp(max(F.x,max(F.y,F.z)),.25,.95); if(m.metal>.9) ps=.97; if(m.coat<=0. && m.metal<=0.) ps=0.;
    float pick=b==0?u5.x:rnd();
    if(pick<ps){
      float a2=m.rough*m.rough; vec3 r=reflect(rd,n);
      // GGX-ish lobe around the half vector
      vec2 q=b==0?lds(7):vec2(rnd(),rnd()); float ct=sqrt((1.-q.x)/(1.+(a2*a2-1.)*q.x)), st=sqrt(max(0.,1.-ct*ct)), f=2.*PI*q.y; vec3 h=normalize(frame3(n)*vec3(st*cos(f),st*sin(f),ct)); r=reflect(rd,h); if(dot(r,n)<=0.) r=reflect(rd,n);
      T*=F/ps; ro=p+n*.004; rd=r; spec=true; mk=m.metal>.3?1.:0.; if(gShine<.5){ L+=T*envSpec(rd); break; } // eyes mirror the studio only
    } else {
      vec3 alb=m.alb*(1.-m.metal); T*=(1.-F*.6)/(1.-ps);
      vec3 E=direct(p,n,m.sss,b);
      // fuzz: a soft rim on cloth and fur
      float sh=m.sheen*pow(1.-nv,2.6);
      L+=T*(alb*E+sh*(E*.35+dome(n)*.5)*mix(vec3(1),m.alb,.45));
      T*=alb; ro=p+n*.004; rd=cosDir(n,u3); spec=false;
      if(b>0){ float q=clamp(max(T.x,max(T.y,T.z))*1.2,.05,1.); if(rnd()>q) break; T/=q; }
    }
  }
  L=min(L,vec3(3.2)); // white is 1: a brighter sample would only punch holes into the smoothing of thin glints and edges
  return vec4(L*cov,cov);
}
void main(){
  gPix=uvec2(gl_FragCoord.xy); vec4 acc=vec4(0); vec3 glow=vec3(0), al=vec3(0); vec4 nm=vec4(0);
  for(int s=0;s<uCount;s++){ gIdx=uFirst+s; gRng=pcg(gPix.x+pcg(gPix.y*8191u+pcg(uint(gIdx)*131u+uint(uSeed))));
    vec2 j=lds(0); // tent filter, a little wider than a pixel: smooth edges, no ringing
    j=vec2(j.x<.5?sqrt(2.*j.x)-1.:1.-sqrt(2.-2.*j.x), j.y<.5?sqrt(2.*j.y)-1.:1.-sqrt(2.-2.*j.y))*.82;
    vec2 q=(vec2(gPix)+.5+j-.5*uRes)/uRes.y; vec3 rd=normalize(uCamZ*uFocal+uCamX*q.x+uCamY*q.y);
    gGlow=vec3(0); gN=vec3(0); gA=vec3(0); gM=0.; vec4 c; if(uMode==1){ // the invisible floor: how much of the sky a floor point can't see (contact shadow)
      c=vec4(0); if(rd.y<0.){ vec3 q=uCamP+rd*((uFloor.x-uCamP.y)/rd.y); vec3 dr=cosDir(vec3(0,1,0),lds(3)); c=vec4(1.-visible(q+vec3(0,.004,0),dr,.62)); }
    } else c=path(uCamP,rd); if(!(c.x>=0.&&c.y>=0.&&c.z>=0.)) c=vec4(0,0,0,c.w); acc+=c; glow+=gGlow; nm+=vec4(gN,gM); al+=gA; }
  outColor=acc; outGlow=vec4(glow,1); outN=nm; outA=vec4(al,1);
}`;

  // render.mjs --check: no light, every pixel reports how its ray ended. x = how deep the hit lies inside a shape, y = how far it jumped past the
  // true surface (found with tiny steps), z = 1: a surface was missed completely, .5: the point's own light rays start inside something (normal in creases)
  const PROBE = `
vec4 probe(vec3 ro, vec3 rd){ float t=march(ro,rd,22.), s=5., hit=-1.;
  for(int i=0;i<2600;i++){ float d=map(ro+rd*s); if(d<.0013){ hit=s; break; } s+=clamp(d*.30,.0012,.03); if(s>22.) break; }
  if(t<0.&&hit<0.) return vec4(0); float q=t<0.?hit:t; vec3 p=ro+rd*q, n=calcN(p,.0016+q*.00005); gGlow=vec3(.22+.75*max(dot(n,normalize(vec3(-.4,.7,.6))),0.));
  if(t<0.) return vec4(0,0,1,1); float own=0.;
  for(int i=min(uZero,0);i<2;i++){ vec3 l=normalize((i==0?uKeyP:uKickP).xyz-p); if(dot(n,l)>.25){ gSh=true; if(map(p+n*.005+l*.012)<.0009) own=.5; gSh=false; } }
  return vec4(max(0.,-map(p)), hit<0.?0.:max(0.,t-hit), own, 1); }
`;

  function neutral(r, g, b, out, k) { // Khronos PBR Neutral: keeps base colours, only rolls off the highlights
    const x = Math.min(r, g, b), off = x < 0.08 ? x - 6.25 * x * x : 0.04; r -= off; g -= off; b -= off;
    const peak = Math.max(r, g, b), s = 0.76;
    if (peak >= s) { const d = 1 - s, np = 1 - d * d / (peak + d - s), q = np / peak; r *= q; g *= q; b *= q; const m = 1 - 1 / (0.05 * (peak - np) + 1); r += (np - r) * m; g += (np - g) * m; b += (np - b) * m; }
    out[k] = r; out[k + 1] = g; out[k + 2] = b;
  }
  const enc = (v) => { v = v <= 0 ? 0 : v >= 1 ? 1 : v; return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); };

  window.makeTracer = function (scene, probe) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 4;
    const gl = cv.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL2');
    if (!gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_float_blend')) throw new Error('no float render target');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const info = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const t0 = performance.now();
    const fsSrc = COMMON + scene + (probe ? TRACE.replace('void main(){', () => PROBE + 'void main(){').replace('c=path(uCamP,rd)', 'c=probe(uCamP,rd)') : TRACE);
    const vs = sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }'), fs = sh(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { const lg = gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog); const L = fsSrc.split('\n'); throw new Error('shader: ' + String(lg).replace(/ERROR: 0:(\d+)/g, (m, n) => m + ' «' + (L[n - 1] || '').trim().slice(0, 160) + '»')); }
    console.log('tracer on ' + info + ', shader built in ' + Math.round(performance.now() - t0) + ' ms');
    gl.useProgram(prog); gl.bindVertexArray(gl.createVertexArray());
    const locs = {}; const loc = (n) => locs[n] !== undefined ? locs[n] : (locs[n] = gl.getUniformLocation(prog, n));
    const pic = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pic); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(loc('uTex'), 3);
    /** the picture behind uTex: a canvas; v = 0 is its bottom edge */
    function picture(canvas) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pic); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0); }
    const set = (o) => { for (const [k, v] of Object.entries(o)) { const l = loc(k); if (!l) continue; if (typeof v === 'number') gl.uniform1f(l, v); else if (v.int !== undefined) gl.uniform1i(l, v.int); else if (v.arr) gl.uniform4fv(loc(k + '[0]') || l, v.arr); else gl['uniform' + v.length + 'fv'](l, v); } };
    const targets = {};
    const tex = (size) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, size, size); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST); return x; };
    const fbo = (size, n) => { const f = { fb: gl.createFramebuffer(), tx: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); for (let i = 0; i < n; i++) { f.tx.push(tex(size)); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, f.tx[i], 0); } gl.drawBuffers(f.tx.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return f; };
    function target(size) { return targets[size] || (targets[size] = { ...fbo(size, 4), prep: fbo(size, 3), a: fbo(size, 1), b: fbo(size, 1) }); }
    // ---- edge-aware clean-up (a-trous): smooths light only, never texture, edges or reflections
    const dn = gl.createProgram(); gl.attachShader(dn, vs); gl.attachShader(dn, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; uniform sampler2D uC,uN,uA; uniform int uStage,uStep; uniform float uTotal; uniform vec3 uSig;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), R=textureSize(uC,0); vec4 c=texelFetch(uC,p,0); o0=o1=o2=vec4(0); if(c.w<=0.) return;
  vec4 n=texelFetch(uN,p,0), a=texelFetch(uA,p,0);
  if(uStage==0){ vec3 al=max(a.xyz/c.w,vec3(.004)); o0=vec4(c.xyz/c.w/al,c.w/uTotal); o1=n/c.w; o2=vec4(al,1); return; }
  if(uStage==2){ o0=vec4(c.xyz*a.xyz,c.w); return; }
  float K[3]=float[3](.375,.25,.0625); vec3 s=vec3(0); float ws=0., tight=mix(1.,.22,clamp(n.w,0.,1.))*(1.+14.*(1.-c.w)*(1.-c.w)+(1.-min(1.,dot(n.xyz,n.xyz)))*6.); // part-covered and strongly curved pixels are the noisy ones
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 q=p+ivec2(x,y)*uStep; if(q.x<0||q.y<0||q.x>=R.x||q.y>=R.y) continue; vec4 cq=texelFetch(uC,q,0); if(cq.w<=0.) continue;
    vec4 nq=texelFetch(uN,q,0); vec3 aq=texelFetch(uA,q,0).xyz, d=c.xyz-cq.xyz, e=n.xyz-nq.xyz, f=a.xyz-aq; float l=dot(c.xyz+cq.xyz,vec3(.1667))+.02;
    float w=K[abs(x)]*K[abs(y)]*cq.w*exp(-dot(e,e)/uSig.x-dot(f,f)/uSig.y-dot(d,d)/(l*l*uSig.z*tight)-abs(n.w-nq.w)*8.); s+=cq.xyz*w; ws+=w; }
  o0=vec4(s/ws,c.w); }`)); gl.linkProgram(dn); if (!gl.getProgramParameter(dn, gl.LINK_STATUS)) throw new Error('denoiser: ' + gl.getProgramInfoLog(dn));
    const dl = {}; for (const n of ['uC', 'uN', 'uA', 'uStage', 'uStep', 'uTotal', 'uSig']) dl[n] = gl.getUniformLocation(dn, n);
    function denoise(size, tg, total) {
      gl.useProgram(dn); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.uniform1i(dl.uC, 0); gl.uniform1i(dl.uN, 1); gl.uniform1i(dl.uA, 2); gl.uniform1f(dl.uTotal, total);
      const pass = (dst, src, n, a, stage, step, sig) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); [src, n, a].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); }); gl.uniform1i(dl.uStage, stage); gl.uniform1i(dl.uStep, step); gl.uniform3fv(dl.uSig, sig); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      pass(tg.prep, tg.tx[0], tg.tx[2], tg.tx[3], 0, 1, [1, 1, 1]); const [C, N, A] = tg.prep.tx; let cur = C, dst = tg.a, alt = tg.b;
      for (const [step, sig] of [[1, [0.03, 0.02, 0.30]], [2, [0.03, 0.02, 0.07]], [1, [0.03, 0.02, 0.05]]]) { pass(dst, cur, N, A, 1, step, sig); cur = dst.tx[0]; [dst, alt] = [alt, dst]; }
      pass(dst, cur, N, A, 2, 1, [1, 1, 1]); const out = new Float32Array(size * size * 4); gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, out); for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); } gl.useProgram(prog); return out; }
    const one = new Float32Array(4);
    /** subs: array of uniform objects (sub-frame poses = real motion blur); spp is shared between them. */
    function render(size, spp, subs, o = {}) {
      const tg = target(size), tile = o.tile || 128, per = o.per || 4, n = subs.length, each = Math.max(per, Math.round(spp / n / per) * per);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tg.fb); gl.viewport(0, 0, size, size); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST);
      gl.uniform2f(loc('uRes'), size, size); gl.uniform1i(loc('uSeed'), o.seed || 1); gl.uniform1i(loc('uCount'), per); gl.uniform1i(loc('uMode'), o.mode || 0); gl.uniform1i(loc('uZero'), 0);
      for (let k = 0; k < n; k++) { set(subs[k]);
        for (let s = 0; s < each; s += per) { gl.uniform1i(loc('uFirst'), k * each + s);
          for (let y = 0; y < size; y += tile) for (let x = 0; x < size; x += tile) { gl.scissor(x, y, tile, tile); gl.drawArrays(gl.TRIANGLES, 0, 3); }
          gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, one); // sync: keeps the queue (and the desktop) responsive
        } }
      
      const total = n * each, out = new Float32Array(size * size * 4), gb = new Float32Array(size * size * 4), glow = out.glow = new Float32Array(size * size * 3); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, gb); gl.readBuffer(gl.COLOR_ATTACHMENT0);
      let buf; if (o.mode || o.raw) { buf = new Float32Array(size * size * 4); gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, buf); for (let i = 0; i < buf.length; i += 4) { const c = buf[i + 3]; if (c > 0) { buf[i] /= c; buf[i + 1] /= c; buf[i + 2] /= c; buf[i + 3] = c / total; } } } else buf = denoise(size, tg, total);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = ((size - 1 - y) * size + x) * 4, k = (y * size + x) * 3; glow[k] = gb[a] / total; glow[k + 1] = gb[a + 1] / total; glow[k + 2] = gb[a + 2] / total; }
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = ((size - 1 - y) * size + x) * 4, k = (y * size + x) * 4, c = buf[a + 3]; if (c > 0) { out[k] = buf[a]; out[k + 1] = buf[a + 1]; out[k + 2] = buf[a + 2]; out[k + 3] = c; } }
      return out;
    }
    /** contact shadow on an invisible floor: traced small with many samples, blurred, scaled up. Returns 0..1 per pixel. */
    function floorShadow(size, subs, spp = 192) { const n = 128, lin = render(n, spp, [subs[0]], { mode: 1, per: 8 }), a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = lin[i * 4 + 3];
      const b = new Float32Array(n * n), K = [1, 4, 6, 4, 1]; for (let pass = 0; pass < 2; pass++) { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += K[k + 2] * a[y * n + Math.min(n - 1, Math.max(0, x + k))]; b[y * n + x] = s / 16; } for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += K[k + 2] * b[Math.min(n - 1, Math.max(0, y + k)) * n + x]; a[y * n + x] = s / 16; } }
      const out = new Float32Array(size * size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = Math.min(n - 1.001, Math.max(0, (x + 0.5) * n / size - 0.5)), v = Math.min(n - 1.001, Math.max(0, (y + 0.5) * n / size - 0.5)), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * n + i; out[y * size + x] = (a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + n] * (1 - fu) + a[k + n + 1] * fu) * fv; }
      return out; }
    /** art over its floor shadow (colour rgb, strength a) */
    function onShadow(px, sh, rgb, amount) { for (let i = 0; i < sh.length; i++) { const s = amount * Math.pow(sh[i], 1.25), k = i * 4, a = px[k + 3] / 255, o = a + s * (1 - a); if (s < 0.004 || o <= 0) continue; for (let c = 0; c < 3; c++) px[k + c] = (px[k + c] * a + rgb[c] * s * (1 - a)) / o; px[k + 3] = o * 255; } return px; }
    /** bloom: light brighter than white spills a little around itself, also onto transparent pixels (as real alpha) */
    function bloom(lin, size, o = {}) { const n = 256, k = size / n, thr = o.threshold || 0.2, src = new Float32Array(n * n * 3);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 3, m = Math.max(lin.glow[i], lin.glow[i + 1], lin.glow[i + 2]); if (m <= thr) continue; const f = Math.min(4, m - thr) / m / (k * k), j = (Math.min(n - 1, Math.floor(y / k)) * n + Math.min(n - 1, Math.floor(x / k))) * 3; src[j] += lin.glow[i] * f; src[j + 1] += lin.glow[i + 1] * f; src[j + 2] += lin.glow[i + 2] * f; }
      const blur = (inp, sg) => { const R = Math.ceil(sg * 2.6), K = []; let sum = 0; for (let i = -R; i <= R; i++) { const w = Math.exp(-i * i / (2 * sg * sg)); K.push(w); sum += w; } const a = new Float32Array(inp.length), b = new Float32Array(inp.length);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let i = -R; i <= R; i++) { const xx = x + i; if (xx >= 0 && xx < n) v += K[i + R] * inp[(y * n + xx) * 3 + c]; } a[(y * n + x) * 3 + c] = v / sum; }
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let i = -R; i <= R; i++) { const yy = y + i; if (yy >= 0 && yy < n) v += K[i + R] * a[(yy * n + x) * 3 + c]; } b[(y * n + x) * 3 + c] = v / sum; } return b; };
      const g1 = blur(src, 2.6), g2 = blur(src, 6), G = new Float32Array(n * n * 3); for (let i = 0; i < G.length; i++) G[i] = (g1[i] * (o.near || 0.50) + g2[i] * (o.far || 0.42)) * [1, 0.70, 0.36][i % 3];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = Math.min(n - 1.001, Math.max(0, (x + 0.5) / k - 0.5)), v = Math.min(n - 1.001, Math.max(0, (y + 0.5) / k - 0.5)), i0 = Math.floor(u), j0 = Math.floor(v), fu = u - i0, fv = v - j0, at = (c) => (G[(j0 * n + i0) * 3 + c] * (1 - fu) + G[(j0 * n + i0 + 1) * 3 + c] * fu) * (1 - fv) + (G[((j0 + 1) * n + i0) * 3 + c] * (1 - fu) + G[((j0 + 1) * n + i0 + 1) * 3 + c] * fu) * fv;
        const r = at(0), g = at(1), b = at(2), m = Math.max(r, g, b); if (m < 0.004) continue; const i = (y * size + x) * 4, a = lin[i + 3], ga = 1 - Math.exp(-m * 1.25), oa = a + ga * (1 - a);
        // on the art: add light; outside: the glow's own colour at its own alpha
        const gr = r / m * 1.0, gg = g / m * 1.0, gb = b / m * 1.0; for (let c = 0; c < 3; c++) { const add = [r, g, b][c], own = [gr, gg, gb][c]; lin[i + c] = ((lin[i + c] + add * 0.45) * a + own * ga * (1 - a)) / oa; } lin[i + 3] = oa; }
      return lin; }
    /** linear -> 8-bit sRGB, un-premultiplied */
    function develop(lin, o = {}) { const ex = o.exposure || 1, sat = o.saturation || 1, n = lin.length, out = new Uint8ClampedArray(n), c = [0, 0, 0];
      for (let k = 0; k < n; k += 4) { const a = lin[k + 3]; if (a <= 0.002) continue; neutral(lin[k] * ex, lin[k + 1] * ex, lin[k + 2] * ex, c, 0); const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; out[k] = enc(l + (c[0] - l) * sat); out[k + 1] = enc(l + (c[1] - l) * sat); out[k + 2] = enc(l + (c[2] - l) * sat); out[k + 3] = a * 255; }
      return out; }
    return { render, floorShadow, onShadow, bloom, develop, picture, info, gl };
  };
})();
