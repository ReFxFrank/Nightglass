#!/usr/bin/env node
// Nightglass Discord art: renders the holiday set (build-time only, no npm packages).
//
//   node build/discord-art/render.mjs                        all scenes -> .github/assets/discord/festive/
//   node build/discord-art/render.mjs idle claude-idle       only these
//   node build/discord-art/render.mjs idle --peek 0,12       sharp pictures on four Discord colours
//   node build/discord-art/render.mjs idle --film            every frame in one picture (the timing check)
//   node build/discord-art/render.mjs idle --measure         margins, clipping at the frame edge, loop seam
//   node build/discord-art/render.mjs --check                rays that end inside a shape (dead lamps, dark patches): seconds, exit 1 if any
//
// Options: --out <dir>     where the files go (peek / film / check default to a temp folder and print the path)
//          --sheets <dir>  also write <name>-sheet80.png / -sheet512.png, made from the ENCODED file
//          --spp <n>       rays per pixel (default 160; peek 192, film 40, measure 24)
//          --method <0..6> libwebp effort (default 4; 6 saves about 3 % and takes many times as long)
//
// Needs Node >= 22, Microsoft Edge, a real graphics card (the scenes are path-traced in WebGL2, about
// half a second a frame on a fast one) and an ffmpeg with libwebp_anim. Environment: FFMPEG,
// NIGHTGLASS_ART_EDGE. Edge runs headless with a throwaway profile that is deleted afterwards.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkWebp } from './check-webp.mjs';

try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ } // Edge and ffmpeg inherit it

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EDGE = process.env.NIGHTGLASS_ART_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const SYS32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const BACKDROPS = [[30, 31, 34], [255, 255, 255], [88, 101, 242], [235, 69, 158]]; // Discord dark, light, blurple, pink
// size -> the byte limit (KB) and the settings to try, best first: [quality, alpha steps]
const TARGETS = {
  512: { max: 790, tries: [[90, 1], [85, 1], [80, 1], [75, 1], [70, 1], [65, 1], [60, 2], [54, 2]] },
  160: { max: 148, tries: [[88, 1], [80, 1], [72, 1], [64, 2], [56, 2], [48, 3], [40, 3], [32, 3]] },
};

// Nothing is guessed here: a plain run writes over the committed art, so a slip like "--flim" or a forgotten value must stop.
const FLAGS = ['film', 'measure', 'check'], opts = {}, names = [];
const VALUED = { peek: [/^\d+(,\d+)*$/, 'frame numbers, like 0,12'], out: [/^(?!--)./, 'a folder'], sheets: [/^(?!--)./, 'a folder'], spp: [/^[1-9]\d{0,3}$/, 'a number from 1 to 9999'], method: [/^[0-6]$/, 'a number from 0 to 6'] };
const stop = (why) => { console.error(why); process.exit(2); };
if (process.argv.slice(2).some((a) => a === '--help' || a === '-h')) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/(?:^\/\/.*\r?\n)+/m)[0].replace(/^\/\/ ?/gm, '')); process.exit(0); }
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i], [, key, inline] = a.match(/^--([a-z]+)(?:=(.*))?$/) || [];
  if (!a.startsWith('-')) names.push(a);
  else if (FLAGS.includes(key) && inline === undefined) opts[key] = true;
  else if (key && Object.hasOwn(VALUED, key)) { const v = inline ?? process.argv[++i] ?? ''; if (!VALUED[key][0].test(v)) stop(`--${key} needs ${VALUED[key][1]}${v ? ', not "' + v + '"' : ''}`); opts[key] = v; }
  else stop(`unknown option: ${a}\noptions: ${[...FLAGS, ...Object.keys(VALUED)].map((k) => '--' + k).join(' ')}`);
}
const all = fs.readdirSync(path.join(HERE, 'scenes')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();
const unknown = names.filter((n) => !all.includes(n));
if (unknown.length) stop(`unknown scene: ${unknown.join(', ')}\nscenes: ${all.join(', ')}`);
const scenes = names.length ? names : all;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- ffmpeg ----------------------------------------------------------------
function ffmpeg(args, input) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { input, windowsHide: true, maxBuffer: 1 << 30 });
  if (r.error || r.status) throw new Error('ffmpeg: ' + (r.error?.message || r.stderr));
  return r.stdout;
}

