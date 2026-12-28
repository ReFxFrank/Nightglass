// =============================================================================
// office/plan.js — who sits where, and what each agent looks like. No React and
// no three.js (unit-tested by test/agent-office.test.sh).
//   a room per project, in rows along the building; a desk per live agent
//   a seat never changes while its agent lives, and an empty one is given to
//   the next agent; a room moves only when one beside it needs more space
// Units are metres. x runs along the building, z towards the viewer; every
// agent faces its monitor at -z.
// =============================================================================

export const CELL_W = 3, CELL_D = 3.3, COLS = 4; // a desk's place; desks side by side before a second line
const PAD = 0.5, GAP = 0.7, HALL = 1.9, LOBBY = 3.4, EDGE = 1;
const ASPECT = 1.6; // the shape the building grows towards: a wide screen's, less the list beside it

export const NO_PROJECT = '-';
export const roomKey = (a) => (a.project && a.project.id) || NO_PROJECT;

const colsOf = (r) => Math.min(COLS, Math.max(r.cols, r.seats.length));
const linesOf = (r) => Math.max(1, r.lines || 1, Math.ceil(r.seats.length / COLS));
const widthOf = (cols) => cols * CELL_W + PAD * 2;
const depthOf = (lines) => lines * CELL_D + PAD;
const rowWidth = (row) => row.reduce((w, r) => w + widthOf(colsOf(r)) + GAP, 0);
const rowDepth = (row) => depthOf(Math.max(1, ...row.map(linesOf)));

// plan = { rows: [[{ key, cols, lines, seats: [agent id | null] }]] }; a room
// never gets smaller, and one whose key is null stands empty until a project
// needs it: people leaving would otherwise move those who stay.
export const emptyPlan = () => ({ rows: [] });

export function arrange(prev, agents) {
  const rows = prev.rows.map((row) => row.map((r) => ({ ...r, seats: r.seats.slice() })));
  const live = new Map(agents.map((a) => [a.id, a]));
  const seated = new Set();
  for (const r of rows.flat()) {
    if (r.key === null) continue;
    // Stream-safe gives every project another id: the room keeps its people
    // and only changes its name.
    const keys = new Set(r.seats.filter((id) => live.has(id)).map((id) => roomKey(live.get(id))));
    if (keys.size === 1) {
      const key = keys.values().next().value;
      if (key !== r.key && !rows.flat().some((o) => o.key === key)) r.key = key;
    }
    r.seats = r.seats.map((id) => (live.has(id) && roomKey(live.get(id)) === r.key && !seated.has(id) ? (seated.add(id), id) : null));
    r.cols = colsOf(r); r.lines = linesOf(r);
    while (r.seats.length && r.seats[r.seats.length - 1] === null) r.seats.pop();
    if (!r.seats.length) r.key = null;
  }
  const fresh = new Map(); // key → ids, a new project's room is made at its full size
  for (const a of agents) {
    if (seated.has(a.id)) continue;
    seated.add(a.id);
    const room = rows.flat().find((r) => r.key === roomKey(a));
    if (!room) { if (!fresh.has(roomKey(a))) fresh.set(roomKey(a), []); fresh.get(roomKey(a)).push(a.id); continue; }
    const free = room.seats.indexOf(null);
    if (free < 0) room.seats.push(a.id); else room.seats[free] = a.id;
    room.cols = colsOf(room); room.lines = linesOf(room);
  }
  for (const [key, seats] of fresh) {
    const cols = Math.min(COLS, seats.length);
    const misfit = (r) => (r.cols < cols ? 9 : 0) + Math.abs(r.cols - cols); // one that is big enough first
    const spare = rows.flat().filter((r) => r.key === null).sort((a, b) => misfit(a) - misfit(b))[0];
    if (spare) { spare.key = key; spare.seats = seats; spare.cols = colsOf(spare); spare.lines = linesOf(spare); continue; }
    place(rows, { key, cols, lines: 1, seats });
  }
  return { rows: tidy(rows) };
}

