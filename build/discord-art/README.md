# Discord art generator (build-time only)

This folder renders the holiday Discord Rich Presence art: thirteen looping, **transparent animated
WebP** scenes in `.github/assets/discord/festive/` (`<name>-512.webp`, 512 × 512, and `<name>.webp`,
160 × 160, rendered at 160 and not scaled down). Every scene is a small box of 3D toys: vinyl, felt,
fleece, chrome and glass, path-traced on the graphics card. Nothing here ships with Nightglass, and
`server.js` gains no dependency from it.

There is no backdrop: the art has real alpha and sits on whatever Discord paints behind it (the dark
themes, the light theme and the coloured profile themes).

```
build/discord-art/
  render.mjs       renders, encodes, checks (Node + headless Edge + ffmpeg, no npm packages)
  index.html       the page render.mjs drives; it loads one scene: index.html?scene=<name>
  tracer.js        the path tracer and its denoiser (WebGL2, signed distance fields)
  kit.js           shared by all scenes: timing helpers, camera and lights, materials, props, the hat,
                   Clawd, the 2D light layer (sparks, glints, twinkles, ringing arcs)
  cast.js          the wind-up terminal, the four-point star, the snow globe, the fir
  scenes/<name>.js one animation per file
  check-webp.mjs   RIFF check of an animated WebP (also a CLI: node check-webp.mjs [files])
```

Older sets live in git history only: v3.0.4's flat vector set (`lib/`, `anims/`, `capture.mjs`) at
commit `8243230fa20d981ad5f26154ad6792e18e5375e3`, v3.0.3's GIFs at
`74e05a9923ff9940d423be1574e9209840a91be3`. Shipped copies link to both commits, so they stay forever.

## Rebuild

```sh
# from the repo root; needs Node >= 22, Microsoft Edge, a real graphics card and an ffmpeg with
# libwebp_anim. Half a second to a second a frame on an RTX 5080; about 20 minutes for the whole set.
node build/discord-art/render.mjs                                   # all scenes, straight into festive/
node build/discord-art/render.mjs idle claude-idle --sheets <dir>   # only these, plus review sheets
node build/discord-art/render.mjs idle --peek 0,12 --out <dir>      # sharp pictures on four Discord colours
node build/discord-art/render.mjs idle --film --out <dir>           # every frame in one picture: the timing check
node build/discord-art/render.mjs idle --measure                    # free margins, clipping, the loop seam
node build/discord-art/render.mjs --check                           # rays that end inside a shape; the whole set in half a minute
node build/discord-art/check-webp.mjs                               # re-check the committed files
```

`FFMPEG` and `NIGHTGLASS_ART_EDGE` point at other copies of the two programs. Edge runs headless with a
throwaway profile that is deleted afterwards. The script talks to it over a pipe, so Edge closes itself even
when a render is killed halfway. Everything runs at below-normal priority. Without a graphics card Edge falls
back to software rendering, which is far too slow for this.

A mistyped option stops the script before anything is drawn (`--help` lists them all), and a file that fails
its check is reported and not written, so a slip or a broken render never replaces the committed art.

A render is repeatable (the random numbers are seeded per frame), but not bit-identical between graphics
cards or drivers. Committed files are therefore the reference, not the output of the next run.

## How a frame is made

1. **Trace.** A scene supplies `map(p)` (the distance to the nearest surface), `material(p, n)` and its
   uniforms for the moment `f`. `tracer.js` shoots 160 rays per pixel from a fixed camera: one big warm
   soft box from the upper left, a violet light from behind right, a weak fill, a studio to reflect, up
   to three bounces, a clear coat, soft subsurface light for vinyl and fleece.
2. **Motion blur** is real: fast props are traced at several moments of the open shutter. Contact frames,
   holds and the first frame stay razor sharp.
3. **Denoise.** An edge-stopping filter works on light only (colour is divided out first and put back
   after), so painted details keep their edges.
4. **Light layer.** Sparks, glints, twinkles, ringing arcs, bubbles and the shine on the glass are drawn in
   2D over the picture (`fx`), placed with the same camera. They stay crisp and hold on white.
5. **Contact shadow** on an invisible floor, only for scenes that stand on one.

## Encoding

- Frames are settled first: fewer alpha steps, no colour under transparent pixels, and a pixel that changes
  by less than 4/255 keeps its old value.
- ffmpeg's `libwebp_anim` then encodes eight qualities at once; the best one under the limit wins
  (790 KB for 512, 148 KB for 160). `-pix_fmt bgra` lets libwebp convert the colours itself, so no dark
  fringe bleeds into an edge; the alpha plane is lossless; `-loop 0` = forever.
- ffmpeg writes an opaque white background hint; it is patched to `0x00000000`, because a decoder that
  honours it would paint white boxes.
- Animated WebP has no motion compensation, so every moving pixel is paid for in every frame. Working and
  waiting run 40 frames at 25 fps, thinking 40 at 20 fps (the star: 42 at 60 ms), idle 48 at 60 ms.

