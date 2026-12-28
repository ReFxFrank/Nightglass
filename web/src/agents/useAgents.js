// =============================================================================
// agents/useAgents.js — GET /api/agents, polled for the Agents views. One
// request at a time, a time limit on each, slower while the tab is hidden.
//   data     the last good payload (settings, currency, complete), or null
//   places   its agents in a steady order (model.js), [{ agent, slot, … }]
//   now      the server's clock, kept at the last answer while that is `late`
//   late     the last good answer is too old to call this live
//   error    why the last request failed | null
//   blocked  this device may not see it (a phone)
//   veil     the names on screen may be older than a Stream-safe switch made in
//            another window: don't show them until the next answer
//   set(patch)  saves settings; the names on screen go at once and come back
//               only with an answer given under the new settings
// =============================================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { AGENTS_CHANNEL, agentsSaving, saveAgents, setDisplayCurrency, useTick } from '../lib.js';
import { mergeAgents, orderAgents } from './model.js';

const POLL_MS = 1500, HIDDEN_MS = 5000, LIMIT_MS = 8000, LATE_MS = 7000;
// Browsers run a hidden tab's timers as rarely as once a minute.
const HIDDEN_LATE_MS = 130000;
// Another window is switching Stream-safe on: how long to wait for it to finish.
const VEIL_MS = 10000;
const EMPTY = { data: null, map: null, at: 0, skew: 0, error: null, blocked: false, veil: false };

// alwaysSafe: ask for neutral names whatever the setting is (the view for OBS).
export function useAgents(alwaysSafe = false) {
  const [s, setS] = useState(EMPTY);
  const gen = useRef(0); // answers asked for before a settings change don't count
  const kick = useRef(() => {});
  const woke = useRef(0);
  useTick(1000);

  useEffect(() => {
    let alive = true, timer = 0, busy = false, done = false, ctl = null;
    const switching = new Map(); // Stream-safe being switched on in a window: id → until when we wait for it
    async function poll() {
      clearTimeout(timer);
      if (busy || done || !alive) return;
      if (agentsSaving()) { timer = setTimeout(poll, 200); return; } // the answer would be under the old settings
      busy = true;
      const mine = gen.current, asked = Date.now(), my = ctl = new AbortController();
      const limit = setTimeout(() => my.abort(), LIMIT_MS);
      try {
        const r = await fetch(alwaysSafe ? '/api/agents?safe=1' : '/api/agents', { cache: 'no-store', signal: my.signal });
        if (r.status === 401) { window.location.reload(); return; } // a phone's pairing ended
        if (r.status === 403) { done = true; if (alive) setS({ ...EMPTY, blocked: true }); return; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const data = await r.json();
        if (!data || !Array.isArray(data.agents)) throw new Error('unexpected answer');
        if (alwaysSafe && data.enabled && data.streamSafe !== true) throw new Error('this version can’t hide names'); // never show it
        if (!alive || mine !== gen.current) return;
        setDisplayCurrency(data.currency);
        setS((cur) => ({
          data, map: mergeAgents(cur.map && cur.data && cur.data.streamSafe === data.streamSafe ? cur.map : null, data.agents, data.now),
          at: Date.now(), skew: data.now - Date.now(), error: null, blocked: false,
          veil: !data.streamSafe && (document.hidden || Array.from(switching.values()).some((until) => asked < until)),
        }));
      } catch (e) {
        if (alive && mine === gen.current) setS((cur) => ({ ...cur, error: e.name === 'AbortError' ? 'no answer' : String(e.message || e) }));
      } finally {
        clearTimeout(limit);
        busy = false;
        if (alive && !done) timer = setTimeout(poll, mine !== gen.current ? 0 : document.hidden ? HIDDEN_MS : POLL_MS);
      }
    }
    // Whatever is on its way was asked under older settings: ask again now.
    const again = () => { gen.current++; if (ctl) ctl.abort(); poll(); };
    const veil = () => setS((cur) => (cur.veil || !cur.data || cur.data.streamSafe ? cur : { ...cur, veil: true }));
    // Hidden, this window can miss the switch, so it is veiled before it goes.
    const seen = () => { if (document.hidden) veil(); else { woke.current = Date.now(); again(); } };
    kick.current = poll;
    document.addEventListener('visibilitychange', seen);
    let bus = null;
    try {
      bus = new BroadcastChannel(AGENTS_CHANNEL);
      bus.onmessage = (e) => {
        if (e.data.safe) { switching.set(e.data.safe, Date.now() + VEIL_MS); veil(); } else switching.delete(e.data.done);
        again();
      };
    } catch (_) { /* no channel: the next poll brings it */ }
    poll();
    return () => { alive = false; clearTimeout(timer); if (bus) bus.close(); document.removeEventListener('visibilitychange', seen); };
  }, [alwaysSafe]);

  const set = useCallback(async (patch) => {
    gen.current++;
    let was = false;
    if ('streamSafe' in patch || 'detail' in patch) setS((cur) => { was = !!(cur.data && cur.data.streamSafe); return { ...cur, data: cur.data && { ...cur.data, ...(patch.streamSafe ? { streamSafe: true } : {}), agents: [] }, map: null, veil: false }; });
    try { return await saveAgents(patch); } catch (e) {
      setS((cur) => ({ ...cur, data: cur.data && { ...cur.data, streamSafe: was || (!('streamSafe' in patch) && cur.data.streamSafe) } })); // the switch says what is so
      throw e;
    } finally { gen.current++; kick.current(); }
  }, []);

  const late = s.at > 0 && Date.now() - Math.max(s.at, woke.current) > (document.hidden ? HIDDEN_LATE_MS : LATE_MS);
  return {
    data: s.data, places: s.map ? orderAgents(s.map) : null, ready: !!s.map, late, at: s.at,
    now: (late ? s.at : Date.now()) + s.skew, error: s.error, blocked: s.blocked, veil: s.veil, set,
  };
}