// Where one more room keeps the building closest to a wide screen's shape.
function place(rows, room) {
  const w = widthOf(room.cols) + GAP;
  const widest = Math.max(0, ...rows.map(rowWidth));
  const depth = rows.reduce((d, row) => d + rowDepth(row) + HALL, 0);
  let best = null, cost = (Math.max(widest, w) + LOBBY) / ASPECT;
  cost = Math.max(cost, depth + depthOf(linesOf(room)) + HALL);
  for (const row of rows) {
    const c = Math.max((Math.max(widest, rowWidth(row) + w) + LOBBY) / ASPECT, depth);
    if (c < cost || (c === cost && (!best || rowWidth(row) < rowWidth(best)))) { best = row; cost = c; }
  }
  if (best) best.push(room); else rows.push([room]);
}
// Empty rooms at the end of a row go, and empty rows at the end; those with
// somebody beyond them wait for the next project.
function tidy(rows) {
  for (const row of rows) while (row.length > 1 && row[row.length - 1].key === null) row.pop();
  while (rows.length && rows[rows.length - 1].every((r) => r.key === null)) rows.pop();
  return rows;
}
// Nobody is watching yet: a building left mostly empty closes its gaps.
function compact(rows) {
  const all = rows.flat(), used = all.filter((r) => r.key !== null).length;
  if (all.length - used <= Math.max(2, used)) return rows;
  return rows.map((row) => row.filter((r) => r.key !== null).map((r) => ({ ...r, lines: 1 }))).filter((row) => row.length);
}

// The plan in metres: rooms { key, x, z, w, d } (their middle), desks
// Map id → { x, z, yaw, room }, and the floor { w, d } around 0,0.
export function measure(plan) {
  const w = Math.max(LOBBY + EDGE + 8, LOBBY + EDGE + Math.max(0, ...plan.rows.map(rowWidth)));
  const d = Math.max(7, EDGE + plan.rows.reduce((s, row) => s + rowDepth(row) + HALL, 0));
  const rooms = [], desks = new Map();
  let z = -d / 2 + EDGE;
  for (const row of plan.rows) {
    const depth = rowDepth(row);
    let x = -w / 2 + LOBBY;
    for (const r of row) {
      const rw = widthOf(colsOf(r));
      const room = { key: r.key, x: x + rw / 2, z: z + depth / 2, w: rw, d: depth };
      rooms.push(room);
      r.seats.forEach((id, i) => {
        if (id === null) return;
        const col = i % COLS;
        desks.set(id, {
          room, yaw: col % 2 ? -0.17 : 0.17, // turned a little towards its neighbour
          x: x + PAD + (col + 0.5) * CELL_W, z: z + PAD + Math.floor(i / COLS) * CELL_D + 1.15,
        });
      });
      x += rw + GAP;
    }
    z += depth + HALL;
  }
  return { rooms, desks, w, d, lobby: LOBBY };
}

// A tab that is reloaded finds everybody where they sat. Only hashes are kept.
const KEY = 'pulse-office-plan';
export function loadPlan() {
  try {
    const p = JSON.parse(sessionStorage.getItem(KEY));
    const ok = p && Array.isArray(p.rows) && p.rows.length <= 40 && p.rows.every((row) => Array.isArray(row) && row.length <= 80 && row.every((r) => r
      && (r.key === null || typeof r.key === 'string') && r.cols >= 1 && r.cols <= COLS && (r.lines === undefined || (r.lines >= 1 && r.lines <= 100)) && Array.isArray(r.seats) && r.seats.length <= 400
      && r.seats.every((s) => s === null || typeof s === 'string')));
    return ok ? { rows: compact(p.rows) } : emptyPlan();
  } catch (_) { return emptyPlan(); }
}
export function savePlan(plan) { try { sessionStorage.setItem(KEY, JSON.stringify(plan)); } catch (_) { /* seats start over after a reload */ } }

// ---- an agent's looks, from its id: the same robot every time ----------------
export const HEADS = 3, TOPS = 4, EARS = 3, MARKS = 3, HUES = 7, TONES = 3;
export function look(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const pick = (n) => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) % n; };
  return { head: pick(HEADS), top: pick(TOPS), ears: pick(EARS), mark: pick(MARKS), hue: pick(HUES), tone: pick(TONES), beat: pick(1000) / 1000 };
}