## Style rules

| | |
|---|---|
| Size | Discord shows it at 60-80 px, cropped to a rounded square. One idea, one big silhouette, readable in half a second. The art fills 85-92 % of the frame and keeps 10 px free. |
| First frame | The poster: Discord on a phone shows only that. The clearest pose, sharp, eyes open (unless asleep). |
| Backdrops | Check `#1e1f22`, `#ffffff`, `#5865f2` and `#eb459e` with `--peek` and `--sheets`. |
| Acting | Anticipation, a fast main move, a settle, a hold. Eyes lead, hat and bells follow late. No slow wobble on everything. |
| Loop | Everything is a periodic function of the frame; `--measure` reports the seam. |
| Not allowed | Text, letters, company logos, snow in the air (inside the globe is fine). |
| Fan art | Clawd is Anthropic's character; this is unofficial fan art. The terminal, the star and the globe are Nightglass's own. |

## Scenes

| Scene | What happens | Loop |
|---|---|---|
| `claude-working` | Forges a gold star. The big hit makes him squint. | 40 at 40 ms (1.6 s) |
| `claude-thinking` | Hand on his chin, he ponders three hopping baubles. | 40 at 50 ms (2.0 s) |
| `claude-waiting` | Rings a gold hand bell, then looks at you: well? | 40 at 40 ms (1.6 s) |
| `claude-idle` | Asleep in an open present. The snore bubble grows and pops. | 48 at 60 ms (2.9 s) |
| `codex-working` | A wind-up toy that marches while it types. | 40 at 40 ms (1.6 s) |
| `codex-thinking` | Hm. One brow up, it follows a light round its frame. | 40 at 50 ms (2.0 s) |
| `codex-waiting` | Turns into an alarm clock with two gold bells. | 40 at 40 ms (1.6 s) |
| `codex-idle` | Snowed in, with a robin asleep on top. | 48 at 60 ms (2.9 s) |
| `antigravity-working` | A shooting star that kicks itself forward. | 40 at 40 ms (1.6 s) |
| `antigravity-thinking` | Hm. It keeps its eyes on the red bauble. Ah, got it! | 42 at 60 ms (2.5 s) |
| `antigravity-waiting` | Jingles a bell on each arm, then tilts its head: please? | 40 at 40 ms (1.6 s) |
| `antigravity-idle` | Asleep on top of a little snowy fir. | 48 at 60 ms (2.9 s) |
| `idle` | The Nightglass ring as a snow globe: a warm window, falling snow, a shooting star. | 48 at 60 ms (2.9 s) |

## Adding a scene

Create `scenes/<name>.js` (lowercase, digits, dashes). World units: 1 is about 97 px of the 512 px frame; x to the
right, y up, z toward the viewer; the floor is `y = 0`. The options of the characters are documented above
`KIT.clawd`, `KIT.terminal`, `KIT.star`, `KIT.globe` and `KIT.hat`; the props and materials in `KIT.glsl.common`.

```js
(() => {
  'use strict';
  const K = window.KIT, N = 40, FPS = 25;
  const GLSL = K.glsl.common + K.glsl.face + K.glsl.hat + K.glsl.clawd + `
uniform vec4 uBall;                                        // xyz + radius
float map(vec3 p){ return min(dClawd(p), dBauble(p-uBall.xyz, uBall.w)); }
Mat material(vec3 p, inout vec3 n){ vec3 b=p-uBall.xyz; if(dBauble(b,uBall.w)<dClawd(p)) return baubleM(b,uBall.w,S(.86,.08,.13)); return clawdM(p,n); }`;
  const tail = K.follow(N, FPS, (f) => 0.3 * Math.sin(K.TAU * f / N), 2.2, 0.3);   // a spring: the hat follows late
  const uniforms = (f, hold = f) => ({ ...K.camera(), ...K.STUDIO, ...K.clawd({ hat: { tail: tail(hold) } }).u,
    uBall: [1.5, 2.2 + 0.4 * Math.sin(K.TAU * f / N), 0.4, 0.35] });
  const subframes = (f) => K.blur(f, 0.45, 6, uniforms);                            // 6 px of travel while the shutter is open
  K.scene({ name: 'my-scene', frames: N, fps: FPS, glsl: GLSL, uniforms, subframes });
})();
```

Run `--check` after every change to a shape. A lamp that stays dark, a dark patch on a face or a hard line that
jumps between frames means a ray landed inside something and got no light: the check counts those pixels and
paints them red. It exits 1 if there are any.

Rules that save time: distances must never be too big (scale a prop with `f(p / s) * s`, and give twisted
surfaces a factor; a shape that is only looked at from near by must still promise no more than its distance); wrap every group in a bounding sphere; leave small airborne things out while `gSh` is true
(a shadow ray), or they throw spots; draw see-through things and light in `fx`.