/** Fewer alpha steps, no colour where it is clear, and pixels that barely change hold still: all three
 *  shrink the file a lot and cannot be seen. aq 1 -> alpha steps of 2 / 4 / 8 (faint / medium / strong), 2 -> 4 / 8 / 16 ... */
function settle(src, size, aq, tolerance = 4) {
  const b = Buffer.from(src), F = size * size * 4, step = (a) => (a < 32 ? 1 : a < 96 ? 2 : 4) * (1 << aq);
  const lut = Uint8Array.from({ length: 256 }, (_, a) => (a < 2 + aq ? 0 : a > 255 - 3 * aq ? 255 : Math.min(255, Math.round(a / step(a)) * step(a))));
  for (let i = 0; i < b.length; i += 4) { const a = lut[b[i + 3]]; b[i + 3] = a; if (!a) b[i] = b[i + 1] = b[i + 2] = 0; }
  for (let i = F; i < b.length; i += 4) {
    const p = i - F;
    if (Math.abs(b[i + 3] - b[p + 3]) <= tolerance && Math.abs(b[i] - b[p]) <= tolerance && Math.abs(b[i + 1] - b[p + 1]) <= tolerance && Math.abs(b[i + 2] - b[p + 2]) <= tolerance) { b[i] = b[p]; b[i + 1] = b[p + 1]; b[i + 2] = b[p + 2]; b[i + 3] = b[p + 3]; }
  }
  return b;
}

/** ffmpeg writes an opaque white background hint; a decoder that honours it would paint white boxes. */
function clearBackground(b) {
  for (let p = 12; p + 8 <= b.length;) {
    const size = b.readUInt32LE(p + 4);
    if (b.toString('latin1', p, p + 4) === 'ANIM') { b.writeUInt32LE(0, p + 8); break; }
    p += 8 + size + (size & 1);
  }
  return b;
}

