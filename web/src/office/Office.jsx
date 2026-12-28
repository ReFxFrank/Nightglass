// =============================================================================
// office/Office.jsx — #office: the live agents as a place to look around in.
// The page is plain HTML around one canvas (world.js): the list, the panel for a
// chosen agent, the keys. Everything the office shows is also in the list, and
// the Agents page has it without any 3D. Loaded only when opened.
//   Names: the canvas is hidden, not just redrawn, whenever the names on it may
//   no longer be shown (useAgents.js, veil), and redrawn before it comes back.
// =============================================================================
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BP, BRAND, applyGraphicsMode, clockTime, effectiveLite, readGraphicsMode, useMedia, useTheme } from '../lib.js';
import { Badge, Btn, IconBtn, Seg, Sheet, Switch, cx } from '../ui.jsx';
import { Icon, Wordmark } from '../icons.jsx';
import { useAgents } from '../agents/useAgents.js';
import { agentHeading, agentTime, countStates, headline, screenText, shortDur, stateWord } from '../agents/model.js';
import { AgentCard, LateBar, STATE_ICON, SafeQuestion, SafeSwitch, Whole, gate, lower, useSafe } from '../agents/parts.jsx';
import { roomKey } from './plan.js';
import { World } from './world.js';

const TITLE = 'Agent Office';
const STILL_KEY = 'pulse-office-still';
const readStill = () => { try { return localStorage.getItem(STILL_KEY) === '1'; } catch (_) { return false; } };
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract']);
const PAGE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']);

