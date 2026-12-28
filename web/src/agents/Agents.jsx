// =============================================================================
// agents/Agents.jsx — #agents: every live agent on its own, those waiting on
// you first. Its own page and its own chunk (main.jsx loads it when opened); it
// polls GET /api/agents and never asks for the usage summary.
//   frame    the dashboard's rail (back + Agents) and top bar; <1024 a header
//   strip    headline + how many are in each state
//   groups   Waiting on you · At work · Idle, one card per agent
// The words and the steady order are in model.js, the polling in useAgents.js.
// The server swaps every name in stream-safe mode; nothing here has the real
// ones, and the page title only ever holds a number.
// =============================================================================
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { BRAND, applyGraphicsMode, clockTime, money, prettyModel, notifyPermission, readGraphicsMode, tokens, useTheme } from '../lib.js';
import { Badge, Btn, EffortLabel, Empty, IconBtn, Switch, Tip, WarnBar, cx } from '../ui.jsx';
import { BrandMark, Icon, Wordmark } from '../icons.jsx';
import { FamilyMark, ModelLogo } from '../logos.jsx';
import { useAgents } from './useAgents.js';
import { actionText, agentHeading, agentTime, countStates, headline, providerName, quietFor, shortDur, stateWord } from './model.js';

const STATE_ICON = { waiting: 'hand', working: 'terminal', thinking: 'dots', idle: 'rest' };
const FAMILY = { claude: 'claude', codex: 'openai', antigravity: 'google' };
const GROUPS = [
  { id: 'waiting', title: 'Waiting on you', slots: ['waiting'] },
  { id: 'busy', title: 'At work', slots: ['working', 'thinking'] },
  { id: 'idle', title: 'Idle', slots: ['idle'] },
];