/** Tries every setting at once and keeps the best quality that fits. */
async function encode(raw, size, fps, work) {
  const { max, tries } = TARGETS[size], prepared = {};
  for (const [, aq] of tries) if (!prepared[aq]) { prepared[aq] = path.join(work, `${size}-${aq}.rgba`); fs.writeFileSync(prepared[aq], settle(raw, size, aq)); }
  const running = []; let why = null; const fail = (e) => { why ??= e; for (const c of running) c.kill(); }; // one fails: stop the rest, then say why
  const made = await Promise.all(tries.map(([q, aq]) => new Promise((ok) => {
    const file = path.join(work, `${size}-q${q}.webp`);
    const c = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${size}x${size}`, '-framerate', String(fps), '-i', prepared[aq],
      '-c:v', 'libwebp_anim', '-lossless', '0', '-quality', String(q), '-compression_level', String(opts.method ?? 4), '-pix_fmt', 'bgra', '-loop', '0', '-f', 'webp', file], { windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'] });
    running.push(c);
    c.on('error', (e) => { fail(new Error('ffmpeg: ' + e.message)); ok(null); });
    c.on('close', (code) => { if (code) fail(new Error('ffmpeg exited with ' + code)); ok(why ? null : { q, data: clearBackground(fs.readFileSync(file)) }); });
  })));
  if (why) throw why;
  const best = made.find((m) => m.data.length <= max * 1024) || made.at(-1);
  return { ...best, kb: best.data.length / 1024, fits: best.data.length <= max * 1024 };
}

// ---- pictures for people -----------------------------------------------------
const split = (b, size) => { const F = size * size * 4; return Array.from({ length: b.length / F }, (_, i) => b.subarray(i * F, (i + 1) * F)); };
/** frames (straight alpha) side by side, one row per backdrop, scaled to px */
function sheet(frames, size, px, file, rows = BACKDROPS, tile = `${frames.length}x${BACKDROPS.length}`, zoom = 1) {
  const out = Buffer.alloc(size * size * 3 * frames.length * rows.length);
  let o = 0;
  for (const bg of rows) for (const f of frames) for (let i = 0; i < f.length; i += 4) { const a = f[i + 3] / 255; for (let c = 0; c < 3; c++) out[o++] = f[i + c] * a + bg[c] * (1 - a); }
  ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${size}x${size}`, '-i', '-', '-vf', `scale=${px}:${px}:flags=area,tile=${tile}:padding=6:margin=6:color=0x8a8d93${zoom > 1 ? `,scale=iw*${zoom}:ih*${zoom}:flags=neighbor` : ''}`, '-frames:v', '1', file], out);
  console.log('  ' + file);
}

function measure(frames, S) {
  const k = 512 / S, boxes = frames.map((f) => {
    const b = { x0: S, y0: S, x1: -1, y1: -1, edge: false };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = f[(y * S + x) * 4 + 3];
      if (a > 110) { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); }
      if (a > 40 && (!x || !y || x === S - 1 || y === S - 1)) b.edge = true;
    }
    return b;
  });
  const say = (b) => `left ${Math.round(b.x0 * k)}, top ${Math.round(b.y0 * k)}, right ${Math.round((S - 1 - b.x1) * k)}, bottom ${Math.round((S - 1 - b.y1) * k)} px free`;
  console.log('  first frame: ' + say(boxes[0]));
  console.log('  all frames:  ' + say(boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }))));
  const cut = boxes.flatMap((b, i) => (b.edge ? [i] : []));
  console.log(cut.length ? '  touches the frame edge in frames ' + cut.join(', ') : '  nothing touches the frame edge');
  const step = frames.map((f, i) => { const g = frames[(i + 1) % frames.length]; let s = 0; for (let j = 0; j < f.length; j += 4) { const a = f[j + 3] / 255, b = g[j + 3] / 255; for (let c = 0; c < 3; c++) s += Math.abs(f[j + c] * a - g[j + c] * b); s += Math.abs(f[j + 3] - g[j + 3]); } return s / f.length; });
  const n = step.length, near = (step[n - 3] + step[n - 2] + step[0] + step[1]) / 4;
  console.log(`  seam: the step from the last frame to the first changes ${step[n - 1].toFixed(2)}, its neighbours ${near.toFixed(2)}${step[n - 1] > near * 1.9 + 0.4 ? '  <- LOOKS LIKE A JUMP' : ''}`);
}

// ---- the browser ---------------------------------------------------------------
class Page {
  constructor(work) { this.work = work; this.id = 0; this.waiting = new Map(); }