export default function Office() {
  const [mode] = useState(() => { const m = readGraphicsMode(); applyGraphicsMode(m); return m; }); // before the first paint
  const theme = useTheme();
  const live = useAgents();
  const { data, places, ready, late, at, now, error, veil } = live;
  const names = useSafe(live);
  const small = useMedia(BP.md), calm = useMedia('(prefers-reduced-motion: reduce)');
  const [paused, setPaused] = useState(readStill);
  const [view, setView] = useState('overview');
  const [picked, setPicked] = useState(null);
  const [aimed, setAimed] = useState(null);
  const [mouse, setMouse] = useState(false); // the mouse is held for looking around
  const [list, setList] = useState({ overview: true, walk: false }), // open in each view
     [sheet, setSheet] = useState(false), [help, setHelp] = useState(false);
  const [more, setMore] = useState(false); // the command and reply, where those are on
  const [gl, setGl] = useState('ok'); // ok | none | lost
  const world = useRef(null), panel = useRef(null), from = useRef(null), helpBtn = useRef(null);
  const lite = effectiveLite(mode), still = lite || calm || paused;
  const agents = useMemo(() => (places || []).map((p) => p.agent), [places]);
  const n = countStates(places || []);
  const waiting = late ? 0 : n.waiting;
  const queue = late ? [] : agents.filter((a) => a.state === 'waiting');
  const agent = agents.find((a) => a.id === picked) || null;
  const whole = gate(live, () => names.save({ enabled: true }));
  const listed = list[view], wide = !small && listed;
  const seen = late ? `Last seen: ${lower(headline(n))}` : headline(n);
  const sheetOpen = small && sheet && !whole && gl === 'ok';
  // The button that was pressed is gone afterwards: its opposite gets the keyboard.
  const showList = (on) => {
    setList((l) => ({ ...l, [view]: on }));
    requestAnimationFrame(() => { const el = document.querySelector(on ? '.of-dir header .btn' : '.of-open'); if (el) el.focus({ preventScroll: true }); });
  };

  useEffect(() => { document.title = (waiting ? `(${waiting}) ` : '') + TITLE + ' — ' + BRAND; }, [waiting]);
  useEffect(() => { if (picked && ready && !agent) setPicked(null); }, [picked, ready, agent]); // its session ended
  useEffect(() => { if (sheet && !sheetOpen) setSheet(false); }, [sheet, sheetOpen]);

  const go = useCallback((id, back) => {
    if (!back || !panel.current || !panel.current.contains(back)) from.current = back || null; // from inside the panel: still where it was opened
    setPicked(id); setSheet(false); setHelp(false);
    if (world.current) world.current.visit(id);
    if (back) requestAnimationFrame(() => panel.current && panel.current.focus());
  }, []);
  const close = () => {
    setPicked(null);
    if (world.current) world.current.visit(null);
    const el = from.current && document.contains(from.current) ? from.current : world.current && world.current.canvas;
    if (el) el.focus({ preventScroll: true });
  };
  const next = (back) => {
    if (!queue.length) return;
    const i = queue.findIndex((a) => a.id === picked);
    go(queue[(i + 1) % queue.length].id, back);
  };
  const change = (v) => { setView(v); if (world.current) world.current.setView(v); };
  const drawn = (s) => { setGl(s); if (s !== 'ok') { setPicked(null); setHelp(false); setSheet(false); } };
  const closeHelp = () => { setHelp(false); if (helpBtn.current) helpBtn.current.focus(); };
  const home = () => { setPicked(null); if (world.current) world.current.home(); };

  // The keyboard, wherever it is on the page, except in a control that uses the key.
  const act = useRef(null);
  act.current = (e, down) => {
    const w = world.current, el = document.activeElement, free = !el || el === document.body || (w && el === w.canvas);
    if (!down) { if (w) w.key(e.code, false); return; }
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || sheetOpen || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (help) closeHelp(); else if (picked) close();
      else if (view === 'walk' && w) change('overview'); else window.location.hash = '#agents';
      return;
    }
    if (!w || whole) return;
    if (MOVE_KEYS.has(e.code) || (free && PAGE_KEYS.has(e.code))) { if (free) e.preventDefault(); w.key(e.code, true); return; }
    if (e.repeat) return;
    if (e.code === 'KeyN') next(free ? null : el);
    else if (e.code === 'KeyV') change(view === 'walk' ? 'overview' : 'walk');
    else if (e.code === 'KeyO' || (free && e.code === 'Home')) home();
    else if (e.key === '?') setHelp((h) => !h);
    else if (free && e.key === 'Enter' && aimed) { w.unlock(); go(aimed); }
  };
  useEffect(() => {
    const d = (e) => act.current(e, true), u = (e) => act.current(e, false);
    window.addEventListener('keydown', d); window.addEventListener('keyup', u);
    return () => { window.removeEventListener('keydown', d); window.removeEventListener('keyup', u); };
  }, []);

  const directory = <Directory places={places || []} picked={picked} now={now} veil={veil} onPick={go} />;
  return (
    <div className="office">
      <header className="ag-top of-top">
        <a className="btn icon" href="#agents" aria-label="Back to Agents" title="Back to Agents"><Icon name="left" size={14} /></a>
        <span className="ag-wm"><Wordmark label={BRAND} cap={10.5} /></span>
        <span className="vsep ag-wm" aria-hidden="true" />
        <h1>{TITLE}</h1>
        <Badge className="ag-exp">Experimental</Badge>
        <span className="tb-sp" />
        {data && data.enabled ? <SafeSwitch names={names} /> : null}
        <IconBtn icon={theme.effective === 'dark' ? 'moon' : 'sun'} label={`Switch to ${theme.effective === 'dark' ? 'light' : 'dark'}`}
          onClick={() => theme.set(theme.effective === 'dark' ? 'light' : 'dark')} />
      </header>
      {names.ask || names.fail || (ready && late && !veil) ? (
        <div className="of-bars"><SafeQuestion names={names} />{ready && late && !veil ? <LateBar error={error} at={at} /> : null}</div>
      ) : null}

      <main className="of-main">
        {gl !== 'ok' ? (
          <div className="of-whole">
            <Whole icon="office" title={gl === 'none' ? 'This browser can’t draw the office' : 'The office stopped drawing'}
              action={<span className="ag-ask">{gl === 'lost' ? <Btn onClick={() => setGl('ok')}>Try again</Btn> : null}<Btn variant="primary" href="#agents" icon="agents">Open Agents</Btn></span>}>
              {gl === 'none' ? 'It needs WebGL, which is missing or turned off here.' : 'The graphics card took its memory back, which can happen when a driver restarts or a game needs it.'}
              {' '}Agents shows the same agents without it.
            </Whole>
          </div>
        ) : data && data.enabled && !live.blocked ? (
          <Stage world={world} agents={agents} ready={ready} hidden={!ready || veil} late={late} now={now} still={still} theme={theme.effective} safe={names.safe}
            insets={{ l: wide ? 300 : 0, r: agent && !small ? 392 : 0, t: 8, b: small && agent ? 300 : 64 }}
            onPick={go} onAim={setAimed} onView={setView} onLocked={setMouse} onGl={drawn} />
        ) : null}
        {whole ? <div className="of-whole">{whole}</div> : gl === 'ok' ? (
          <>
            {!agents.length ? (
              <div className="of-empty panel"><b>{data.complete ? 'Nobody is in' : 'Looking for live agents…'}</b>
                <span>Start a Claude Code, Codex or Antigravity session on this PC and it takes a desk here.</span></div>
            ) : null}
            {!small && agents.length ? (listed ? (
              <section className="of-dir panel" aria-label="Agents in the office">
                <header>
                  <h2 className={cx(waiting > 0 && 'warn')}>{seen}</h2>
                  <IconBtn icon="left" size="sm" variant="ghost" label="Hide the list" onClick={() => showList(false)} />
                </header>
                {directory}
              </section>
            ) : <Btn className="of-open" icon="list" onClick={() => showList(true)}>{seen}</Btn>) : null}
            {agent ? (
              <section className={cx('of-focus panel', veil && 'veil')} aria-label="The chosen agent" ref={panel} tabIndex={-1}>
                <ul className="ag-list det"><AgentCard a={agent} now={now} late={late} open={more} onToggle={() => setMore((m) => !m)} /></ul>
                <div className="of-acts">
                  {queue.some((a) => a.id !== agent.id) ? <Btn size="sm" icon="hand" onClick={(e) => next(e.currentTarget)}>Next waiting</Btn> : null}
                  {view === 'overview' ? <Btn size="sm" variant="ghost" onClick={() => { change('walk'); }}>Walk there</Btn> : null}
                  <span className="tb-sp" />
                  <IconBtn icon="close" size="sm" variant="ghost" label="Close" onClick={close} />
                </div>
              </section>
            ) : null}
            {mouse ? <span className="of-cross" aria-hidden="true" /> : null}
            {agents.length ? (
              <div className="of-bar">
                {small ? <Btn icon="list" onClick={() => setSheet(true)}>{n.total}<span className="sr"> agents, show the list</span></Btn> : null}
                <Btn icon="hand" className={cx(waiting > 0 && 'of-wait')} disabled={!waiting} onClick={(e) => next(e.currentTarget)} title="Next waiting (N)">
                  {waiting ? <>{waiting}<span className="of-w"> waiting</span></> : late ? 'Waiting' : small ? 'None' : 'Nobody waiting'}
                </Btn>
                <Seg label="View" value={view} onChange={(v) => { change(v); if (world.current) world.current.canvas.focus({ preventScroll: true }); }} options={[{ value: 'overview', label: 'Overview', title: 'Overview (V)' }, { value: 'walk', label: 'Walk', title: 'Walk (V)' }]} />
                {small ? null : <span className="of-hint hint">{mouse ? (aimed ? 'Click to open this desk · Esc frees the mouse' : 'WASD to walk · Esc frees the mouse')
                  : view === 'walk' ? (aimed ? 'Enter opens this desk · Esc for the overview' : 'WASD or arrows to walk · click to look with the mouse') : 'Drag to turn · wheel to zoom · click a desk'}</span>}
                <IconBtn ref={helpBtn} icon="info" label="Keys and movement" aria-expanded={help} onClick={() => setHelp((h) => !h)} />
              </div>
            ) : null}
            {help ? <Help still={still} fixed={lite || calm} paused={paused} lite={lite} onPause={(p) => { setPaused(p); try { localStorage.setItem(STILL_KEY, p ? '1' : '0'); } catch (_) { /* for this tab only */ } }} onClose={closeHelp} /> : null}
            <Sheet open={sheetOpen} onClose={() => setSheet(false)} title="Agents in the office">{directory}</Sheet>
          </>
        ) : null}
        <div className="sr" role="status" aria-live="polite">{!whole && !late ? (n.waiting ? headline(n) : 'No agent is waiting on you') : ''}</div>
      </main>
    </div>
  );
}

