// =============================================================================
// office/paint.js — the office's colours and its drawn surfaces: monitors with
// their nameplate, room signs, the window wall, the lobby mark. Every colour is
// a theme token, read when the scene is built or the theme changes.
// =============================================================================
import { CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

const NAMES = ['bg', 'rail', 'panel', 'panel-2', 'panel-3', 'line', 'line-2', 'text', 'text-2', 'text-3', 'text-4', 'accent', 'accent-hi',
  'accent-soft', 'accent-line', 'good', 'good-soft', 'warn', 'warn-soft', 'warn-line', 'crit', 'brand-ring', 'brand-point', 'brand-lens'];

// { css: name → the token as written, c: name → Color, mix(a, b, t), dark }
export function readPalette() {
  const s = getComputedStyle(document.documentElement);
  const css = {}, c = {};
  for (const n of NAMES) { css[n] = s.getPropertyValue('--' + n).trim() || '#808080'; c[n] = new Color(css[n]); }
  const hsl = {};
  return {
    css, c, dark: c.bg.getHSL(hsl).l < c.text.getHSL({}).l,
    mix: (a, b, t) => c[a].clone().lerp(c[b], t),
    cssMix: (a, b, t) => '#' + c[a].clone().lerp(c[b], t).getHexString(),
  };
}

const SANS = '"Inter Variable", "Inter", system-ui, sans-serif';
const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';
const DISPLAY = '"Space Grotesk Variable", "Space Grotesk", "Inter Variable", system-ui, sans-serif';
export function fontsReady() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all([`500 40px ${SANS}`, `600 40px ${DISPLAY}`, `500 24px ${MONO}`].map((f) => document.fonts.load(f).catch(() => {})));
}

export function canvasTexture(w, h, aniso) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w); canvas.height = Math.round(h);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter; tex.anisotropy = aniso || 1;
  return tex;
}
const pen = (tex) => {
  const g = tex.image.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, tex.image.width, tex.image.height);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.lineCap = 'round'; g.lineJoin = 'round'; g.globalAlpha = 1;
  tex.needsUpdate = true;
  return g;
};
function fit(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.measureText(text.slice(0, m).trimEnd() + '…').width <= max) lo = m; else hi = m - 1; }
  return text.slice(0, lo).trimEnd() + '…';
}
// Up to `lines` lines; a word too long for one is cut, the last line ends in "…".
function wrap(g, text, max, lines) {
  const out = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (!line || g.measureText(next).width <= max) { line = next; continue; }
    out.push(line); line = word;
  }
  out.push(line);
  if (out.length > lines) out.splice(lines - 1, out.length, out.slice(lines - 1).join(' '));
  return out.map((l) => fit(g, l, max));
}

// ---- a desk: the nameplate over the monitor, both on one texture --------------
export const DESK_TEX = { w: 768, plate: 112, screen: 428 };
// m = { name, sub, state, word, line, foot, late } — plain strings, already
// made neutral by the server while Stream-safe is on.
export function paintDesk(tex, m, p) {
  const g = pen(tex), { w, plate, screen } = DESK_TEX, c = p.css;
  const wait = m.state === 'waiting' && !m.late, idle = m.state === 'idle', busy = !idle && !wait && !m.late;
  g.fillStyle = wait ? c['warn-soft'] : p.dark ? c['panel-3'] : c.panel; g.fillRect(0, 0, w, plate);
  g.fillStyle = wait ? c.warn : c['line-2']; g.fillRect(0, plate - 5, w, 5);
  g.font = `500 32px ${MONO}`;
  const sub = m.sub ? fit(g, m.sub, w * 0.34) : '', sw = sub ? g.measureText(sub).width + 28 : 0;
  g.fillStyle = wait ? c['text-2'] : c['text-3']; g.textAlign = 'right'; g.fillText(sub, w - 30, 72); g.textAlign = 'left';
  g.font = `600 52px ${DISPLAY}`; g.fillStyle = c.text; g.fillText(fit(g, m.name, w - 60 - sw), 30, 74);

  g.save(); g.translate(0, plate); g.beginPath(); g.rect(0, 0, w, screen); g.clip();
  g.fillStyle = wait ? c['warn-soft'] : idle || m.late ? c['panel-3'] : c.panel; g.fillRect(0, 0, w, screen);
  const tone = wait ? c.warn : busy ? c.good : c['text-3'];
  g.fillStyle = tone; g.fillRect(0, 0, 18, screen);
  g.font = `600 38px ${SANS}`; g.fillText(m.word, 96, 78);
  glyph(g, m.state, 44, 65, 17);
  const big = m.line;
  if (big) {
    g.font = `600 62px ${DISPLAY}`; g.fillStyle = idle || m.late ? c['text-2'] : c.text;
    wrap(g, big, w - 84, 3).forEach((l, i) => g.fillText(l, 44, 170 + i * 72));
  } else if (m.state === 'thinking') {
    g.fillStyle = tone; [0.35, 0.6, 0.9].forEach((a, i) => { g.globalAlpha = a; g.beginPath(); g.arc(66 + i * 66, 205, 19, 0, 7); g.fill(); }); g.globalAlpha = 1;
  }
  g.font = `500 32px ${MONO}`; g.fillStyle = wait ? c['text-2'] : c['text-3']; g.fillText(fit(g, m.foot || '', w - 84), 44, screen - 32);
  g.restore();
}
function glyph(g, state, x, y, r) {
  g.save(); g.translate(x + r, y); g.strokeStyle = g.fillStyle; g.lineWidth = 6;
  g.beginPath();
  if (state === 'waiting') { g.moveTo(0, r); g.lineTo(0, -r); g.moveTo(-r * 0.75, -r * 0.2); g.lineTo(0, -r); g.lineTo(r * 0.75, -r * 0.2); g.stroke(); }
  else if (state === 'working') { g.moveTo(-r, -r * 0.7); g.lineTo(-r * 0.1, 0); g.lineTo(-r, r * 0.7); g.moveTo(r * 0.2, r * 0.75); g.lineTo(r, r * 0.75); g.stroke(); }
  else if (state === 'thinking') { for (const i of [-1, 0, 1]) { g.moveTo(i * r * 0.85 + 4, 0); g.arc(i * r * 0.85, 0, 4.5, 0, 7); } g.fill(); }
  else { g.arc(0, 0, r * 0.7, 0, 7); g.stroke(); }
  g.restore();
}

