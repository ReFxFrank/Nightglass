// =============================================================================
// agents/model.js — what the Agents views share, without React (unit-tested by
// test/agent-office.test.sh): keeping rows steady between polls, and the words
// for an agent's state. Input: GET /api/agents (docs/api.md, "Agents").
// =============================================================================

export const SLOTS = ['waiting', 'working', 'thinking', 'idle'];
export const STATE_WORD = { waiting: 'Waiting on you', working: 'Working', thinking: 'Thinking', idle: 'Idle' };
const WAIT_WORD = { question: 'Needs your answer', plan: 'Plan ready for you', permission: 'Needs your permission' };

// A busy agent flips between working and thinking with every tool call. The
// state it SHOWS changes at once; its PLACE only once the new state has held
// for a minute (with 10 s, five busy agents changed places 3-4 times a minute).
export const HOLD_MS = 60000;
const IDLE_HOLD_MS = 4000;
// One poll without a session is a file caught mid-write, not an ended session.
const GONE_POLLS = 2;

const slotOf = (s) => (SLOTS.includes(s) ? s : 'idle');
// When it entered its place, from the log where that says so.
const entered = (a, now) => (a.state === 'waiting' ? a.since
  : a.state === 'working' || a.state === 'thinking' ? a.turnSince || a.since
    : a.since || a.lastActivity) || now;

// The remembered places after one more poll: Map id → { agent, slot, at, miss,
// want, wantAt }. `now` is the server's clock (payload.now).
export function mergeAgents(prev, list, now) {
  const next = new Map();
  for (const a of list) {
    if (!a || !a.id) continue;
    const want = slotOf(a.state);
    const p = prev && prev.get(a.id);
    if (!p) { next.set(a.id, { agent: a, slot: want, at: entered(a, now), miss: 0, want, wantAt: now }); continue; }
    const wantAt = p.want === want ? p.wantAt : now;
    const hold = want === p.slot || want === 'waiting' || p.slot === 'waiting' || p.slot === 'idle' ? 0
      : want === 'idle' ? IDLE_HOLD_MS : HOLD_MS;
    // a clock set back counts as held: better a row that moves than one that is stuck
    const move = want !== p.slot && (now - wantAt >= hold || now < wantAt);
    // from working to thinking and back it is the same turn: keep its rank there
    const at = !move || hold === HOLD_MS ? p.at : want === 'waiting' ? entered(a, now) : now;
    next.set(a.id, { agent: a, slot: move ? want : p.slot, at, miss: 0, want, wantAt });
  }
  if (prev) for (const [id, p] of prev) if (!next.has(id) && p.miss + 1 < GONE_POLLS) next.set(id, { ...p, miss: p.miss + 1 });
  return next;
}

// In reading order: waiting (longest first), working, thinking (oldest first,
// so a new one joins at the end), idle (most recent first).
export function orderAgents(map) {
  return Array.from(map.values()).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)
    || (a.slot === 'idle' ? b.at - a.at : a.at - b.at)
    || (a.agent.id < b.agent.id ? -1 : 1));
}

export function countStates(places) {
  const n = { total: places.length, waiting: 0, working: 0, thinking: 0, idle: 0 };
  for (const p of places) n[slotOf(p.agent.state)]++;
  return n;
}

export const providerName = (p) => (p === 'codex' ? 'Codex' : p === 'antigravity' ? 'Antigravity' : 'Claude Code');
export const agentHeading = (a) => (a.project && a.project.name) || a.title || 'No project';
export function stateWord(a) {
  return a.state === 'waiting' ? WAIT_WORD[a.waitingFor] || STATE_WORD.waiting : STATE_WORD[a.state] || STATE_WORD.idle;
}
// How long it has been so: { ms, label } — a turn for a busy agent, because the
// state itself restarts with every tool. null = the log doesn't say.
export function agentTime(a, now) {
  const from = a.state === 'working' || a.state === 'thinking' ? a.turnSince : a.since;
  if (!from) return null;
  return { ms: Math.max(0, now - from), label: a.state === 'waiting' ? 'waiting' : a.state === 'idle' ? 'idle' : 'this turn' };
}
// "5s" · "3m" · "1h 05m" · "2d 4h": no seconds past the first minute, so a list
// of agents doesn't tick all over.
export function shortDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60);
  if (h >= 24) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
  if (h) return h + 'h ' + String(m % 60).padStart(2, '0') + 'm';
  return m ? m + 'm' : s + 's';
}
// What the running call is, with its own time once that is worth knowing.
export function actionText(a, now) {
  if (!a.action) return null;
  const ms = a.since && a.state === 'working' ? now - a.since : 0;
  return a.action.label + (a.action.more > 0 && a.action.kind !== 'helper' ? ` + ${a.action.more} more` : '') + (ms >= 60000 ? ' · ' + shortDur(ms) : '');
}
// A busy agent that has written nothing for this long is worth a mention.
export const QUIET_MS = 10 * 60000;
export function quietFor(a, now) {
  if (a.state !== 'working' && a.state !== 'thinking') return null;
  return a.lastActivity && now - a.lastActivity > QUIET_MS ? now - a.lastActivity : null;
}
export function headline(n) {
  if (!n.total) return 'No live agents';
  if (n.waiting) return n.waiting === 1 ? '1 agent is waiting on you' : `${n.waiting} agents are waiting on you`;
  const busy = n.working + n.thinking;
  if (busy) return busy === n.total ? (busy === 1 ? '1 agent at work' : `All ${busy} agents at work`) : `${busy} of ${n.total} agents at work`;
  return n.total === 1 ? '1 agent, idle' : `All ${n.total} agents idle`;
}

// ---- the office: what stands on an agent's monitor and nameplate -------------
// No seconds here: a monitor changes once a minute, or when something happens.
const since = (ms) => (ms < 60000 ? 'under a minute' : shortDur(ms));
export function screenText(a, now, late) {
  const time = agentTime(a, now), quiet = quietFor(a, now);
  const asks = a.state === 'waiting' && a.waitingFor !== 'permission';
  const did = a.action ? a.action.label + (a.action.more > 0 && a.action.kind !== 'helper' ? ` + ${a.action.more} more` : '') : '';
  const foot = [
    time ? (a.state === 'waiting' ? 'waiting ' : a.state === 'idle' ? 'for ' : 'this turn ') + since(time.ms) : '',
    a.subagents ? a.subagents + (a.subagents === 1 ? ' helper' : ' helpers') : '',
  ].filter(Boolean).join(' · ');
  return {
    name: a.title || agentHeading(a), sub: a.shortId || '', state: a.state, late: !!late,
    word: late ? 'Last seen' : a.state === 'waiting' ? STATE_WORD.waiting : stateWord(a),
    line: a.state === 'waiting' ? (asks || !did ? stateWord(a) : did) : a.state === 'idle' ? '' : did || (quiet ? 'Nothing for ' + shortDur(quiet) : ''),
    foot,
  };
}