// The canvas. It lives as long as this component: closing the office, turning
// Agents off or losing the graphics card gives everything back.
function Stage({ world, agents, ready, hidden, late, now, still, theme, safe, insets, onPick, onAim, onView, onLocked, onGl }) {
  const host = useRef(null), on = useRef(null);
  on.current = { onPick, onAim, onView, onLocked, onGl };
  useLayoutEffect(() => {
    let w;
    try {
      w = world.current = new World(host.current, {
        pick: (id) => on.current.onPick(id), hover: () => {}, aim: (id) => on.current.onAim(id), view: (v) => on.current.onView(v),
        locked: (l) => on.current.onLocked(l), lost: () => on.current.onGl('lost'),
      }, { still, insets });
    } catch (_) { onGl('none'); return undefined; }
    return () => { world.current = null; w.dispose(); on.current.onView('overview'); on.current.onLocked(false); on.current.onAim(null); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Hidden for as long as the tab is, and drawn again before it comes back.
  const [away, setAway] = useState(() => document.hidden);
  useEffect(() => { const f = () => setAway(document.hidden); f(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const off = hidden || away;
  const first = useRef(true);
  useLayoutEffect(() => { if (first.current) first.current = false; else if (world.current) world.current.setTheme(); }, [theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (world.current) world.current.setStill(still); }, [still]); // eslint-disable-line react-hooks/exhaustive-deps
  const { l, r, t, b } = insets;
  useLayoutEffect(() => { if (world.current) world.current.setInsets({ l, r, t, b }); }, [l, r, t, b]); // eslint-disable-line react-hooks/exhaustive-deps

  // Whatever the office shows, as one string: it is touched only when that changes.
  const shown = useMemo(() => {
    const rooms = new Map();
    const rows = agents.map((a) => {
      const key = roomKey(a), room = rooms.get(key) || { name: a.project ? a.project.name : 'No project', count: 0, waits: 0 };
      room.count++; if (a.state === 'waiting' && !late) room.waits++;
      rooms.set(key, room);
      return { id: a.id, state: a.state, helpers: a.subagents || 0, screen: screenText(a, now, late) };
    });
    return { rows, rooms: new Map(Array.from(rooms, ([k, v]) => [k, { name: v.name, waiting: v.waits > 0, note: v.waits ? v.waits + ' waiting' : v.count + (v.count === 1 ? ' agent' : ' agents') }])) };
  }, [agents, now, late]);
  const sig = ready ? JSON.stringify([shown.rows, Array.from(shown.rooms), agents.map(roomKey)]) : null;
  useLayoutEffect(() => {
    if (!world.current || off || !ready) return;
    world.current.show(agents, shown.rows, shown.rooms);
    world.current.now(); // the new names are in place before anybody can see the canvas
  }, [sig, off, safe]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={host} className={cx('of-stage', off && 'veiled')} />;
}

const GROUPS = [['waiting', 'Waiting on you', ['waiting']], ['busy', 'At work', ['working', 'thinking']], ['idle', 'Idle', ['idle']]];
function Directory({ places, picked, now, veil, onPick }) {
  return (
    <div className={cx('of-list', veil && 'veil')}>
      {GROUPS.map(([id, title, slots]) => {
        const rows = places.filter((p) => slots.includes(p.slot));
        return rows.length ? (
          <section key={id} aria-label={title}>
            <h3>{title}<span>{rows.length}</span></h3>
            <ul>
              {rows.map(({ agent: a }) => {
                const time = agentTime(a, now), name = agentHeading(a), sub = [a.title && a.title !== name ? a.title : null, a.shortId].filter(Boolean)[0];
                return (
                  <li key={a.id}>
                    <button type="button" className={cx('of-row', a.state)} aria-pressed={picked === a.id} onClick={(e) => onPick(a.id, e.currentTarget)}>
                      <span className="of-ic" aria-hidden="true"><Icon name={STATE_ICON[a.state] || 'rest'} size={16} /></span>
                      <span className="of-n"><b title={name}>{name}</b>{sub ? <span title={sub}>{sub}</span> : null}</span>
                      <span className="of-s"><b>{a.state === 'waiting' ? 'Waiting' : stateWord(a)}</b>{time ? <span>{shortDur(time.ms)}</span> : null}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null;
      })}
    </div>
  );
}

const KEYS = [
  ['N', 'Go to the next waiting agent'], ['V', 'Overview or walk'], ['O', 'The whole office'], ['W A S D', 'Move, Shift to go faster'], ['Q E', 'Turn'],
  ['+ −', 'Zoom the overview'], ['Arrows', 'Move, or turn while walking'], ['Enter', 'Open the desk in front of you'], ['Esc', 'One step back, and out in the end'],
];
function Help({ fixed, paused, lite, onPause, onClose }) {
  return (
    <section className="of-help panel" aria-label="Keys and movement">
      <header><h2>Keys and movement</h2><IconBtn icon="close" size="sm" variant="ghost" label="Close" onClick={onClose} /></header>
      <dl>{KEYS.map(([k, what]) => <div key={k}><dt>{k}</dt><dd>{what}</dd></div>)}</dl>
      <label className="of-still"><span><b>Small movements</b>
        <span className="hint">{fixed ? (lite ? 'Off: graphics are set to Lite, or there is no graphics card to draw with.' : 'Off: your system asks for reduced motion.') : 'Typing, raised hands. They stop while this tab is hidden.'}</span></span>
        <Switch checked={!fixed && !paused} disabled={fixed} onChange={(on) => onPause(!on)} label="Small movements" /></label>
    </section>
  );
}