  async open() {
    this.profile = path.join(this.work, 'edge');
    const tmp = path.join(this.work, 'tmp');
    fs.mkdirSync(this.profile); fs.mkdirSync(tmp);
    this.edge = spawn(EDGE, ['--headless=new', '--use-angle=vulkan', '--disable-gpu-compositing', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-gpu-watchdog',
      '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update',
      '--allow-file-access-from-files', '--force-device-scale-factor=1', '--force-color-profile=srgb', '--remote-debugging-pipe', '--user-data-dir=' + this.profile, 'about:blank'],
    { env: { ...process.env, TEMP: tmp, TMP: tmp, __COMPAT_LAYER: undefined }, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true }); // with a compat layer set, Edge starts itself a second time and that copy has no pipe
    // DevTools over a pipe (3 = to Edge, 4 = from Edge, messages end with a zero byte), not over a port: when this script
    // ends in any way, also by a hard kill, the pipe breaks and Edge closes itself. No hidden browser is ever left behind.
    const gone = (why) => { this.lost = why; for (const w of this.waiting.values()) { clearTimeout(w.timer); w.no(new Error(why)); } this.waiting.clear(); };
    this.edge.on('error', (e) => gone('Edge did not start: ' + e.message));
    const [to, from] = this.edge.stdio.slice(3); let part = [];
    to.on('error', () => gone('Edge closed')); from.on('error', () => gone('Edge closed')); from.on('close', () => gone('Edge closed'));
    from.on('data', (d) => { for (let i; (i = d.indexOf(0)) >= 0; d = d.subarray(i + 1)) { const m = JSON.parse(Buffer.concat([...part, d.subarray(0, i)]).toString('utf8')), w = this.waiting.get(m.id); part = []; if (!w) continue;
      this.waiting.delete(m.id); clearTimeout(w.timer); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); } if (d.length) part.push(d); });
    const page = (await this.send('Target.getTargets', {}, 60000)).targetInfos.find((t) => t.type === 'page') || await this.send('Target.createTarget', { url: 'about:blank' });
    this.session = (await this.send('Target.attachToTarget', { targetId: page.targetId, flatten: true })).sessionId;
    await this.send('Page.enable'); await this.send('Runtime.enable');
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.ERRORS=[];addEventListener('error',e=>ERRORS.push(String(e.message||e)+' @'+(e.filename||'').split('/').pop()+':'+e.lineno));addEventListener('unhandledrejection',e=>ERRORS.push(String(e.reason&&e.reason.stack||e.reason)));" });
  }

  send(method, params = {}, ms = 300000) {
    const id = ++this.id;
    return new Promise((ok, no) => {
      if (this.lost) return no(new Error(this.lost));
      const timer = setTimeout(() => { this.waiting.delete(id); no(new Error(method + ' timed out')); }, ms);
      this.waiting.set(id, { ok, no, timer });
      this.edge.stdio[3].write(JSON.stringify({ id, method, params, ...(this.session && { sessionId: this.session }) }) + '\0');
    });
  }

  async eval(expression, ms) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms);
    if (r.exceptionDetails) throw new Error('page: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  }

  /** loads a scene; returns { frames, fps } */
  async scene(name, spp, sub, extra = '') {
    await this.send('Page.navigate', { url: pathToFileURL(path.join(HERE, 'index.html')).href + `?scene=${name}&spp=${spp}&sub=${sub}${extra}` });
    for (const t0 = Date.now(), end = t0 + 120000; Date.now() < end;) {
      const s = await this.eval('({ready: !!window.READY && !!window.THE_SCENE && THE_SCENE.name, errors: window.ERRORS || []})', end - Date.now()).catch(() => ({ errors: [] })); // the page is just changing
      if (this.lost) throw new Error(this.lost);
      if (s.ready && s.ready !== name && Date.now() > t0 + 5000) throw new Error(`${name}: the scene in this file calls itself "${s.ready}"`);
      if (s.errors.length) throw new Error(name + ': ' + s.errors.join(' | '));
      if (s.ready === name) return this.eval('({frames: SAMPLE.frames, fps: SAMPLE.fps})');
      await sleep(100);
    }
    throw new Error(name + ': the page never became ready');
  }

  async frame(i, size) {
    return Buffer.from(await this.eval(`(async()=>{const a=await SAMPLE.rgba(${i},${size});let s='';for(let k=0;k<a.length;k+=32768)s+=String.fromCharCode.apply(null,a.subarray(k,k+32768));return btoa(s)})()`), 'base64');
  }

  async close() {
    if (!this.edge) return;
    this.session = null;
    try { await this.send('Browser.close', {}, 3000); } catch { /* already gone */ }
    for (let i = 0; i < 20 && this.edge.exitCode == null; i++) await sleep(100);
    const left = spawnSync(path.join(SYS32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
      "$p=$env:NG_P; Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($p.ToLower()) } | ForEach-Object { $_.ProcessId }"],
    { env: { ...process.env, NG_P: this.profile }, windowsHide: true, encoding: 'utf8', timeout: 20000 });
    for (const pid of String(left.stdout || '').split(/\r?\n/).map(Number).filter((n) => n > 0)) spawnSync(path.join(SYS32, 'taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  }
}

// ---- main --------------------------------------------------------------------
const MARK = '.nightglass-discord-art'; // lies in every work folder: only a real folder that holds it is ever removed
for (const d of fs.readdirSync(os.tmpdir())) { // what a killed render left behind, once it is old enough to be sure
  if (!/^nightglass-art-[A-Za-z0-9]{6}$/.test(d)) continue;
  const f = path.join(os.tmpdir(), d); try { const st = fs.lstatSync(f); if (st.isDirectory() && fs.existsSync(path.join(f, MARK)) && Date.now() - st.mtimeMs > 6 * 36e5) fs.rmSync(f, { recursive: true, force: true }); } catch { /* in use */ }
}
const look = opts.peek || opts.film || opts.measure || opts.check;
const out = path.resolve(opts.out || (look ? path.join(os.tmpdir(), 'nightglass-art') : path.join(HERE, '..', '..', '.github', 'assets', 'discord', 'festive')));
for (const d of [out, opts.sheets]) if (d) try { fs.mkdirSync(d, { recursive: true }); } catch (e) { stop(`cannot use the folder ${d}: ${e.message}`); }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nightglass-art-')), page = new Page(work); fs.writeFileSync(path.join(work, MARK), '');
try {
  await page.open();
  for (const name of scenes) {
    const t0 = Date.now(), { frames, fps } = await page.scene(name, opts.spp || (opts.peek ? 192 : opts.film ? 40 : opts.measure ? 24 : 160), opts.measure ? 1 : 2, opts.check ? '&check=1' : '');
    const wanted = opts.peek ? opts.peek.split(',').map(Number) : [];
    if (wanted.some((i) => i >= frames)) throw new Error(`${name} has the frames 0 to ${frames - 1}`);
    const every = async (size) => { const list = []; for (let i = 0; i < frames; i++) list.push(await page.frame(i, size)); return list; };
    console.log(`${name}: ${frames} frames at ${fps.toFixed(1)} fps`);
    if (opts.check) {
      const sum = { inside: 0, jumped: 0, missed: 0 }, bad = [];
      for (let i = 0; i < frames; i++) { const c = await page.eval(`SAMPLE.check(${i})`); for (const k of Object.keys(sum)) sum[k] += c[k]; if (c.inside) bad.push({ i, ...c }); }
      console.log(`  inside a shape ${sum.inside} px, jumped over a surface ${sum.jumped}, missed one ${sum.missed} (all frames together)`);
      if (!bad.length) continue;
      process.exitCode = 1; bad.sort((a, b) => b.inside - a.inside);
      for (const b of bad.slice(0, 5)) console.log(`  frame ${b.i}: ${b.inside} px inside, around ${b.at}`);
      sheet(await Promise.all(bad.slice(0, 8).map((b) => page.frame(b.i, 512))), 512, 360, path.join(out, `${name}-check.png`), [BACKDROPS[0]], `${Math.min(4, bad.length)}x${Math.ceil(Math.min(8, bad.length) / 4)}`);
      continue;
    }
    for (const i of wanted) sheet([await page.frame(i, 512)], 512, 512, path.join(out, `${name}-peek${i}.png`), BACKDROPS, '2x2');
    if (opts.film) sheet(await every(256), 256, 224, path.join(out, `${name}-film.png`), [BACKDROPS[0]], `8x${Math.ceil(frames / 8)}`);
    if (opts.measure) measure(await every(160), 160);
    if (look) continue;
    for (const size of [512, 160]) {
      const raw = Buffer.concat(await every(size)), e = await encode(raw, size, fps, work), file = path.join(out, size === 512 ? `${name}-512.webp` : `${name}.webp`), c = checkWebp(e.data, { size, ms: frames * 1000 / fps });
      if (!e.fits) c.problems.unshift(`${e.kb.toFixed(0)} KB is too big`);
      if (c.problems.length) { process.exitCode = 1; console.log(`  ${path.basename(file)}: NOT WRITTEN, ${c.problems.join('; ')}`); continue; }
      fs.writeFileSync(file, e.data);
      console.log(`  ${path.basename(file)}: ${e.kb.toFixed(0)} KB, quality ${e.q}, ${c.frames} frames, file check ok`);
      if (size === 512 && opts.sheets) {
        const shown = split(ffmpeg(['-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']), 512), pick = Array.from({ length: 10 }, (_, k) => shown[Math.floor(k * shown.length / 10)]);
        sheet(pick, 512, 80, path.join(opts.sheets, `${name}-sheet80.png`), BACKDROPS, '10x4', 2);
        sheet(pick.filter((_, i) => i % 2 === 0), 512, 300, path.join(opts.sheets, `${name}-sheet512.png`), BACKDROPS, '5x4');
      }
    }
    console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
} catch (e) {
  console.error('FAILED: ' + e.message);
  process.exitCode = 1;
} finally {
  await page.close();
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
}