// ---- a room's sign, on transparent ground (it hangs and lies on the floor) -----
export const SIGN_PX = 170; // canvas pixels per metre
export function paintSign(tex, name, note, waiting, p) {
  const g = pen(tex), { width: w, height: h } = tex.image;
  g.font = `500 ${h * 0.27}px ${MONO}`;
  const nw = g.measureText(note).width;
  g.font = `600 ${h * 0.62}px ${DISPLAY}`; g.fillStyle = p.css.text;
  const max = w - (nw + h * 0.35 < w * 0.45 ? nw + h * 0.35 : 0), t = fit(g, name, max);
  g.fillText(t, 2, h * 0.7);
  if (max < w) {
    const x = g.measureText(t).width + h * 0.3;
    g.font = `500 ${h * 0.27}px ${MONO}`; g.fillStyle = waiting ? p.css.warn : p.css['text-3']; g.fillText(note, x, h * 0.7);
  }
}

// ---- the wall display: today's spend and the limits ------------------------------
export const BOARD = { w: 2.9, h: 2.9 * 600 / 1040, px: [1040, 600], y: 1.7 };
// b = { today, rows: [{ label, pct, tone: '' | 'warn' | 'crit' }] }
export function paintBoard(tex, b, p) {
  const g = pen(tex), { width: w, height: h } = tex.image, c = p.css, pad = 56, n = Math.min(3, b.rows.length);
  g.fillStyle = c.panel; g.fillRect(0, 0, w, h); g.strokeStyle = c['line-2']; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  const y = n ? 0 : 110;
  g.fillStyle = c['text-2']; g.font = `500 40px ${SANS}`; g.fillText('Today', pad, 92 + y);
  g.fillStyle = c.text; g.font = `600 ${n ? 138 : 170}px ${DISPLAY}`; g.fillText(fit(g, b.today, w - pad * 2), pad - 4, 226 + y * 1.3);
  const step = 104, top = h - 50 - (n - 1) * step;
  b.rows.slice(0, n).forEach((r, i) => {
    const at = top + i * step, tone = r.tone ? c[r.tone] : c['text-2'], bar = w - pad * 2;
    g.font = `500 36px ${SANS}`; g.fillStyle = c['text-2']; g.fillText(r.label, pad, at - 26);
    g.font = `500 38px ${MONO}`; g.fillStyle = r.tone ? tone : c.text; g.textAlign = 'right'; g.fillText(r.pct + '%', w - pad, at - 26); g.textAlign = 'left';
    for (let k = 0; k < 20; k++) { g.fillStyle = (k + 0.5) * 5 <= r.pct ? tone : c['panel-3']; g.fillRect(pad + k * bar / 20, at - 10, bar / 20 - 6, 16); }
  });
}