export default function Agents() {
  useState(() => applyGraphicsMode(readGraphicsMode())); // before the first paint
  const theme = useTheme();
  const { data, places, ready, late, at, now, error, blocked, veil, set } = useAgents();
  const [ask, setAsk] = useState(false); // "show real names?"
  const [fail, setFail] = useState(null);
  // The cards opened, and the one whose button had the keyboard: kept here,
  // because a card that changes group is a new element in another list.
  const [opened, setOpened] = useState(() => new Set());
  const refocus = useRef(null);
  const safeRef = useRef(null), headRef = useRef(null), toHead = useRef(false);
  const askId = useId();
  const on = !!(data && data.enabled);
  const list = on && places ? places : [];
  const n = countStates(list);
  const safe = !!(data && data.streamSafe);

  const waiting = late ? 0 : n.waiting; // an old count must not look live in a tab nobody has open

  useEffect(() => { document.title = (waiting ? `(${waiting}) ` : '') + 'Agents — ' + BRAND; }, [waiting]);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => { if (!safe) setAsk(false); }, [safe]); // answered in another window
  useEffect(() => { refocus.current = null; }); // after the cards had their turn
  useEffect(() => {
    if (ready && toHead.current && headRef.current) { toHead.current = false; headRef.current.focus(); }
  }, [ready, on]);

  async function save(patch) {
    setFail(null); setAsk(false);
    try { await set(patch); } catch (e) { setFail(e.message); }
  }
  const onSafe = (next) => (next ? save({ streamSafe: true }) : setAsk(true));
  // the question goes with its buttons: the keyboard returns to the switch
  const answer = (show) => { if (safeRef.current) safeRef.current.focus(); if (show) save({ streamSafe: false }); else setAsk(false); };
  const toggle = (id) => setOpened((cur) => { const s = new Set(cur); if (!s.delete(id)) s.add(id); return s; });

  let body;
  if (blocked) {
    body = (
      <Whole icon="agents" title="Agents stays on your PC" action={<Btn href="#" icon="left">Back to the dashboard</Btn>}>
        A phone can’t open this page.
      </Whole>
    );
  } else if (!data) {
    body = error ? (
      <Whole icon="alert" title={`Can’t reach ${BRAND}`}>Is it running on this PC? Trying again on its own.</Whole>
    ) : <Whole icon="agents" title="Looking for live agents…" />;
  } else if (!on) {
    body = (
      <Whole icon="agents" title="Agents is off" action={<Btn variant="primary" onClick={() => { toHead.current = true; save({ enabled: true }); }}>Turn on Agents</Btn>}>
        Turn it on to see every live Claude Code, Codex and Antigravity session here, and which ones are waiting on you.
        It reads the logs those tools already keep and shows a tool and a file name, never your prompts.
      </Whole>
    );
  } else if ((veil || !ready) && late) {
    body = (
      <Whole icon="hide" title={`Can’t reach ${BRAND}`}>
        Names stay hidden until it answers, in case Stream-safe was turned on in another window. Trying again on its own.
      </Whole>
    );
  } else if (!ready) {
    body = <Whole icon="agents" title="Looking for live agents…" />;
  } else {
    body = (
      <>
        <div className="ag-strip">
          <h2 ref={headRef} tabIndex={-1} className={cx('ag-head', n.waiting > 0 && !late && 'warn')}>{late ? `Last seen: ${lower(headline(n))}` : headline(n)}</h2>
          <Counts n={n} />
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
          {on ? (
            <label className={cx('ag-safe', safe && 'on')} title="Replaces every project, title and file name with a neutral label, in every Agents window at once">
              <Icon name="hide" size={14} /><span>Stream-safe</span>
              <Switch ref={safeRef} checked={safe} onChange={onSafe} label="Stream-safe" />
            </label>
          ) : null}
          <IconBtn icon={theme.effective === 'dark' ? 'moon' : 'sun'} label={`Switch to ${theme.effective === 'dark' ? 'light' : 'dark'}`}
            onClick={() => theme.set(theme.effective === 'dark' ? 'light' : 'dark')} />
        </header>
        <div className="content">
          {ask && safe ? (
            <div role="alertdialog" aria-label="Stream-safe" aria-describedby={askId} onKeyDown={(e) => { if (e.key === 'Escape') answer(false); }}>
              <WarnBar icon="hide" action={(
                <span className="ag-ask">
                  <Btn size="sm" onClick={() => answer(true)}>Show names</Btn>
                  <Btn size="sm" variant="primary" autoFocus onClick={() => answer(false)}>Keep hidden</Btn>
                </span>
              )}>
                <span id={askId}>Show real project and file names in every Agents window, OBS included?</span>
              </WarnBar>
            </div>
          ) : null}
          {fail ? <WarnBar tone="crit" action={<Btn size="sm" variant="ghost" onClick={() => setFail(null)}>Dismiss</Btn>}>Couldn’t save that: {fail}</WarnBar> : null}
          {ready && late && !veil ? (
            <WarnBar>
              {error ? `Can’t reach ${BRAND}` : 'No fresh answer'}. Showing what was live at {clockTime(at)}; trying again on its own.
            </WarnBar>
          ) : null}
          {body}
        </div>
        <div className="sr" role="status" aria-live="polite">{on && ready && !late ? (n.waiting ? headline(n) : 'No agent is waiting on you') : ''}</div>
      </main>
    </div>
  );
}

const lower = (s) => s[0].toLowerCase() + s.slice(1);

function Whole({ icon, title, action, children }) {
  return <div className="panel ag-whole"><Empty icon={icon} title={title} action={action}>{children}</Empty></div>;
}

