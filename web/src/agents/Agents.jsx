// =============================================================================
// agents/Agents.jsx — #agents: every live agent on its own, those waiting on
// you first. Its own page and its own chunk (main.jsx loads it when opened); it
// polls GET /api/agents and never asks for the usage summary.
//   frame    the dashboard's rail (back + Agents) and top bar; <1024 a header
//   strip    headline + how many are in each state
//   groups   Waiting on you · At work · Idle, one card per agent
// The words and the steady order are in model.js, the polling in useAgents.js,
// what it shares with the office in parts.jsx.
// The server swaps every name in stream-safe mode; nothing here has the real
// ones, and the page title only ever holds a number.
// =============================================================================
import { useEffect, useId, useRef, useState } from 'react';
import { BRAND, applyGraphicsMode, clockTime, notifyPermission, readGraphicsMode, useTheme } from '../lib.js';
import { Badge, Btn, Empty, IconBtn, Tip, cx } from '../ui.jsx';
import { BrandMark, Icon, Wordmark } from '../icons.jsx';
import { useAgents } from './useAgents.js';
import { countStates, headline } from './model.js';
import { AgentCard, Counts, LateBar, SafeQuestion, SafeSwitch, gate, lower, useSafe } from './parts.jsx';

const GROUPS = [
  { id: 'waiting', title: 'Waiting on you', slots: ['waiting'] },
  { id: 'busy', title: 'At work', slots: ['working', 'thinking'] },
  { id: 'idle', title: 'Idle', slots: ['idle'] },
];

export default function Agents() {
  useState(() => applyGraphicsMode(readGraphicsMode())); // before the first paint
  const theme = useTheme();
  const live = useAgents();
  const { data, places, ready, late, at, now, error, veil } = live;
  const names = useSafe(live);
  const { save, safe } = names;
  // The cards opened, and the one whose button had the keyboard: kept here,
  // because a card that changes group is a new element in another list.
  const [opened, setOpened] = useState(() => new Set());
  const refocus = useRef(null);
  const headRef = useRef(null), toHead = useRef(false);
  const on = !!(data && data.enabled);
  const list = on && places ? places : [];
  const n = countStates(list);

  const waiting = late ? 0 : n.waiting; // an old count must not look live in a tab nobody has open

  useEffect(() => { document.title = (waiting ? `(${waiting}) ` : '') + 'Agents — ' + BRAND; }, [waiting]);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => { refocus.current = null; }); // after the cards had their turn
  useEffect(() => {
    if (ready && toHead.current && headRef.current) { toHead.current = false; headRef.current.focus(); }
  }, [ready, on]);

  const toggle = (id) => setOpened((cur) => { const s = new Set(cur); if (!s.delete(id)) s.add(id); return s; });

  let body = gate(live, () => { toHead.current = true; save({ enabled: true }); });
  if (!body) {
    body = (
      <>
        <div className="ag-strip">
          <h2 ref={headRef} tabIndex={-1} className={cx('ag-head', n.waiting > 0 && !late && 'warn')}>{late ? `Last seen: ${lower(headline(n))}` : headline(n)}</h2>
          <span className="ag-side">
            {list.length ? <Btn href="#office" icon="office">Open the office</Btn> : null}
            <Counts n={n} />
          </span>
        </div>
        {!list.length ? (
          <div className="panel">
            <Empty icon="agents" title={data.complete ? 'No live agents right now' : 'Looking for live agents…'}>
              Start a Claude Code, Codex or Antigravity session on this PC and it shows up here within a couple of seconds.
            </Empty>
          </div>
        ) : GROUPS.map((g) => (
          <Group key={g.id} group={g} detail={data.detail && !safe} places={list.filter((p) => g.slots.includes(p.slot))} now={now} late={late} veil={veil}
            opened={opened} onToggle={toggle} refocus={refocus} />
        ))}
        {!data.complete && list.length ? <p className="hint ag-more" role="status">Still looking through the session folders…</p> : null}
        <p className="hint ag-note">
          Read-only: {BRAND} can’t answer, approve or stop anything. Codex shows as waiting only when it asks a question,
          because it doesn’t log approval requests. Antigravity only shows as thinking, working or idle.
          {notifyPermission() === 'granted' ? ' Desktop alerts about your limits come only while the dashboard is open in a tab.' : null}
        </p>
      </>
    );
  }

  return (
    <div className="app agents-page">
      <nav className="rail" aria-label="Pages">
        <div className="rail-in">
          <Tip content="Back to the dashboard" side="right">
            <a className="rail-mark" href="#" aria-label="Back to the dashboard"><BrandMark size={34} /></a>
          </Tip>
          <div className="rnav">
            <Tip content="Dashboard" side="right"><a href="#" aria-label="Dashboard"><Icon name="overview" size={20} /></a></Tip>
            <Tip content="Agents" side="right"><a className="on" href="#agents" aria-current="page" aria-label="Agents"><Icon name="agents" size={20} /></a></Tip>
            <Tip content="Agent Office" side="right"><a href="#office" aria-label="Agent Office"><Icon name="office" size={20} /></a></Tip>
          </div>
        </div>
      </nav>
      <main className="main">
        <header className="ag-top">
          <a className="btn icon ag-back" href="#" aria-label="Back to the dashboard" title="Back to the dashboard"><Icon name="left" size={14} /></a>
          <span className="ag-wm"><Wordmark label={BRAND} cap={10.5} /></span>
          <span className="vsep ag-wm" aria-hidden="true" />
          <h1>Agents</h1>
          <Badge className="ag-exp">Experimental</Badge>
          <span className="tb-sp" />
          {at ? (
            <span className={cx('tb-meta', late && 'ag-late')} title="Refreshes every 1.5 seconds">
              <span className="tb-ref">{late ? 'Last seen ' : 'Updated '}</span><b>{clockTime(at)}</b>
            </span>
          ) : null}
          {on ? <SafeSwitch names={names} /> : null}
          <IconBtn icon={theme.effective === 'dark' ? 'moon' : 'sun'} label={`Switch to ${theme.effective === 'dark' ? 'light' : 'dark'}`}
            onClick={() => theme.set(theme.effective === 'dark' ? 'light' : 'dark')} />
        </header>
        <div className="content">
          <SafeQuestion names={names} />
          {ready && late && !veil ? (
            <LateBar error={error} at={at} />
          ) : null}
          {body}
        </div>
        <div className="sr" role="status" aria-live="polite">{on && ready && !late ? (n.waiting ? headline(n) : 'No agent is waiting on you') : ''}</div>
      </main>
    </div>
  );
}

function Group({ group, places, now, late, detail, veil, opened, onToggle, refocus }) {
  const id = useId();
  if (!places.length) return null;
  return (
    <section className={cx('ag-group', group.id)} aria-labelledby={id}>
      <h3 className="ag-gh" id={id}>{group.title}<span>{places.length}</span></h3>
      <ul className={cx('ag-list', detail && 'det', veil && 'veil')}>
        {places.map((p) => (
          <AgentCard key={p.agent.id} a={p.agent} now={now} late={late} open={opened.has(p.agent.id)} onToggle={onToggle} refocus={refocus} />
        ))}
      </ul>
    </section>
  );
}
