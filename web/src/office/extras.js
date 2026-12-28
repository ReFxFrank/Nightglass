// =============================================================================
// office/extras.js — the office's extras that have no picture of their own: the
// tone for a waiting agent, and the figures for the wall display. React hooks;
// nothing here loads a file or asks anything but this PC's own server.
// =============================================================================
import { useEffect, useRef, useState } from 'react';
import { money, setDisplayCurrency } from '../lib.js';

// ---- the tone -------------------------------------------------------------------
const APART_MS = 3000; // several agents at once: one tone
let audio = null, sleep = 0;
// Browsers allow sound only after a click or a key press on the page.
function wake() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return Promise.resolve(false);
  if (!audio) audio = new Ctx();
  return audio.resume().then(() => true, () => false);
}
// Two soft notes, then the audio device is let go: an open one costs power.
export async function chime() {
  if (!(await wake()) || !audio) return;
  const t = audio.currentTime + 0.02;
  [[587.33, 0], [880, 0.14]].forEach(([hz, at]) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = hz; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(0.07, t + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.6);
    o.start(t + at); o.stop(t + at + 0.65);
  });
  clearTimeout(sleep); sleep = setTimeout(() => { if (audio) audio.suspend(); }, 1200);
}
// Those in `now` that did not wait before. before: null at the first look, which is silent.
export const newlyWaiting = (before, now) => (before ? now.filter((id) => !before.includes(id)) : []);

// waiting: the ids that wait, or null while that isn't known (loading, no answer),
// or false while Agents is off: turned on, it starts with a new first look.
// complete: false while the server hasn't read every session yet. One it adds then
// may have waited for an hour, so the first look is the first complete one.
export function useChime(on, waiting, complete) {
  const before = useRef(null), last = useRef(0), key = waiting && waiting.join();
  useEffect(() => {
    if (!on) return undefined;
    const first = () => { off(); wake().then(() => { if (audio && Date.now() - last.current > APART_MS) audio.suspend(); }); };
    const off = () => { window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); };
    window.addEventListener('pointerdown', first); window.addEventListener('keydown', first);
    return () => { off(); clearTimeout(sleep); if (audio) audio.close().catch(() => {}); audio = null; };
  }, [on]);
  useEffect(() => {
    if (waiting === false) before.current = null;
    if (!waiting || (!before.current && !complete)) return;
    const fresh = newlyWaiting(before.current, waiting);
    before.current = complete ? waiting : Array.from(new Set([...before.current, ...waiting]));
    if (!on || !fresh.length || Date.now() - last.current < APART_MS) return;
    // Not before the first click: a page may not make a sound yet.
    if (!audio && !(navigator.userActivation && navigator.userActivation.hasBeenActive)) return;
    last.current = Date.now(); chime();
  }, [key, on, complete]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---- the wall display ---------------------------------------------------------------
const WALL_MS = 60000, OLD_MS = 5 * 60000;
// The status line's feed → what paintBoard draws, or null while there is nothing to show.
export function wallBoard(d) {
  if (!d || !d.today || typeof d.today.cost !== 'number') return null;
  setDisplayCurrency(d.currency);
  const m = d.meters || {}, at = d.trayLevels || { warn: 80, crit: 95 };
  const rows = [['Claude 5-hour', m.claudeFiveHourStale ? null : m.claudeFiveHour], ['Claude weekly', m.claudeWeekly], ['Codex weekly', m.codexWeekly]]
    .filter(([, pct]) => typeof pct === 'number' && isFinite(pct))
    .map(([label, pct]) => ({ label, pct, tone: pct >= at.crit ? 'crit' : pct >= at.warn ? 'warn' : '' }));
  return { today: money(d.today.cost), rows };
}
// Asked for once a minute, and only while somebody can see it: it is the one
// thing here that makes the server add up the usage.
export function useWall(on) {
  const [s, setS] = useState({ board: null, at: 0 });
  useEffect(() => {
    if (!on) { setS({ board: null, at: 0 }); return undefined; }
    let alive = true, timer = 0, at = 0;
    const ask = async () => {
      clearTimeout(timer);
      if (document.hidden) return;
      try {
        const r = await fetch('/api/statusline', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
        const board = r.ok ? wallBoard(await r.json()) : null;
        if (alive && board) { at = Date.now(); setS({ board, at }); }
      } catch (_) { /* the page says when the server is gone */ }
      if (!alive) return;
      if (at && Date.now() - at > OLD_MS) setS({ board: null, at: 0 });
      clearTimeout(timer); timer = setTimeout(ask, WALL_MS);
    };
    const seen = () => {
      if (document.hidden) return;
      if (at && Date.now() - at > OLD_MS) { at = 0; setS({ board: null, at: 0 }); } // not yesterday's figure as today's
      if (Date.now() - at > WALL_MS) ask(); else { clearTimeout(timer); timer = setTimeout(ask, WALL_MS); }
    };
    ask();
    document.addEventListener('visibilitychange', seen);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', seen); };
  }, [on]);
  return on ? s.board : null;
}