// ---- the window wall: 8 m of it, repeated around the building -------------------
export const WALL = { m: 8, h: 3.1 };
export function wallTexture(p, aniso) {
  const W = 1024, H = Math.round(W * WALL.h / WALL.m), tex = canvasTexture(W, H, aniso), g = pen(tex), u = W / WALL.m;
  tex.wrapS = RepeatWrapping;
  const wall = p.dark ? p.cssMix('panel', 'panel-3', 0.6) : p.cssMix('panel-3', 'line-2', 0.35);
  g.fillStyle = wall; g.fillRect(0, 0, W, H);
  const top = H - 2.65 * u, bottom = H - 0.75 * u;
  const sky = g.createLinearGradient(0, top, 0, bottom);
  sky.addColorStop(0, p.dark ? p.cssMix('bg', 'accent', 0.03) : p.cssMix('panel', 'accent', 0.16));
  sky.addColorStop(1, p.dark ? p.cssMix('bg', 'accent', 0.17) : p.cssMix('panel', 'accent', 0.02));
  g.fillStyle = sky; g.fillRect(0, top, W, bottom - top);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  if (p.dark) for (let i = 0; i < 90; i++) { g.globalAlpha = 0.25 + rnd() * 0.65; g.fillStyle = p.css.text; g.beginPath(); g.arc(rnd() * W, top + rnd() * rnd() * (bottom - top) * 0.85, 0.7 + rnd() * 1.1, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  // two ridges on the horizon; whole waves only, so the pattern closes
  const ridge = (y, a, f, ph, fill) => {
    g.fillStyle = fill; g.beginPath(); g.moveTo(0, bottom);
    for (let x = 0; x <= W; x += 8) { const t = (x / W) * Math.PI * 2; g.lineTo(x, y - a * (Math.sin(t * f + ph) + 0.55 * Math.sin(t * (f * 2 + 1) + ph * 2) + 0.3 * Math.sin(t * (f * 4 + 1)))); }
    g.lineTo(W, bottom); g.fill();
  };
  ridge(bottom - 0.42 * u, 0.13 * u, 1, 0.8, p.dark ? p.cssMix('bg', 'accent', 0.07) : p.cssMix('panel', 'accent', 0.2));
  ridge(bottom - 0.2 * u, 0.08 * u, 2, 2.2, p.dark ? p.cssMix('bg', 'accent', 0.03) : p.cssMix('panel', 'accent', 0.32));
  g.fillStyle = p.dark ? p.css['line-2'] : p.css['line-2'];
  g.fillRect(0, top - 3, W, 5); g.fillRect(0, bottom - 2, W, 6);
  for (let i = 0; i < 4; i++) g.fillRect(i * W / 4 - 3, top, 6, bottom - top);
  g.fillRect(W - 3, top, 3, bottom - top);
  return tex;
}

// ---- fine floor lines, 2 m a tile ----------------------------------------------
export function floorTexture(p, aniso) {
  const tex = canvasTexture(256, 256, aniso), g = pen(tex);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  g.fillStyle = p.dark ? p.cssMix('rail', 'panel-3', 0.35) : p.cssMix('rail', 'line-2', 0.25); g.fillRect(0, 0, 256, 256);
  g.fillStyle = p.dark ? p.cssMix('line', 'line-2', 0.3) : p.cssMix('line', 'line-2', 0.5); g.fillRect(0, 0, 256, 3); g.fillRect(0, 0, 3, 256);
  return tex;
}
export function glowTexture() {
  const tex = canvasTexture(128, 128), g = pen(tex), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#fff'); r.addColorStop(0.35, 'rgba(255,255,255,.72)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return tex;
}
// The logo mark (icons.jsx, the 256 px master's paths) on the lobby wall.
export function markTexture(p, aniso) {
  const tex = canvasTexture(512, 512, aniso), g = pen(tex);
  g.scale(512 / 24, 512 / 24);
  g.fillStyle = p.css['brand-lens']; g.fill(new window.Path2D('M18.713 19.412A10 10 0 1 1 21.775 14.108A3.1 3.1 0 0 0 18.713 19.412Z'));
  g.fillStyle = p.css['brand-ring'];
  g.fill(new window.Path2D('M19.63 19.924A11 11 0 1 1 22.677 14.646A3.1 3.1 0 0 0 20.797 13.903A9 9 0 1 0 18.046 18.667A3.1 3.1 0 0 0 19.63 19.924Z'));
  g.fill(new window.Path2D('M4.284 12.164A8.896 8.896 0 0 1 8.284 5.236A8.896 8.896 0 0 1 4.284 12.164Z'));
  g.fillStyle = p.css['brand-point']; g.beginPath(); g.arc(20.66, 17, 2.2, 0, 7); g.fill();
  return tex;
}