function Counts({ n }) {
  return (
    <dl className="ag-counts">
      {[['waiting', 'Waiting'], ['working', 'Working'], ['thinking', 'Thinking'], ['idle', 'Idle']].map(([k, word]) => (
        <div key={k} className={cx('ag-count', k, !n[k] && 'zero')}>
          <dt><Icon name={STATE_ICON[k]} size={14} />{word}</dt>
          <dd>{n[k]}</dd>
        </div>
      ))}
    </dl>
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

function AgentCard({ a, now, late, open, onToggle, refocus }) {
  const btn = useRef(null);
  useLayoutEffect(() => {
    if (refocus.current === a.id && btn.current) btn.current.focus({ preventScroll: true });
    const el = btn.current;
    return () => { if (el && document.activeElement === el) refocus.current = a.id; };
  }, [!(a.detail && (a.detail.command || a.detail.reply))]); // eslint-disable-line react-hooks/exhaustive-deps
  const boxId = useId();
  const name = agentHeading(a);
  const time = agentTime(a, now);
  const quiet = quietFor(a, now);
  const doing = a.state === 'waiting' && a.waitingFor !== 'permission' ? null : actionText(a, now);
  const sub = [a.title && a.title !== name ? a.title : null, a.worktree].filter(Boolean);
  const effort = a.ultracode ? 'ultracode' : a.effort;
  const more = a.detail && (a.detail.command || a.detail.reply) ? a.detail : null;
  const line = doing || (quiet ? `No activity for ${shortDur(quiet)}`
    : a.state === 'idle' && a.lastActivity && !(time && Math.abs(now - a.lastActivity - time.ms) < 60000) ? `Last active ${shortDur(Math.max(0, now - a.lastActivity))} ago` : null);
  return (
    <li className={cx('ag-card', a.state, late && 'late')}>
      <div className="ag-row">
        <span className="ag-ic" aria-hidden="true"><Icon name={STATE_ICON[a.state] || 'rest'} size={20} /></span>
        <div className="ag-who">
          <h4 title={name}>{name}</h4>
          <p className="mmeta">
            <FamilyMark family={FAMILY[a.provider]} size={12} title="" />
            <span className="ag-sub" title={sub.join(' · ') || undefined}>{sub.join(' · ')}</span>
            {sub.length ? <span className="ag-dot" aria-hidden="true">·</span> : null}
            <span className="ag-prov">{providerName(a.provider)}</span>
            {a.shortId ? <span className="ag-id">{a.shortId}</span> : null}
          </p>
        </div>
        <div className="ag-do">
          <b>{stateWord(a)}</b>
          {line ? <span title={line}>{line}</span> : null}
        </div>
        <div className="ag-time">
          {time ? <><b>{shortDur(time.ms)}</b><span>{time.label}</span></> : null}
        </div>
        <div className="ag-model">
          {a.model ? <span className="ag-m"><ModelLogo model={a.model} size={14} title="" /><span title={a.model}>{prettyModel(a.model) || a.model}</span></span> : <span className="muted">Model not known yet</span>}
          {effort ? <EffortLabel level={effort} /> : null}
        </div>
        <div className="ag-extra">
          {a.subagents ? <span className="ag-help"><Icon name="layers" size={14} />{a.subagents} {a.subagents === 1 ? 'helper' : 'helpers'}</span> : null}
          {a.usage ? <span className="ag-cost" title={`${tokens(a.usage.tokens)} tokens, as of ${clockTime(a.usage.asOf)}`}>{money(a.usage.cost)}</span> : null}
        </div>
        {more ? (
          <Btn ref={btn} size="sm" variant="ghost" className="ag-open" icon={open ? 'up' : 'down'} aria-expanded={open} aria-controls={boxId}
            aria-label={`${open ? 'Hide' : 'Show'} the command and reply of ${name}`} title={open ? 'Hide the command and reply' : 'Show the command and reply'} onClick={() => onToggle(a.id)} />
        ) : null}
      </div>
      {more && open ? (
        <div className="ag-detail" id={boxId}>
          {more.command ? <><span className="mlabel">Command</span><pre>{more.command}</pre></> : null}
          {more.reply ? <><span className="mlabel">Latest reply</span><p>{more.reply}</p></> : null}
        </div>
      ) : null}
    </li>
  );
}
