#!/bin/bash
# Agents (every live session on its own): GET /api/agents + its settings.
#  A  off by default: nothing is read, the summary carries only the switches
#  B  the settings route: X-Pulse, booleans only, written and read back
#  C  one row per live session, each with its own state, "since" and source;
#     the same states payload.agentState is made of
#  D  what an agent is doing: a kind of work and at most a file's base name
#  E  incremental reading: an append, a half-written line, a rewritten file and
#     a turn that began far back in a big file all give the full parse's answer
#  F  resumed sessions, crashed leftovers, malformed and odd registry files
#  G  privacy: planted secrets, paths, prompts and replies never reach the
#     default response, the log or the data folder
#  H  commands + replies opt-in: shown, redacted, capped; gone when off again
#  I  stream-safe: no real name in any field, stable labels, wins over H
#  J  guards: foreign Host, no GET on the settings, never on a paired phone
#  K  unit: the redactor (and its speed on hostile text), base names, labels,
#     project of a worktree
#  L  what the review found: turn start, effort after a model switch, a rollout
#     still being created, a big fork, a locked file, an old rollout resumed
#  M  the page's own rules (web/src/agents/model.js): steady order, words, times
#  N  the built page in a browser (SKIP without Playwright + Chromium)
#  O  seats and looks (web/src/office/plan.js)
#  P  the office in a browser, drawn by the processor (SKIP like N)
# Ports: 5201 (server) + 5202 (phone listener), 5203 (N, P).
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
for v in $(compgen -e | grep -E '^(NIGHTGLASS|BURNGLASS|PULSE)_'); do unset "$v"; done
unset CLAUDE_DIR CLAUDE_CONFIG_DIR CODEX_HOME GEMINI_CLI_HOME
mkdir -p "$TMP/prof/roaming/Claude/claude-code-sessions" "$TMP/prof/local"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) T=$(cygpath -m "$TMP") ;; *) T=$TMP ;; esac
# Playwright looks for its browsers in the real profile, which is hidden below
if [ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" ]; then
  for d in "${LOCALAPPDATA:-/none}/ms-playwright" "${HOME:-/none}/.cache/ms-playwright" "${HOME:-/none}/Library/Caches/ms-playwright"; do
    [ -d "$d" ] && export PLAYWRIGHT_BROWSERS_PATH="$d" && break
  done
fi
export HOME=$T/prof USERPROFILE=$T/prof APPDATA=$T/prof/roaming LOCALAPPDATA=$T/prof/local
export CLAUDE_DIR=$T/claude CODEX_DIR=$T/codex GEMINI_DIR=$T/none/g ANTIGRAVITY_DIR=$T/antigravity
export CONTINUE_DIR=$T/none/c CLINE_DIR=$T/none/cl ROO_DIR=$T/none/r BURNGLASS_HOME=$T/home
cat > "$TMP/t.js" <<'JS'
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const [ROOT, T] = process.argv.slice(2);
const PORT = 5201, PPORT = 5202;
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
if (!same(os.homedir(), T + '/prof')) { console.log('FAIL  os.homedir() is not the fake home: refusing to run'); process.exit(1); }
let failed = 0;
const ok = (c, m, extra) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (c || extra === undefined ? '' : '  -> ' + JSON.stringify(extra))); if (!c) failed = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CL = T + '/claude', CX = T + '/codex', HM = T + '/home', AG = T + '/antigravity';
const now0 = Date.now();
const iso = (s) => new Date(Date.now() - s * 1000).toISOString();
const day = (() => { const d = new Date(); return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0'); })();
for (const d of [CL + '/sessions', CL + '/projects/alpha', CL + '/projects/beta', CX + '/sessions/' + day, HM, AG + '/conversations']) fs.mkdirSync(d, { recursive: true });

// ---- request helpers ----
const req = (p, o = {}) => new Promise((done) => {
  const r = http.request({ host: '127.0.0.1', port: o.port || PORT, path: p, method: o.method || 'GET', headers: Object.assign({}, o.body ? { 'Content-Type': 'application/json' } : {}, o.headers) }, (x) => {
    let b = ''; x.setEncoding('utf8'); x.on('data', (d) => { b += d; }).on('end', () => { let j = null; try { j = JSON.parse(b); } catch (_) {} done({ code: x.statusCode, text: b, j, headers: x.headers }); });
  });
  r.on('error', (e) => done({ code: 0, text: e.message, j: null }));
  r.end(o.body ? JSON.stringify(o.body) : undefined);
});
const set = (body) => req('/api/agents/settings', { method: 'POST', headers: { 'X-Pulse': '1' }, body });
// polled until the server has read as far back as it wants to
const agents = async () => { for (let i = 0; ; i++) { const j = (await req('/api/agents')).j; if (!j || j.complete || i > 200) return j; await sleep(10); } };
const conf = () => { try { return JSON.parse(fs.readFileSync(HM + '/config.json', 'utf8')); } catch (_) { return {}; } };

// ---- fixture ----
const SECRET = 'sk-ant-api03-PLANTED9secret8VALUE7abcdefghij';
const PROMPT = 'PLANTEDPROMPT please rotate the billing key';
const REPLY = 'PLANTEDREPLY the password=hunter2zebra is stored in C:\\work\\alpha\\private\\notes.txt';
const usage = { input_tokens: 100, output_tokens: 50 };
let n = 0;
const base = (s, sid, cwd) => ({ timestamp: iso(s), sessionId: sid, cwd, version: '2.1.354' });
const prompt = (s, sid, cwd, t = PROMPT) => ({ type: 'user', ...base(s, sid, cwd), message: { role: 'user', content: t } });
const asst = (s, sid, cwd, content, stop) => ({ type: 'assistant', ...base(s, sid, cwd), effort: 'high', requestId: 'r' + (++n), message: { id: 'm' + n, model: 'claude-opus-5-6', stop_reason: stop, usage, content } });
const tool = (s, sid, cwd, id, name, input = {}) => asst(s, sid, cwd, [{ type: 'tool_use', id, name, input }], 'tool_use');
const result = (s, sid, cwd, id) => ({ type: 'user', ...base(s, sid, cwd), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'PLANTEDRESULT ' + SECRET }] } });
const reply = (s, sid, cwd, t = REPLY) => asst(s, sid, cwd, [{ type: 'text', text: t }], 'end_turn');
const lines = (a) => a.map((x) => JSON.stringify(x)).join('\n') + '\n';
const tf = (proj, sid) => CL + '/projects/' + proj + '/' + sid + '.jsonl';
const put = (proj, sid, a) => fs.writeFileSync(tf(proj, sid), lines(a));
const add = (proj, sid, a) => fs.appendFileSync(tf(proj, sid), lines(a));
const keep = [];
const keeper = () => new Promise((r) => { const c = cp.spawn(process.execPath, ['-e', 'console.log(1);setInterval(()=>{},1e9)'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); keep.push(c); c.stdout.once('data', () => r(c.pid)); });
const reg = (pid, sid, status, extra, ageSec) => {
  const f = CL + '/sessions/' + pid + '.json';
  fs.writeFileSync(f, JSON.stringify(Object.assign({ pid, sessionId: sid, status }, extra)));
  if (ageSec) { const t = Date.now() / 1000 - ageSec; fs.utimesSync(f, t, t); }
};
const rollout = (id, meta, ev) => fs.writeFileSync(CX + '/sessions/' + day + '/rollout-' + id + '.jsonl',
  lines([{ timestamp: iso(100), type: 'session_meta', payload: Object.assign({ id, session_id: id, cwd: '/work/gamma', source: 'cli', cli_version: '0.178.0' }, meta) }].concat(ev)));
const ev = (s, type, payload) => ({ timestamp: iso(s), type, payload });

let S = null, slog = '';
const cleanup = () => { for (const c of keep) try { c.kill(); } catch (_) {} if (S) try { S.kill(); } catch (_) {} };
process.on('exit', cleanup);
process.on('uncaughtException', (e) => { console.log('FAIL  ' + (e.stack || e)); process.exit(1); });
process.on('unhandledRejection', (e) => { console.log('FAIL  ' + ((e && e.stack) || e)); process.exit(1); });
async function start() {
  for (const p of [PORT, PPORT]) if ((await req('/', { port: p })).code) { console.log('FAIL  port ' + p + ' is busy'); process.exit(1); }
  S = cp.spawn(process.execPath, [ROOT + '/server.js', '--port', String(PORT), '--no-open', '--no-update-check'],
    { env: Object.assign({}, process.env, { BURNGLASS_AGENTS_MEMO_MS: '0', BURNGLASS_SUMMARY_MEMO_MS: '0', BURNGLASS_LIVE_STATE_MEMO_MS: '0', BURNGLASS_IMAGE_CHECK: 'off',
      BURNGLASS_NO_STRIP_SPAWN: '1', BURNGLASS_NO_TRAY_SPAWN: '1', BURNGLASS_STARTUP_STUB: T + '/startup.json', BURNGLASS_PHONE_HOST: '127.0.0.1', BURNGLASS_PHONE_PORT: String(PPORT) }), windowsHide: true });
  S.stdout.on('data', (d) => { slog += d; }); S.stderr.on('data', (d) => { slog += d; });
  for (let i = 0; i < 100; i++) { if ((await req('/api/health')).code === 200) return; await sleep(100); }
  console.log('FAIL  server did not start\n' + slog); process.exit(1);
}

(async () => {
  const P = []; for (let i = 0; i < 7; i++) P.push(await keeper());
  await sleep(50);
  const A = 'C:\\work\\alpha', B = '/work/beta';
  // a1 working on a file, a2 asks, a3 waits for a permission, a4 thinking, b1 idle, b2 with helpers
  put('alpha', 'sess-a1', [prompt(60, 'sess-a1', A), tool(20, 'sess-a1', A, 't1', 'Edit', { file_path: A + '\\private\\server.js', old_string: SECRET, new_string: 'x' })]);
  put('alpha', 'sess-a2', [prompt(60, 'sess-a2', A), tool(30, 'sess-a2', A, 't2', 'AskUserQuestion', { questions: [{ question: 'PLANTEDQUESTION?' }] })]);
  put('alpha', 'sess-a3', [prompt(60, 'sess-a3', A), tool(25, 'sess-a3', A, 't3', 'Bash', { command: 'curl -H "Authorization: Bearer ' + SECRET + '" https://x.test/?k=1', description: 'PLANTEDDESC' })]);
  put('alpha', 'sess-a4', [prompt(60, 'sess-a4', A), tool(40, 'sess-a4', A, 't4', 'Read', { file_path: A + '\\a.js' }), result(12, 'sess-a4', A, 't4')]);
  put('beta', 'sess-b1', [prompt(600, 'sess-b1', B), reply(500, 'sess-b1', B)]);
  put('beta', 'sess-b2', [prompt(60, 'sess-b2', B), tool(50, 'sess-b2', B, 't5', 'Agent', { prompt: 'PLANTEDHELPER', description: 'PLANTEDDESC' })]);
  fs.mkdirSync(CL + '/projects/beta/sess-b2/subagents', { recursive: true });
  for (const k of ['x', 'y']) fs.writeFileSync(CL + '/projects/beta/sess-b2/subagents/agent-' + k + '.jsonl', lines([Object.assign(reply(3, 'sess-b2', B), { isSidechain: true })]));
  const said = Date.now() - 9000;
  reg(P[0], 'sess-a1', 'busy', { cwd: A }); reg(P[1], 'sess-a2', 'waiting', { cwd: A }); reg(P[2], 'sess-a3', 'waiting', { cwd: A, statusUpdatedAt: said });
  reg(P[3], 'sess-a4', 'busy', { cwd: A }); reg(P[4], 'sess-b1', 'idle', { cwd: B }); reg(P[5], 'sess-b2', 'busy', { cwd: B });
  rollout('cx-1', {}, [ev(50, 'turn_context', { model: 'gpt-6.2-sol', effort: 'xhigh' }), ev(49, 'event_msg', { type: 'task_started' }), ev(48, 'event_msg', { type: 'user_message', message: PROMPT }),
    ev(15, 'response_item', { type: 'custom_tool_call', name: 'apply_patch', call_id: 'c1', input: '*** Begin Patch\n*** Update File: src/private/app.py\n+' + SECRET + '\n*** Add File: src/b.py\n+1\n*** End Patch' })]);
  rollout('cx-2', { cwd: '/work/delta' }, [ev(50, 'turn_context', { model: 'gpt-6.2-sol', effort: 'high' }), ev(49, 'event_msg', { type: 'task_started' }),
    ev(10, 'response_item', { type: 'function_call', name: 'request_user_input', call_id: 'c2', arguments: '{"q":"PLANTEDQUESTION"}' })]);
  rollout('cx-1-child', { session_id: 'cx-1', parent_thread_id: 'cx-1' }, [ev(9, 'event_msg', { type: 'task_started' })]);
  fs.writeFileSync(T + '/prof/roaming/Claude/claude-code-sessions/x.json', JSON.stringify([{ sessionId: 'sess-a1', title: 'Fix the login page' }]));
  if (process.platform !== 'win32') { // the desktop store's other homes
    for (const d of ['/prof/.config/Claude/claude-code-sessions', '/prof/Library/Application Support/Claude/claude-code-sessions']) { fs.mkdirSync(T + d, { recursive: true }); fs.copyFileSync(T + '/prof/roaming/Claude/claude-code-sessions/x.json', T + d + '/x.json'); }
  }
  await start();

  // ---- A ----
  let r = await req('/api/agents');
  ok(r.code === 200 && r.j.enabled === false && r.j.agents.length === 0 && r.j.counts === null, 'A: off by default: 200, enabled false, no agents', r.j);
  let sum = (await req('/api/summary')).j;
  ok(sum.agents && sum.agents.enabled === false && sum.agents.counts === null, 'A: the summary says it is off, no counts', sum.agents);
  // ---- B ----
  ok((await req('/api/agents/settings', { method: 'POST', body: { enabled: true } })).code === 403 && conf().agents === undefined, 'B: no X-Pulse header: 403, nothing written');
  ok((await req('/api/agents/settings', { headers: { 'X-Pulse': '1' } })).code === 403, 'B: GET on the settings route: 403');
  for (const b of [{ enabled: 'yes' }, { streamSafe: 1 }, {}, { other: true }]) ok((await set(b)).code === 400, 'B: refused: ' + JSON.stringify(b));
  r = await set({ enabled: true });
  ok(r.code === 200 && r.j.ok && r.j.agents.enabled === true && conf().agents === true, 'B: on: saved in config.json', r.j);

  // ---- C ----
  let d = await agents();
  const by = (list) => Object.fromEntries(list.map((a) => [a.shortId, a]));
  let m = by(d.agents);
  ok(d.enabled && d.agents.length === 8, 'C: eight live sessions, eight rows', d.agents.map((a) => a.shortId + ':' + a.state));
  const st = (k) => (m[k] ? m[k].state : null);
  ok(st('sess-a1') === 'working' && st('sess-a2') === 'waiting' && st('sess-a3') === 'waiting' && st('sess-a4') === 'thinking' && st('sess-b1') === 'idle' && st('sess-b2') === 'working', 'C: each Claude session has its own state');
  ok(st('cx-1') === 'working' && st('cx-2') === 'waiting' && m['cx-1'].provider === 'codex' && m['cx-1'].source === 'transcript' && m['sess-a1'].source === 'claude-status', 'C: Codex: a patch = working, a question = waiting');
  ok(d.counts.waiting === 3 && d.counts.working === 3 && d.counts.thinking === 1 && d.counts.idle === 1 && d.counts.total === 8, 'C: counts', d.counts);
  ok(d.agents.map((a) => a.state).join() === 'waiting,waiting,waiting,working,working,working,thinking,idle', 'C: waiting first, idle last');
  const near = (t, s) => t && Math.abs(Date.now() - t - s * 1000) < 9000;
  ok(near(m['sess-a1'].since, 20) && near(m['sess-a2'].since, 30) && near(m['sess-a4'].since, 12) && near(m['sess-b1'].since, 500) && near(m['cx-2'].since, 10), 'C: "since" comes from the log line the state began with');
  ok(m['sess-a3'].since === said, 'C: a permission prompt: since = Claude Code\'s own status time', m['sess-a3'].since);
  ok(near(m['sess-a1'].turnSince, 60) && m['sess-b1'].turnSince === null, 'C: the turn\'s start while it runs, null when idle');
  ok(m['sess-a2'].waitingFor === 'question' && m['sess-a3'].waitingFor === 'permission' && m['cx-2'].waitingFor === 'question' && m['sess-a1'].waitingFor === null, 'C: what it waits for');
  ok(m['sess-a1'].model === 'claude-opus-5-6' && m['sess-a1'].effort === 'high' && m['cx-1'].model === 'gpt-6.2-sol' && m['cx-1'].effort === 'xhigh', 'C: model and effort');
  ok(m['sess-b2'].subagents === 2 && m['cx-1'].subagents === 1 && m['sess-a1'].subagents === 0, 'C: helpers per session', [m['sess-b2'].subagents, m['cx-1'].subagents]);
  ok(m['sess-a1'].project.name === 'alpha' && m['sess-b1'].project.name === 'beta' && m['cx-1'].project.name === 'gamma' && m['sess-a1'].project.id === m['sess-a2'].project.id && m['sess-a1'].project.id !== m['sess-b1'].project.id, 'C: projects: same folder, same id');
  ok(m['sess-a1'].title === 'Fix the login page' && m['sess-a2'].title === null, 'C: a Claude Desktop title when there is one, never the first prompt');
  const ids = d.agents.map((a) => a.id);
  ok(new Set(ids).size === 8 && ids.every((i) => /^[0-9a-f]{12}$/.test(i)) && (await agents()).agents.map((a) => a.id).join() === ids.join(), 'C: ids are unique and stay the same, in the same order');
  sum = (await req('/api/summary')).j;
  ok(sum.agentState.state === 'waiting' && sum.agentState.sessions === 8 && sum.agentState.subagents === 3 && JSON.stringify(sum.agents.counts) === JSON.stringify(d.counts), 'C: payload.agentState and the summary\'s counts agree', [sum.agentState, sum.agents]);
  m = by((await agents()).agents);
  ok(m['sess-a1'].usage && m['sess-a1'].usage.tokens === 150 && m['sess-a1'].usage.cost > 0 && m['sess-a1'].usage.asOf <= Date.now() && m['sess-a1'].ultracode === false, 'C: tokens and spend from the last full parse, with its time', m['sess-a1'].usage);

  // ---- D ----
  ok(m['sess-a1'].action.label === 'Editing server.js' && m['sess-a1'].action.file === 'server.js' && m['sess-a3'].action.label === 'Running a command', 'D: "Editing server.js", "Running a command"', m['sess-a1'].action);
  ok(m['cx-1'].action.label === 'Editing app.py + 1 more' && m['sess-b2'].action.kind === 'helper' && m['sess-a4'].action === null && m['sess-b1'].action === null, 'D: a Codex patch names its first file; nothing while thinking or idle', m['cx-1'].action);

  // ---- E ----
  const one = async (sid) => by((await agents()).agents)[sid.slice(0, 8)];
  add('alpha', 'sess-a1', [result(1, 'sess-a1', A, 't1')]);
  let a = await one('sess-a1');
  ok(a.state === 'thinking' && a.action === null, 'E: an appended result: thinking', a.state);
  const half = JSON.stringify(tool(0, 'sess-a1', A, 't6', 'Write', { file_path: A + '\\new file.md' }));
  fs.appendFileSync(tf('alpha', 'sess-a1'), half.slice(0, 80));
  ok((await one('sess-a1')).state === 'thinking', 'E: half a line changes nothing');
  fs.appendFileSync(tf('alpha', 'sess-a1'), half.slice(80));
  a = await one('sess-a1');
  ok(a.state === 'working' && a.action.label === 'Writing new file.md', 'E: the rest of it, still without a newline: counted', a.action);
  fs.appendFileSync(tf('alpha', 'sess-a1'), '\nnot json\n{"type":"assistant"\n' + lines([result(0, 'sess-a1', A, 't6')]));
  ok((await one('sess-a1')).state === 'thinking', 'E: garbage lines are skipped');
  put('alpha', 'sess-a1', [prompt(9, 'sess-a1', A), ...Array.from({ length: 8 }, (_, i) => [tool(8, 'sess-a1', A, 'z' + i, 'Read', { file_path: '/q/pad' + i + '.js' }), result(7, 'sess-a1', A, 'z' + i)]).flat(), tool(5, 'sess-a1', A, 't7', 'Grep', { pattern: 'PLANTEDPATTERN' })]);
  a = await one('sess-a1');
  ok(a.state === 'working' && a.action.label === 'Searching files', 'E: a rewritten, longer file is read afresh', a.action);
  put('alpha', 'sess-a1', [prompt(3, 'sess-a1', A)]);
  ok((await one('sess-a1')).state === 'thinking', 'E: a rewritten, shorter file is read afresh');
  // A long turn: 12 MB of work after the prompt, one call open since the start of the window
  const pad = 'p'.repeat(20000), big = [prompt(900, 'sess-a1', A)];
  for (let i = 0; i < 300; i++) big.push(tool(800, 'sess-a1', A, 'b' + i, 'Read', { file_path: '/x/f' + i + '.js', pad }), Object.assign(result(799, 'sess-a1', A, 'b' + i), { pad }));
  big.push(tool(6, 'sess-a1', A, 'last', 'NotebookEdit', { notebook_path: '/x/y/plan.ipynb' }));
  put('alpha', 'sess-a1', big);
  a = await one('sess-a1');
  ok(fs.statSync(tf('alpha', 'sess-a1')).size > 11e6 && a.state === 'working' && a.action.label === 'Editing plan.ipynb' && a.action.more === 0 && a.project.name === 'alpha', 'E: a 12 MB turn: the open call, no leftovers', a);
  let t0 = Date.now(); for (let i = 0; i < 10; i++) { add('alpha', 'sess-a1', [result(0, 'sess-a1', A, 'last')]); await agents(); }
  ok((Date.now() - t0) / 10 < 250, 'E: growing by a line does not re-read it (' + Math.round((Date.now() - t0) / 10) + ' ms a poll)');
  // The same files through the full parse
  sum = (await req('/api/summary')).j; d = await agents();
  ok(JSON.stringify(sum.agents.counts) === JSON.stringify(d.counts), 'E: after all that the full parse still agrees', [sum.agents.counts, d.counts]);
  rollout('cx-fork', { cwd: '/work/gamma', forked_from_id: 'cx-0' }, [ev(9, 'session_meta', { id: 'cx-0' }), ev(9, 'event_msg', { type: 'task_started' }), ev(9, 'response_item', { type: 'function_call', name: 'shell', call_id: 'old', arguments: '{}' }),
    ev(8, 'event_msg', { type: 'thread_settings_applied', thread_id: 'cx-fork', thread_settings: {} }), ev(7, 'turn_context', { model: 'gpt-6.2-sol' }), ev(7, 'event_msg', { type: 'task_started' }), ev(2, 'event_msg', { type: 'task_complete' })]);
  d = await agents(); sum = (await req('/api/summary')).j;
  ok(by(d.agents)['cx-fork'].state === 'idle' && d.counts.idle === sum.agents.counts.idle, 'E: a new Codex fork shows at once; its parent\'s open call is not its own');
  fs.unlinkSync(CX + '/sessions/' + day + '/rollout-cx-fork.jsonl');
  put('beta', 'sess-new', [prompt(1, 'sess-new', B)]); reg(P[6], 'sess-new', 'busy', { cwd: B });
  ok((await one('sess-new')).state === 'thinking', 'E: a session newer than the file listing shows at once');
  fs.unlinkSync(CL + '/sessions/' + P[6] + '.json');
  ok((await one('sess-new')) === undefined, 'E: a session that ended is gone');

  // ---- L ----
  const S1 = 3600, only = async (sid, recs, status, extra) => { put('beta', sid, recs); reg(P[6], sid, status, Object.assign({ cwd: B }, extra)); const x = by((await agents()).agents)[sid.slice(0, 8)]; fs.unlinkSync(CL + '/sessions/' + P[6] + '.json'); fs.unlinkSync(tf('beta', sid)); return x; };
  a = await only('sess-l1', [prompt(5 * S1, 'sess-l1', B), reply(4.9 * S1, 'sess-l1', B), { type: 'user', ...base(20, 'sess-l1', B), message: { role: 'user', content: '<command-name>/review</command-name><command-message>review</command-message>' } }, { type: 'user', isMeta: true, ...base(20, 'sess-l1', B), message: { role: 'user', content: 'body' } }, tool(5, 'sess-l1', B, 'l1', 'Read', { file_path: '/a/b.js' })], 'busy');
  ok(near(a.turnSince, 20), 'L: a turn opened by a slash command starts there, not at an older prompt', (Date.now() - a.turnSince) / 1000);
  a = await only('sess-l2', [prompt(25 * S1, 'sess-l2', B), tool(24.9 * S1, 'sess-l2', B, 'l2', 'Bash', { command: 'x' }), prompt(20, 'sess-l2', B)], 'busy');
  ok(a.turnSince === null && a.state === 'thinking', 'L: a killed session resumed the next day: not the old turn\'s start', a.turnSince);
  const cmdRec = (s, sid, c) => ({ type: 'user', ...base(s, sid, B), message: { role: 'user', content: c } });
  a = await only('sess-m1', [prompt(900, 'sess-m1', B), tool(100, 'sess-m1', B, 'm1', 'Read', { file_path: '/a' }), result(60, 'sess-m1', B, 'm1'), cmdRec(50, 'sess-m1', '<command-name>/effort</command-name><command-args>max</command-args>'), cmdRec(50, 'sess-m1', '<local-command-stdout>Set effort level to max</local-command-stdout>'), tool(20, 'sess-m1', B, 'm2', 'Read', { file_path: '/a' })], 'busy');
  ok(near(a.turnSince, 900), 'L: /effort during a turn does not restart it', a.turnSince && (Date.now() - a.turnSince) / 1000);
  a = await only('sess-m2', [prompt(5 * S1, 'sess-m2', B), reply(4.9 * S1, 'sess-m2', B), cmdRec(4 * S1, 'sess-m2', '<command-name>/effort</command-name><command-args>high</command-args>'), cmdRec(4 * S1, 'sess-m2', '<local-command-stdout>Set effort level to high</local-command-stdout>'), Object.assign(cmdRec(20, 'sess-m2', 'loop'), { isMeta: true }), tool(5, 'sess-m2', B, 'm3', 'Read', { file_path: '/a' })], 'busy');
  ok(a.turnSince === null, 'L: a turn nothing dates: null, not an old command', a.turnSince && (Date.now() - a.turnSince) / 1000);
  a = await only('sess-m4', [prompt(1500, 'sess-m4', B), tool(1400, 'sess-m4', B, 'm4', 'Bash', { command: 'x' }), prompt(30, 'sess-m4', B), result(20, 'sess-m4', B, 'm4'), tool(5, 'sess-m4', B, 'm5', 'Read', { file_path: '/a' })], 'busy');
  ok(a.turnSince === null, 'L: a prompt sent into a running call is not the start of the turn', a.turnSince);
  put('beta', 'sess-m6', [prompt(60, 'sess-m6', B), reply(50, 'sess-m6', B)]); fs.mkdirSync(CL + '/projects/beta/sess-m6/subagents', { recursive: true });
  fs.writeFileSync(CL + '/projects/beta/sess-m6/subagents/agent-1.jsonl', lines([Object.assign(result(4, 'sess-m6', B, 'h'), { isSidechain: true, pad: 'p'.repeat(300000) })])); reg(P[6], 'sess-m6', 'idle', { cwd: B });
  a = await one('sess-m6'); ok(a.state === 'working' && a.subagents === 1, 'L: a helper whose last line is 300 KB long still counts', [a.state, a.subagents]);
  fs.rmSync(CL + '/projects/beta/sess-m6', { recursive: true }); fs.unlinkSync(tf('beta', 'sess-m6')); fs.unlinkSync(CL + '/sessions/' + P[6] + '.json');
  fs.mkdirSync(CL + '/projects/omega'); put('omega', 'sess-m7', [Object.assign(tool(4000, 'sess-m7', B, 'q', 'Read', {}), { pad: 'p'.repeat(5e6) }), ...Array.from({ length: 900 }, () => Object.assign(tool(3900, 'sess-m7', B, 'q' + (++n), 'Read', {}), { pad: 'p'.repeat(20000) }))]);
  reg(P[6], 'sess-m7', 'busy', { cwd: B }); await req('/api/agents'); fs.unlinkSync(CL + '/sessions/' + P[6] + '.json'); await agents();
  let moved = true; try { fs.renameSync(CL + '/projects/omega', CL + '/projects/omega2'); } catch (_) { moved = false; }
  ok(moved, 'L: a session that ends while its log is still being read leaves no file open'); fs.rmSync(CL + '/projects/' + (moved ? 'omega2' : 'omega'), { recursive: true });
  a = await only('sess-l3', [prompt(3 * S1, 'sess-l3', B), reply(2.9 * S1, 'sess-l3', B)], 'busy');
  ok(a.turnSince === null, 'L: a turn that ended has no start', a.turnSince);
  const fill = []; for (let i = 0; i < 30; i++) fill.push(tool(3000, 'sess-l4', B, 'f' + i, 'Read', { file_path: '/x', pad: 'p'.repeat(20000) }), result(2999, 'sess-l4', B, 'f' + i));
  a = await only('sess-l4', [prompt(S1, 'sess-l4', B), ...fill, { type: 'system', subtype: 'compact_boundary', ...base(600, 'sess-l4', B) }, Object.assign(prompt(600, 'sess-l4', B, 'summary'), { isCompactSummary: true }), tool(5, 'sess-l4', B, 'l4', 'Read', { file_path: '/a/b.js' })], 'busy');
  ok(near(a.turnSince, S1), 'L: a compaction in the read window is not the start of the turn', a.turnSince && (Date.now() - a.turnSince) / 1000);
  const haiku = asst(5, 'sess-l5', B, [{ type: 'text', text: 'x' }], 'end_turn'); haiku.message.model = 'claude-haiku-4-5'; delete haiku.effort;
  a = await only('sess-l5', [prompt(60, 'sess-l5', B), reply(50, 'sess-l5', B), prompt(9, 'sess-l5', B), haiku], 'idle');
  ok(a.model === 'claude-haiku-4-5' && a.effort === null, 'L: the previous model\'s effort is not shown for the next model', [a.model, a.effort]);
  a = await only('sess-l6', [prompt(3 * S1, 'sess-l6', B), reply(2.9 * S1, 'sess-l6', B), { type: 'user', ...base(3 * S1 - 900, 'sess-l6', B), message: { role: 'user', content: '<command-name>/effort</command-name><command-args>high</command-args>' } }], 'busy', { statusUpdatedAt: said });
  ok(a.since === said || a.since === null, 'L: "since" is not the time of an old command', a.since && (Date.now() - a.since) / 1000);
  a = await only('sess-l7', [prompt(9, 'sess-l7', B)], 'busy');
  ok(a.ultracode === null && a.usage === null, 'L: ultracode and spend are unknown before a full parse', a.ultracode);
  put('alpha', 'sess-l8', [prompt(9000, 'sess-l8', A), reply(8999, 'sess-l8', A)]); { const o = Date.now() / 1000 - 8999; fs.utimesSync(tf('alpha', 'sess-l8'), o, o); }
  a = await only('sess-l8', [prompt(60, 'sess-l8', B), tool(50, 'sess-l8', B, 'l8', 'AskUserQuestion', {})], 'waiting');
  ok(a.waitingFor === 'question', 'L: one session in two folders: the newer file counts', a); fs.unlinkSync(tf('alpha', 'sess-l8'));
  const rf = CX + '/sessions/' + day + '/rollout-cx-late.jsonl', metaLine = JSON.stringify({ timestamp: iso(9), type: 'session_meta', payload: { id: 'cx-late', session_id: 'cx-late', cwd: '/work/late', source: 'cli', cli_version: '0.178.0', base: 'q'.repeat(9000) } });
  fs.writeFileSync(rf, ''); await agents(); fs.appendFileSync(rf, metaLine.slice(0, 4000)); await agents();
  fs.appendFileSync(rf, metaLine.slice(4000) + '\n' + lines([ev(8, 'turn_context', { model: 'gpt-6.2-sol' }), ev(8, 'event_msg', { type: 'task_started' }), ev(5, 'response_item', { type: 'function_call', name: 'shell', call_id: 'k', arguments: '{}' })]));
  a = by((await agents()).agents)['cx-late'];
  ok(a && a.state === 'working' && a.project.name === 'late', 'L: a rollout first seen while it was being created gets its row', a);
  fs.unlinkSync(rf);
  const bf = CX + '/sessions/' + day + '/rollout-cx-big.jsonl', at0 = iso(6), copy = [];
  for (let i = 0; i < 40; i++) copy.push({ timestamp: at0, type: 'response_item', payload: { type: 'function_call', name: 'shell', call_id: 'o' + i, arguments: JSON.stringify({ pad: 'p'.repeat(12000) }) } });
  fs.writeFileSync(bf, lines([{ timestamp: at0, type: 'session_meta', payload: { id: 'cx-big', session_id: 'cx-big', cwd: '/work/gamma', source: 'cli', cli_version: '0.178.0', forked_from_id: 'cx-0' } }, { timestamp: at0, type: 'event_msg', payload: { type: 'task_started' } }, ...copy, { timestamp: at0, type: 'event_msg', payload: { type: 'thread_settings_applied', thread_id: 'cx-big', thread_settings: {} } }]));
  a = by((await agents()).agents)['cx-big'];
  ok(!a || a.state === 'idle', 'L: a big fork does not take over its parent\'s running call', a); fs.unlinkSync(bf);
  const od = CX + '/sessions/2020/01/02', of = od + '/rollout-cx-old.jsonl'; fs.mkdirSync(od, { recursive: true });
  fs.writeFileSync(of, lines([{ timestamp: iso(9e5), type: 'session_meta', payload: { id: 'cx-old', session_id: 'cx-old', cwd: '/work/old', source: 'cli', cli_version: '0.178.0' } }])); { const o = Date.now() / 1000 - 9e5; fs.utimesSync(of, o, o); }
  await sleep(1100); await agents(); await sleep(300); await agents();
  fs.appendFileSync(of, lines([ev(1, 'event_msg', { type: 'task_started' })])); t0 = Date.now(); a = null;
  while (!a && Date.now() - t0 < 5000) { a = by((await agents()).agents)['cx-old']; if (!a) await sleep(100); }
  ok(a && Date.now() - t0 < 2000, 'L: an old rollout that is resumed shows within 2 s (' + (Date.now() - t0) + ' ms)'); fs.unlinkSync(of);
  d = await agents(); ok(d.complete === true && d.agents.length === 8, 'L: complete once every folder has been listed', [d.complete, d.agents.length]);

  // ---- F ----
  reg(1, 'sess-b1', 'waiting', { cwd: B }, 300); // pid 1 / a leftover sharing the session id, older than the live one
  d = await agents();
  ok(d.agents.filter((x) => x.shortId === 'sess-b1').length === 1 && by(d.agents)['sess-b1'].state === 'idle', 'F: a crashed process\'s leftover and the resumed session are one row, the newest wins');
  try { fs.unlinkSync(CL + '/sessions/1.json'); } catch (_) {}
  reg(2147480000, 'sess-dead', 'waiting'); // no such process
  fs.writeFileSync(CL + '/sessions/' + P[6] + '.json', '{"pid":');
  fs.writeFileSync(CL + '/sessions/notes.json', '{"sessionId":"sess-x","status":"waiting"}');
  fs.writeFileSync(CL + '/sessions/' + P[6] + '.abc.key', 'PLANTEDKEY');
  d = await agents();
  ok(d.agents.length === 8 && !d.agents.some((x) => /dead|sess-x/.test(x.shortId)), 'F: a dead process, half a file and foreign files are ignored', d.agents.length);
  for (const bad of [{ status: 5 }, { status: 'dancing', sessionId: 'q' }, [], 'x', null]) {
    fs.writeFileSync(CL + '/sessions/' + P[6] + '.json', JSON.stringify(bad));
    ok((await agents()).agents.length === 8, 'F: a changed format is ignored: ' + JSON.stringify(bad));
  }
  reg(P[6], '../../../../secret', 'waiting', { cwd: 42, statusUpdatedAt: 'soon' });
  d = await agents(); a = d.agents.find((x) => x.shortId && x.shortId.startsWith('..'));
  ok(d.agents.length === 9 && a.state === 'waiting' && a.project === null && a.since === null && a.model === null && a.usage === null && a.action === null && a.waitingFor === null && a.ultracode === null, 'F: a session nothing else is known about: null, never a guess', a);
  reg(P[6], '', 'idle', { cwd: B });
  d = await agents(); a = d.agents.find((x) => x.shortId === null);
  ok(a && a.state === 'idle' && a.project.name === 'beta' && /^[0-9a-f]{12}$/.test(a.id), 'F: a record without a session id still gets a row', a);
  reg(P[6], '__proto__', 'busy', { cwd: '/work/__proto__' });
  ok((await req('/api/agents')).code === 200 && (await agents()).agents.length === 9, 'F: hostile names do no harm');
  fs.unlinkSync(CL + '/sessions/' + P[6] + '.json');
  put('alpha', 'sess-old', [prompt(60, 'sess-old', A), tool(20, 'sess-old', A, 't1', 'Edit', { file_path: A + '/a.js' })]); // never in the registry: an older Claude Code
  const regs = fs.readdirSync(CL + '/sessions'); fs.renameSync(CL + '/sessions', CL + '/sessions-away');
  d = await agents();
  a = d.agents.filter((x) => x.provider === 'claude');
  ok(a.length === 1 && a[0].source === 'transcript' && a[0].shortId === 'sess-old', 'F: nobody left in the registry: a session it never listed comes from its transcript, those that closed are gone', [regs.length, a.map((x) => x.shortId)]);
  put('alpha', 'sess-a1', [prompt(60, 'sess-a1', A), tool(-7, 'sess-a1', A, 't1', 'Edit', { file_path: A + '/a.js' })]); a = (await agents()).agents.filter((x) => x.provider === 'claude');
  ok(a.some((x) => x.shortId === 'sess-a1'), 'F: and one that writes again is back', a.map((x) => x.shortId));
  fs.renameSync(CL + '/sessions-away', CL + '/sessions');

  // ---- G ----
  put('alpha', 'sess-a1', [prompt(60, 'sess-a1', A), tool(20, 'sess-a1', A, 't1', 'Edit', { file_path: A + '\\private\\server.js', old_string: SECRET })]);
  const planted = /PLANTED|sk-ant|hunter2|x\.test|private|C:\\\\work|\/work\//;
  r = await req('/api/agents');
  ok(r.j.agents.length === 8 && !planted.test(r.text), 'G: no secret, path, command, prompt, question or reply in the default response', (planted.exec(r.text) || [])[0]);
  ok(r.j.agents.every((x) => x.detail === null) && r.j.detail === false, 'G: the detail block is null by default');
  rollout('cx-x', {}, [ev(9, 'turn_context', { model: 'C:\\Users\\PLANTED\\models\\acme.gguf', effort: 'high<b>PLANTED' }), ev(9, 'event_msg', { type: 'task_started' }),
    ev(5, 'response_item', { type: 'function_call', name: 'exec_command', call_id: 'x', arguments: JSON.stringify({ cmd: 'grep "*** Update File: x" p ; mysql -pPLANTED prod' }) })]);
  r = await req('/api/agents'); a = by(r.j.agents)['cx-x'];
  ok(a.action.label === 'Running a command' && a.action.file === null && !planted.test(r.text), 'G: a command that merely mentions a patch header shows nothing of itself', a.action);
  ok(a.model === 'acme.gguf' && a.effort === null, 'G: a model id that is a path: its last part; odd effort text: none', [a.model, a.effort]);
  await set({ streamSafe: true }); r = await req('/api/agents');
  ok(!/acme|gguf/.test(r.text) && r.j.agents.some((x) => x.model === 'Other model') && r.j.agents.some((x) => x.model === 'claude-opus-5-6'), 'I: stream-safe: a private model name is hidden, public ones stay');
  await set({ streamSafe: false }); fs.unlinkSync(CX + '/sessions/' + day + '/rollout-cx-x.jsonl');
  // ---- H ----
  ok((await set({ detail: true })).j.agents.detail === true, 'H: commands and replies on');
  r = await req('/api/agents'); m = by(r.j.agents);
  ok(m['sess-a3'].detail.command === 'curl [rest hidden]', 'H: a command that carries a key: only the program', m['sess-a3'].detail);
  ok(m['sess-b1'].detail.reply === '[hidden]', 'H: a reply about a password: hidden', m['sess-b1'].detail);
  ok(!/sk-ant|hunter2|PLANTEDPROMPT|PLANTEDRESULT|PLANTEDQUESTION|PLANTEDDESC|PLANTEDHELPER/.test(r.text), 'H: still no key, prompt, tool result or question');
  add('beta', 'sess-b1', [reply(1, 'sess-b1', B, 'word '.repeat(500))]);
  a = await one('sess-b1'); ok(a.detail.reply.length <= 400 && a.detail.reply.endsWith('…'), 'H: cut to 400 characters', a.detail.reply.length);
  // ---- I ----
  ok((await set({ streamSafe: true })).j.agents.streamSafe === true, 'I: stream-safe on');
  r = await req('/api/agents');
  const real = /alpha|beta|gamma|delta|Fix the login|server\.js|app\.py|sess-|cx-1|cx-2|PLANTED|apply_patch|"Edit"|"Bash"|C:/;
  ok(r.j.agents.length === 8 && !real.test(r.text), 'I: no real project, title, file, tool or session name anywhere', (real.exec(r.text) || [])[0]);
  ok(r.j.agents.every((x) => x.detail === null && x.shortId === null && x.worktree === null && /^Agent \d+$/.test(x.title) && /^Project [A-Z]+$/.test(x.project.name)), 'I: neutral labels, and it wins over the commands + replies setting', r.j.agents[0]);
  ok(r.j.agents.some((x) => x.action && x.action.label === 'Editing a file') && r.j.agents.every((x) => ids.includes(x.id)), 'I: the kind of work stays, and so do the ids');
  const lab = (l) => l.map((x) => x.id + x.title + x.project.name).sort().join();
  const l1 = lab(r.j.agents); await set({ streamSafe: false }); await agents(); await set({ streamSafe: true });
  ok(lab((await agents()).agents) === l1, 'I: the same labels after switching it off and on');
  sum = await req('/api/summary');
  ok(sum.j.agents.streamSafe === true && !/alpha|sess-/.test(JSON.stringify(sum.j.agents)), 'I: the summary\'s agents block has no names either');
  // the view for OBS asks with ?safe=1: neutral whatever the settings say
  await set({ streamSafe: false, detail: true }); const open1 = await req("/api/agents"); r = await req('/api/agents?safe=1');
  ok(r.j.streamSafe === true && r.j.detail === false && r.j.agents.length === 8 && !real.test(r.text) && r.j.agents.every((x) => x.detail === null) && lab(r.j.agents) === l1, 'I: ?safe=1: neutral names with every setting open, the same labels', (real.exec(r.text) || [])[0]);
  const after = await req('/api/agents'); ok(real.test(open1.text) && real.test(after.text) && after.j.streamSafe === false && after.j.agents.some((x) => x.detail && x.detail.command), 'I: and the ordinary answer beside it is untouched');
  await set({ streamSafe: false, detail: false });
  r = await req('/api/agents'); ok(!planted.test(r.text) && r.j.agents.every((x) => x.detail === null), 'H: off again: commands and replies are gone at once');

  // ---- J ----
  ok((await req('/api/agents', { headers: { Host: 'evil.test' } })).code === 403, 'J: a foreign Host is refused (DNS rebinding)');
  r = await req('/api/phone/enable', { method: 'POST', headers: { 'X-Pulse': '1' } });
  const code = r.j && r.j.pairing && r.j.pairing.code;
  const pr = await req('/pair', { port: PPORT, method: 'POST', headers: { 'X-Pulse': '1' }, body: { code } });
  const cookie = String((pr.headers && pr.headers['set-cookie']) || '').split(';')[0];
  const ps = await req('/api/summary', { port: PPORT, headers: { Cookie: cookie } });
  ok(ps.code === 200 && ps.j.access.mode === 'phone' && ps.j.agents === null, 'J: a paired phone\'s summary has no agents block', [pr.code, ps.code]);
  ok((await req('/api/agents', { port: PPORT, headers: { Cookie: cookie } })).code === 403 && (await req('/api/agents', { port: PPORT })).code === 401, 'J: /api/agents: 403 for a paired phone, 401 for any other');
  ok((await req('/api/export?format=json', { port: PPORT, headers: { Cookie: cookie } })).j.agents === undefined && (await req('/api/export?format=json')).j.agents === undefined, 'J: nor does a JSON export, on the phone or the PC');
  ok((await req('/api/agents/settings', { port: PPORT, method: 'POST', headers: { Cookie: cookie, 'X-Pulse': '1' }, body: { streamSafe: true } })).code === 403 && conf().agentsStreamSafe === false, 'J: a phone cannot change the settings');
  await req('/api/phone/disable', { method: 'POST', headers: { 'X-Pulse': '1' } });

  // ---- G again: after everything above, with the opt-in used in between ----
  const logs = (await req('/api/logs')).text + slog;
  ok(!planted.test(logs.replace(/\S*claude[\\/]\S*/g, '')), 'G: nothing planted in the server log', (planted.exec(logs) || [])[0]);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]));
  const dirty = walk(HM).filter((f) => /PLANTED|sk-ant|hunter2|server\.js|app\.py/.test(fs.readFileSync(f, 'latin1')));
  ok(dirty.length === 0, 'G: nor in any file of the data folder', dirty);
  await set({ enabled: false });
  ok((await agents()).agents.length === 0 && conf().agents === false, 'B: off again: no agents');

  // ---- K ----
  const L = console.log; console.log = () => {}; const X = require(ROOT + '/server.js'); console.log = L;
  const Z = 'hunter2zebra';
  const signs = ['OPENAI_API_KEY=Z npm test', 'mysql --password Z -h db', 'export GH=ghp_Zabcdefghij1234', '{"client_secret": "Z"}', 'mysql -uroot -pZ db', 'sshpass -p Z ssh h', 'docker login -u bob -p Z ghcr.io', 'az login --service-principal -u a -p Z', 'redis-cli -a Z', 'curl -ubob:Z http://h', 'unzip -P Z a.zip',
    'ssh-keygen -N Z', 'echo Z | sudo -S ls', 'AZURE_KEY=Z', "$env:DB_PW='Z'", 'ConvertTo-SecureString "Z" -AsPlainText', '{\\"password\\":\\"Z\\"}', "password => 'Z'", 'password := "Z"', "CREATE USER a IDENTIFIED BY 'my Z'", '<password>Z</password>', 'curl -H "Cookie: a=x; b=Z"', 'curl -H "Authorization: ApiKey Z"',
    'API key: Z', 'The password is Z.', '**Password:** Z', '| Password | Z |', 'secret key: Z', 'The new token for prod is Z', 'net use z: Z', 'openssl enc -a -k Z', 'pass\u200bword=Z', 'passphrase\nZ', 'docker login --password-stdin <<< Z',
    'Invoke-Sqlcmd -ServerInstance h -Username sa -Password Z -Query x', 'nuget sources add -Name x -Username bob -Password Z', 'keytool -importkeystore -keypass Z', 'plink -pw Z bob@h', 'curl -k -u bob:Z https://h/api', 'wget -N --password Z h', 'gpg -a --passphrase Z x', 'curl --user "bob:Z" https://h', 'curl -su bob:Z https://h', 'http -a bob:Z https://h',
    'curl https://h \\\n  -u bob:Z \\\n  -d x', 'curl -H "Accept: text/html;q=0.9" -u bob:Z https://h', 'mysql -h h -e "select 1; select 2" -pZ', 'os.environ["API_KEY"]="Z"', '[Environment]::SetEnvironmentVariable("API_TOKEN","Z","User")', '{"name":"DB_PASSWORD","value":"Z"}', 'dotnet user-secrets set "Db:Password" "Z"', 'password="ab\\"Z"', "export PASS=$'Z'",
    'let password: string = "Z"', 'const password = process.env.DB_PASSWORD || "Z"', '- **Password** — `Z`', 'Password → Z', '| Username | Password |\n|---|---|\n| admin | Z |', 'Passwords: `ab`, `Z`', 'gh secret set DB_PASSWORD --body "Z"', 'aws ssm put-parameter --name /x/db --value "Z"', 'echo -n "Z" | gcloud secrets create db', 'vault login Z',
    'echo "my|Z" | sudo -S ls', 'sudo -S ls <<EOF\nZ\nEOF', 'psql "postgres://bob:p@ss@Z@db/x"', 'psql postgres://bob:ab/Z@db:5432/x', 'git clone https://me:Z@host.test/r.git', 'Log in with admin / Z', 'recovery code: Z', 'the pin is Z', 'JWT=Z', 'Kennwort: Z', 'PASS1=Z', 'jarsigner -storepass Z a.jar', 'signtool sign /f a.pfx /p Z a.exe', '2FA code: Z', 'keys: Z', 'https://hooks.slack.com/services/T0/B0/Z', 'Z is the password', 'The login:\n\nadmin\n\nZ', 'ｐassword：Z'];
  const leaked = signs.map((f) => f.replace(/Z/g, Z)).filter((f) => String(X.redactAgentText(f, 400)).includes(Z) || String(X.redactAgentCommand(f, 400)).includes(Z));
  ok(leaked.length === 0, 'K: ' + signs.length + ' ways a password turns up in a command or a reply: none shown', leaked);
  const shapes = ['echo AKIAIOSFODNN7EXAMPLE', 'x eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc y', 'mail bob@corp.test now', 'echo 9f86d081884c7d659a2feaa0c55ad015', 'a -----BEGIN RSA PRIVATE KEY----- MIIE x', 'I made wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY for you', 'id 6b1f0c52-91d5-4f7e-8d55-0a1b2c3d4e5f'];
  ok(shapes.every((f) => /\[hidden\]/.test(X.redactAgentText(f, 400)) && !/IOSFOD|JIUzI|bob|9f86|MIIE|K7MDENG|6b1f/.test(X.redactAgentText(f, 400))), 'K: strings that look like a key, an address or an id are hidden wherever they stand', shapes.map((f) => X.redactAgentText(f, 400)));
  const plain = ['npm run build && git status', 'node --test test/unit.js', 'cd web && pwd', 'docker compose up -d', 'grep -rn "useState" src', 'git commit -m "Fix the header layout"', 'cat web/src/sections/Limits.jsx', 'All 42 tests pass: 0 failures.', 'mkdir -p src/a', 'ls /p', 'That took 40k tokens and 3 minutes.', 'I changed the monkey patch in lib.js.'];
  ok(plain.every((f) => X.redactAgentText(f, 400) === f && X.redactAgentCommand(f, 400) === f), 'K: everyday commands and replies are left alone', plain.map((f) => X.redactAgentCommand(f, 400)));
  ok(X.redactAgentText('Build is green.\n\nThe password is x', 400) === 'Build is green. [rest hidden]' && X.redactAgentCommand('/usr/bin/curl -u a:b h', 200) === 'curl [rest hidden]' && X.redactAgentCommand('FOO_KEY=x node a.js', 200) === '[hidden]', 'K: a reply ends before the paragraph, a command after the program');
  let worst = 0; for (const w of ['a', 'token', 'pass', 'token.', 'auth_token_', 'password ', '=', '"', ' -p', '://', ':// ', '://a@', '@', 'a@a.', '[', '/', 'eyJaaaaaa.', '-----BEGIN ', '<<<', 'key ', 'pw`', '1k ', '1 a ', 'sudo -a', 'mysql', 'aA1/', 'c:/']) for (const tail of ['', ' x', '|', '@']) for (const fn of [X.redactAgentText, X.redactAgentCommand]) { const s0 = performance.now(); fn(w.repeat(Math.ceil((fn === X.redactAgentText ? 8192 : 65536) / w.length)).slice(0, 65530) + tail, 400); worst = Math.max(worst, performance.now() - s0); }
  ok(worst < 150, 'K: the longest hostile text takes ' + Math.round(worst) + ' ms at most');
  { const s0 = performance.now(); X.agentProject('/'.repeat(2e5) + 'x'); X.agentFileName('/'.repeat(4000) + 'x'); X.agentToolInfo('shell', '*** Begin Patch\n' + '*** Update File: '.repeat(6e4), 1, false); ok(performance.now() - s0 < 300, 'K: nor do hostile paths and patches (' + Math.round(performance.now() - s0) + ' ms)'); }
  ok(X.agentModelName('acme-prod.anthropic.claude-opus-5-5', true) === 'claude-opus-5-5' && X.agentToolInfo('foo/request_user_input', {}, 1, false).kind === 'other', 'K: stream-safe: the public model id alone; another namespace\'s question tool is not Codex\'s');
  ok(X.redactAgentText('all 42 tests pass and the key point is fine', 200) === 'all 42 tests pass and the key point is fine', 'K: ordinary words are left alone', X.redactAgentText('all 42 tests pass and the key point is fine', 200));
  ok(X.redactAgentText('ls ' + os.homedir() + '/x', 200) === 'ls ~/x', 'K: the home folder becomes ~');
  ok(X.agentFileName('C:\\a\\b\\server.js') === 'server.js' && X.agentFileName('/a/b/') === 'b' && X.agentFileName('/a/sk-ant-api03-abcdefgh.txt') === null && X.agentFileName('https://h/x?token=1') === null && X.agentFileName(5) === null, 'K: base names');
  if (process.platform === 'win32') {
    const h = os.homedir(), un = '/' + h[0].toLowerCase() + h.slice(2).replace(/\\/g, '/');
    ok([un, '/mnt' + un, '\\\\?\\' + h, h.toLowerCase(), h.replace(/\\/g, '/')].every((p) => X.agentProject(p).name === 'Home folder' && X.redactAgentText('ls ' + p + '/x', 400).replace('\\', '/') === 'ls ~/x') && X.redactAgentText('ls ' + h + 'enstein', 400) !== 'ls ~enstein', 'K: the home folder in every spelling Windows shells use');
  }
  ok(X.agentFileName(os.homedir()) === null, 'K: the home folder is not a file name');
  const patch = (f) => info2('apply_patch', '*** Begin Patch\n*** Update File: ' + f + '\n+x\n*** End Patch'), info2 = (t, i) => X.agentActionLabel(X.agentToolInfo(t, i, 1, false), false);
  ok(patch('C:\\work\\acme\\new\\foo.js') === 'Editing foo.js' && patch('src\\routes\\new.js') === 'Editing new.js', 'K: folders that begin with n or r do not cut a Windows path short', patch('C:\\work\\acme\\new\\foo.js'));
  ok(X.agentFileName('/a/\u202egnp.exe') === 'gnp.exe' && X.agentFileName('/a/' + 'n'.repeat(300)).length === 60, 'K: no bidi tricks, 60 characters at most');
  const info = (t, i) => X.agentActionLabel(X.agentToolInfo(t, i, 1, false), false);
  ok(info('mcp__linear__create_issue', {}) === 'Using create_issue' && info('mcp__x__' + 'a b c', {}) === 'Using a tool' && info('Skill', { skill: 'PLANTED' }) === 'Using a skill' && info('WebFetch', { url: 'https://PLANTED' }) === 'Reading a web page' && info(undefined, null) === 'Using a tool', 'K: labels');
  ok(info('shell', JSON.stringify({ command: ['apply_patch', '*** Begin Patch\n*** Update File: a/b/c.rs\n+x'] })) === 'Editing c.rs', 'K: a Codex patch sent through the shell');
  const w = X.agentProject('C:\\r\\Nightglass\\.claude\\worktrees\\office\\web');
  ok(w.name === 'Nightglass' && w.worktree === 'office' && w.key === X.agentProject('C:/r/Nightglass/').key && X.agentProject(os.homedir()).name === 'Home folder' && X.agentProject('').name === null, 'K: a worktree belongs to its repository; the home folder is not named after you', w);
  cleanup();
  process.exit(failed);
})();
JS
node "$TMP/t.js" "$( [ "$T" = "$TMP" ] && echo "$ROOT" || cygpath -m "$ROOT")" "$T"
RC=$?

# ---- M ----
cat > "$TMP/m.mjs" <<'JS'
import { pathToFileURL } from 'node:url';
const M = await import(pathToFileURL(process.argv[2] + '/web/src/agents/model.js').href);
let failed = 0;
const ok = (c, m, extra) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (c || extra === undefined ? '' : '  -> ' + JSON.stringify(extra))); if (!c) failed = 1; };
const T0 = 1.8e12, a = (id, state, o) => ({ id, state, provider: 'claude', project: { id: 'p', name: 'proj' }, title: null, since: null, turnSince: null, lastActivity: T0, action: null, waitingFor: null, ...o });
const ids = (m) => M.orderAgents(m).map((p) => p.agent.id).join('');
let m = M.mergeAgents(null, [a('i', 'idle', { since: T0 - 9e6 }), a('j', 'idle', { since: T0 - 1e6 }), a('t', 'thinking', { turnSince: T0 - 5e4 }), a('b', 'working', { turnSince: T0 - 1e4 }), a('c', 'working', { turnSince: T0 - 9e4 }), a('w', 'waiting', { since: T0 - 1e3 }), a('v', 'waiting', { since: T0 - 6e4 })], T0);
ok(ids(m) === 'vwcbtji', 'M: waiting (longest first), working, thinking, idle (latest first)', ids(m));
// two busy agents flipping between tools and thought for a minute
let t = T0, order = ids(m), moved = 0;
for (let i = 0; i < 40; i++) { t += 1500; m = M.mergeAgents(m, [a('i', 'idle', {}), a('j', 'idle', {}), a('t', i % 3 ? 'thinking' : 'working', {}), a('b', i % 2 ? 'working' : 'thinking', {}), a('c', i % 4 ? 'working' : 'thinking', {}), a('w', 'waiting', {}), a('v', 'waiting', {})], t); if (ids(m) !== order) { moved++; order = ids(m); } }
ok(moved === 0, 'M: nobody moves while busy agents flip between working and thinking', moved);
ok(M.orderAgents(m).find((p) => p.agent.id === 'b').agent.state === 'working', 'M: the state shown is still the latest one');
m = M.mergeAgents(m, [a('t', 'waiting', { since: t }), a('b', 'working', {}), a('c', 'working', {}), a('v', 'working', {})], t += 1500);
ok(ids(m).startsWith('wt') && M.orderAgents(m).find((p) => p.agent.id === 'v').slot === 'working', 'M: starting to wait and being answered move at once', ids(m));
ok(m.has('w') && !M.mergeAgents(m, [a('t', 'waiting')], t + 1500).has('w'), 'M: a session missing from one answer stays, from two it is gone');
m = M.mergeAgents(null, [a('x', 'working', { turnSince: t - 5e3 })], t); const rank = m.get('x').at; let left = 0;
for (let d = 1500; d <= 66000 && !left; d += 1500) { m = M.mergeAgents(m, [a('x', 'thinking')], t + d); if (m.get('x').slot === 'thinking') left = d; }
ok(left > 60000 && left < 63001 && m.get('x').at === rank, 'M: thought that holds for a minute does move the row, with its rank kept', left);
m = M.mergeAgents(M.mergeAgents(null, [a('x', 'working')], t), [a('x', 'idle')], t + 1500);
ok(M.mergeAgents(m, [a('x', 'idle')], t - 36e5).get('x').slot === 'idle', 'M: a clock set back leaves no row stuck in the wrong group');
ok(M.stateWord(a('q', 'waiting', { waitingFor: 'question' })) === 'Needs your answer' && M.stateWord(a('q', 'waiting')) === 'Waiting on you' && M.stateWord(a('q', 'odd')) === 'Idle', 'M: words for a state');
ok(M.agentTime(a('q', 'working', { since: T0 }), T0 + 5) === null && M.agentTime(a('q', 'working', { turnSince: T0 }), T0 + 9e4).label === 'this turn', 'M: no turn start in the log, no time shown');
ok([5e3, 185e3, 39e5, 1.9e8].map(M.shortDur).join() === '5s,3m,1h 05m,2d 4h', 'M: durations', [5e3, 185e3, 39e5, 1.9e8].map(M.shortDur));
ok(M.headline({ total: 3, waiting: 1, working: 1, thinking: 0, idle: 1 }) === '1 agent is waiting on you' && M.headline({ total: 0 }) === 'No live agents', 'M: the headline');
const sc = (x, late) => M.screenText(x, T0, late), act = (label, more) => ({ kind: 'edit', label, more: more || 0 });
let z = sc(a('q', 'working', { turnSince: T0 - 3e4, action: act('Editing a.js', 2), subagents: 2, shortId: 'abcd1234' }));
ok(z.name === 'proj' && z.sub === 'abcd1234' && z.line === 'Editing a.js + 2 more' && z.foot === 'this turn under a minute · 2 helpers', 'M: a monitor, working', z);
z = sc(a('q', 'waiting', { since: T0 - 3e5, waitingFor: 'permission', title: 'Fix it', action: act('Running a command') }));
ok(z.name === 'Fix it' && z.word === 'Waiting on you' && z.line === 'Running a command' && z.foot === 'waiting 5m', 'M: a monitor, waiting for permission', z);
z = sc(a('q', 'waiting', { waitingFor: 'question', action: act('Asking you a question') }));
ok(z.line === 'Needs your answer' && sc(a('q', 'idle'), true).word === 'Last seen', 'M: a monitor, waiting for an answer, and one from an old answer', z);

// ---- O: seats and looks ----
const P = await import(pathToFileURL(process.argv[2] + '/web/src/office/plan.js').href);
const g = (id, p) => ({ id, project: p ? { id: p } : null });
const seats = (plan) => { const o = {}; plan.rows.forEach((row, y) => row.forEach((r, x) => r.seats.forEach((s, i) => { if (s) o[s] = [y, x, i].join(); }))); return o; };
const spots = (plan) => { const m = P.measure(plan), o = {}; for (const [k, d] of m.desks) o[k] = [d.x + m.w / 2, d.z + m.d / 2].map((v) => v.toFixed(3)).join(); return o; };
const same = (x, y, ids2) => ids2.every((i) => x[i] === y[i]);
let crowd = Array.from({ length: 11 }, (_, i) => g('a' + i, i === 10 ? null : 'p' + (i % 5))), plan = P.arrange(P.emptyPlan(), crowd), was = seats(plan);
ok(Object.keys(was).length === 11 && plan.rows.flat().length === 6, 'O: a room a project, one for agents without a project, a seat for everybody', plan);
ok(same(was, seats(P.arrange(plan, crowd.slice().reverse())), crowd.map((x) => x.id)), 'O: the same agents in another order keep their seats');
let on = spots(plan), fewer = crowd.filter((_, i) => i !== 0 && i !== 3); plan = P.arrange(plan, fewer);
ok(same(was, seats(plan), fewer.map((x) => x.id)) && same(on, spots(plan), fewer.map((x) => x.id)), 'O: nobody moves when others leave');
let moves = 0; for (let k = 0; k < 40; k++) { // a big room empties, and random others: whoever stays keeps the very same place
  const all = Array.from({ length: 24 }, (_, i) => g('r' + i, i < 6 ? 'big' : 'p' + (i * (k + 3)) % 9)), one = P.arrange(P.emptyPlan(), all), stay = all.filter((_, i) => i === 0 || (i > 5 && (i * 7 + k * 5) % 3)), x = spots(one), y = spots(P.arrange(one, stay));
  moves += stay.filter((a) => x[a.id] !== y[a.id]).length;
}
ok(moves === 0, 'O: nor by a step on the floor, whoever leaves', moves);
plan = P.arrange(plan, fewer.concat(g('n1', 'p0'), g('n2', 'new')));
ok(same(was, seats(plan), fewer.map((x) => x.id)) && seats(plan).n1 === was.a0, 'O: nobody moves when others arrive, and an empty seat is used first', [was, seats(plan)]);
crowd = fewer.concat(g('n1', 'p0'), g('n2', 'new')); was = seats(plan);
const safe = crowd.map((x) => (x.project ? g(x.id, 'project-' + x.project.id) : x)), masked = P.arrange(plan, safe);
ok(same(was, seats(masked), crowd.map((x) => x.id)) && masked.rows.flat().some((r) => r.key === 'project-new'), 'O: Stream-safe renames the rooms and moves nobody');
const big = P.arrange(P.emptyPlan(), Array.from({ length: 60 }, (_, i) => g('b' + i, 'q' + (i * i) % 13))), geo = P.measure(big);
const hit = (x, y) => Math.abs(x.x - y.x) < (x.w + y.w) / 2 - 0.01 && Math.abs(x.z - y.z) < (x.d + y.d) / 2 - 0.01;
ok(geo.desks.size === 60 && !geo.rooms.some((x, i) => geo.rooms.some((y, j) => i < j && hit(x, y))) && geo.rooms.every((r) => Math.abs(r.x) + r.w / 2 <= geo.w / 2 && Math.abs(r.z) + r.d / 2 <= geo.d / 2), 'O: sixty agents: no room overlaps another or the walls', [geo.w, geo.d]);
const d = Array.from(geo.desks.values()); ok(!d.some((x, i) => d.some((y, j) => i < j && Math.hypot(x.x - y.x, x.z - y.z) < 2.9)), 'O: and no desk another');
ok(P.arrange(big, []).rows.length === 0, 'O: an empty office has no rooms');
const looks = new Set(Array.from({ length: 200 }, (_, i) => JSON.stringify({ ...P.look('agent-' + i), beat: 0 })));
ok(looks.size > 170 && JSON.stringify(P.look('x')) === JSON.stringify(P.look('x')), 'O: a look of its own for nearly everybody, the same one every time', looks.size);
process.exit(failed);
JS
node "$TMP/m.mjs" "$ROOT" || RC=1

# ---- N ----
PWMOD=${PLAYWRIGHT_MODULE:-}
[ -z "$PWMOD" ] && PWMOD=$(cd "$ROOT" && node -e 'try { console.log(require.resolve("playwright")) } catch (_) {}' 2>/dev/null)
if [ -z "$PWMOD" ]; then
  echo "SKIP  N: Playwright not found (set PLAYWRIGHT_MODULE)"
else
cat > "$TMP/n.mjs" <<'JS'
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
const [ROOT, T, PWMOD, CHROME] = process.argv.slice(2);
let failed = 0;
const ok = (c, m, extra) => { console.log((c ? 'PASS  ' : 'FAIL  ') + 'N: ' + m + (c || extra === undefined ? '' : '  -> ' + JSON.stringify(extra))); if (!c) failed = 1; };
if (path.resolve(os.homedir()).toLowerCase() !== path.resolve(T + '/prof').toLowerCase()) { console.log('FAIL  os.homedir() is not the fake home: refusing to run'); process.exit(1); }
try { await fetch('http://127.0.0.1:5203/api/health', { signal: AbortSignal.timeout(3000) }); console.log('FAIL  port 5203 is in use'); process.exit(1); } catch { /* free */ }
const pw = await import(pathToFileURL(PWMOD).href), chromium = pw.chromium || pw.default.chromium;
let br;
try { br = await chromium.launch({ ...(CHROME ? { executablePath: CHROME } : {}), args: ['--no-sandbox', '--disable-gpu'] }); } catch (e) { console.log('SKIP  N: Chromium did not launch (' + String(e.message).split('\n')[0] + ')'); process.exit(0); }
const X = T + '/n', CL = X + '/claude', PORT = 5203, B = 'http://127.0.0.1:' + PORT + '/';
for (const d of [X + '/home', CL + '/projects/p', CL + '/sessions']) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(X + '/home/config.json', '{}');
const line = (o) => JSON.stringify(o) + '\n', iso = (ms) => new Date(Date.now() - ms).toISOString();
const live = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e3)'], { stdio: 'ignore' }); // a live pid
const sid = '11112222-3333-4444-5555-666677778888', cwd = X + '/secret-client';
fs.writeFileSync(CL + '/projects/p/' + sid + '.jsonl', line({ type: 'user', timestamp: iso(60000), sessionId: sid, cwd, message: { role: 'user', content: 'PLANTED prompt' } })
  + line({ type: 'assistant', timestamp: iso(50000), sessionId: sid, cwd, message: { id: 'm1', role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: cwd + '/plan-x.js' } }], usage: { input_tokens: 10, output_tokens: 20 } } }));
const state = (status) => fs.writeFileSync(CL + '/sessions/' + live.pid + '.json', JSON.stringify({ pid: live.pid, sessionId: sid, cwd, status, statusUpdatedAt: Date.now() }));
state('busy');
const env = { ...process.env, BURNGLASS_HOME: X + '/home', CLAUDE_DIR: CL, CODEX_DIR: X + '/none', ANTIGRAVITY_DIR: X + '/none', PULSE_NO_TRAY_SPAWN: '1', PULSE_NO_STRIP_SPAWN: '1', PULSE_IMAGE_CHECK: 'off', PULSE_STARTUP_STUB: X + '/startup.json' };
const srv = spawn(process.execPath, [ROOT + '/server.js', '--port', String(PORT), '--no-update-check', '--no-open'], { env, stdio: 'ignore' });
try {
  for (let i = 0; i < 60; i++) { try { await fetch(B + 'api/health'); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  const page = await (await br.newContext({ viewport: { width: 1280, height: 860 } })).newPage(), errs = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errs.push(e.message));
  const js = []; page.on('request', (r) => { if (/assets\/.*\.js|api\/summary/.test(r.url())) js.push(r.url()); });
  const icon = page.locator('.rnav a[href="#agents"]'), card = () => page.waitForSelector('.ag-card');
  const all = () => page.evaluate(() => document.title + document.body.outerHTML);
  await page.goto(B); await page.waitForSelector('#system');
  ok(await icon.count() === 0 && !js.some((u) => /Agents-/.test(u)), 'off: no icon in the rail, and its code is not loaded');
  await page.getByRole('switch', { name: 'Agents (experimental)' }).click(); await icon.waitFor();
  ok(JSON.parse(fs.readFileSync(X + '/home/config.json', 'utf8')).agents === true, 'the System switch turns it on and the icon appears');
  js.length = 0; await icon.click(); await card(); await page.waitForTimeout(1600);
  let t = await all();
  ok(/secret-client/.test(t) && /Editing plan-x\.js/.test(t) && !/PLANTED/.test(t), 'project, action and file name, never the prompt');
  ok(!js.some((u) => /summary/.test(u)), 'the page never asks for the usage summary', js);
  const t0 = Date.now(); state('waiting'); await page.waitForSelector('.ag-card.waiting');
  ok(Date.now() - t0 < 2600 && /^\(1\) Agents/.test(await page.title()) && /Needs your permission/.test(await all()), 'waiting shows within ~2 s, in words and in the title', Date.now() - t0);
  const safe = page.getByRole('switch', { name: 'Stream-safe' }), REAL = /secret-client|plan-x|11112222/;
  await safe.click();
  await page.evaluate((re) => { window.leak = 0; const look = () => { if (new RegExp(re).test(document.title + document.body.outerHTML)) window.leak++; }; requestAnimationFrame(() => { look(); new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true }); }); }, REAL.source);
  await page.waitForFunction(() => /Project A/.test(document.body.innerText)); await page.waitForTimeout(1600);
  ok(await page.evaluate(() => window.leak) === 0 && !REAL.test(await all()), 'stream-safe: no real name anywhere from the click on');
  const onSwitch = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') === 'Stream-safe');
  await safe.click();
  ok(await page.getByRole('alertdialog').count() === 1, 'the question is announced as one'); await page.keyboard.press('Escape');
  ok(await page.getByRole('alertdialog').count() === 0 && await onSwitch(), 'Escape keeps the names hidden and gives the keyboard back to the switch');
  await safe.click(); await page.keyboard.press('Enter');
  ok(await safe.getAttribute('aria-checked') === 'true' && !REAL.test(await all()), 'turning it off asks first, and Enter keeps the names hidden');
  await page.reload(); await card(); ok(!REAL.test(await all()), 'and it holds over a reload');
  // a second window: hidden while the first one switches names on and off again
  const two = await page.context().newPage(); await two.goto(B + '#agents'); await two.waitForSelector('.ag-card');
  const post = (body) => fetch(B + 'api/agents/settings', { method: 'POST', headers: { 'X-Pulse': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const hide = (h) => two.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  const shown = () => two.evaluate((re) => { const r = document.querySelector('.ag-row'); return !!r && getComputedStyle(r).opacity !== '0' && new RegExp(re).test(document.body.innerText); }, REAL.source);
  await safe.click(); await page.getByRole('button', { name: 'Show names' }).click(); await page.waitForFunction(() => /secret-client/.test(document.body.innerText));
  ok(await onSwitch() && await two.waitForFunction(() => /secret-client/.test(document.body.innerText)).then(shown), 'names come back in every window once that is confirmed');
  await hide(true); await two.waitForTimeout(100); await post({ streamSafe: true });
  let slow = true; await two.route('**/api/agents', async (r) => { if (slow) await new Promise((x) => setTimeout(x, 700)); await r.continue().catch(() => {}); });
  await hide(false); let bad = 0; for (let i = 0; i < 12; i++) { if (await shown()) bad++; await two.waitForTimeout(100); }
  ok(bad === 0 && /Project A/.test(await two.locator('body').innerText()), 'a window that was hidden meanwhile comes back without the old names', bad);
  slow = false; await two.unroute('**/api/agents'); await post({ streamSafe: false }); await two.waitForFunction(() => /secret-client/.test(document.body.innerText)); await page.waitForFunction(() => /secret-client/.test(document.body.innerText));
  // the save takes a second: the names go in both windows at once and stay away
  await page.route('**/api/agents/settings', async (r) => { await new Promise((x) => setTimeout(x, 2500)); await r.continue().catch(() => {}); });
  await safe.click(); await page.waitForTimeout(150); bad = 0;
  for (let i = 0; i < 24; i++) { if (await shown() || REAL.test(await all()) || await safe.getAttribute('aria-checked') !== 'true') bad++;
    if (i === 3) await page.evaluate(() => { const c = new BroadcastChannel('pulse-agents'); c.postMessage({ done: null }); c.close(); }); // another change saved meanwhile
    if (i === 6) { await page.evaluate(() => { location.hash = ''; }); await page.waitForTimeout(150); await page.evaluate(() => { location.hash = '#agents'; }); await page.waitForSelector('.agents-page'); break; }
    await page.waitForTimeout(100); }
  for (let i = 0; i < 12; i++) { if (await shown() || REAL.test(await all())) bad++; await page.waitForTimeout(100); }
  ok(bad === 0, 'a slow save: no name comes back in this window or the other one, nor on leaving the page and opening it again', bad);
  await page.unroute('**/api/agents/settings'); await page.waitForFunction(() => /Project A/.test(document.body.innerText)); await two.close();
  // an opened reply stays open, and keeps the keyboard, when its agent changes group
  fs.appendFileSync(CL + '/projects/p/' + sid + '.jsonl', line({ type: 'assistant', timestamp: iso(0), sessionId: sid, cwd, message: { id: 'm2', role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'text', text: 'The first part is done.' }], usage: { input_tokens: 10, output_tokens: 20 } } }));
  await post({ streamSafe: false, detail: true }); const open = page.locator('.ag-open'); await open.waitFor(); await open.focus(); await page.keyboard.press('Enter');
  state('idle'); await page.waitForSelector('.ag-group.idle .ag-card');
  ok(await page.locator('.ag-detail').count() === 1 && await page.evaluate(() => document.activeElement.classList.contains('ag-open')), 'an opened command stays open when its agent moves, and the keyboard stays with it');
  await post({ streamSafe: true, detail: false }); state('waiting'); await page.waitForFunction(() => /Project A/.test(document.body.innerText) && document.querySelector('.ag-card.waiting'));
  for (const w of [320, 380, 3840]) { await page.setViewportSize({ width: w, height: 900 }); ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), w + ' px: no sideways scroll'); }
  await page.route('**/api/agents', (r) => r.fulfill({ status: 403, body: '{}' })); await page.reload();
  ok(await page.getByText('Agents stays on your PC').waitFor().then(() => true, () => false), 'a phone gets a plain answer'); await page.unroute('**/api/agents');
  await page.reload(); await card(); srv.kill(); await page.waitForSelector('.ag-card.late');
  const late = /Last seen/.test(await page.locator('.ag-head').innerText()) && !/^\(/.test(await page.title()); ok(late, 'server gone: the last answer, marked as such, and no count in the title');
  await safe.click(); await page.getByRole('button', { name: 'Show names' }).click(); await page.getByText('Couldn’t save that').waitFor(); await page.waitForTimeout(300);
  t = await page.locator('.content').innerText(); ok(/Can’t reach/.test(t) && !/Looking for|Showing what/.test(t) && await safe.getAttribute('aria-checked') === 'true', 'a save that fails: the page says so once, and the switch shows what is so', t);
  // opened while the server is down, and again once it is back
  const page2 = await page.context().newPage(); let down = true;
  await page2.route(B + '**', (r) => { const u = r.request().url(); return down && /Agents-/.test(u) ? r.abort() : /\/assets\//.test(u) ? r.fulfill({ path: ROOT + '/web/dist/assets/' + u.split('/').pop() }) : /\/api\//.test(u) ? r.fulfill({ status: 500, body: '{}' }) : r.fulfill({ path: ROOT + '/web/dist/index.html' }); });
  await page2.goto(B + '#agents'); const said = await page2.getByText('This page couldn’t load').waitFor().then(() => true, () => false); down = false;
  await page2.evaluate(() => { location.hash = ''; }); await page2.waitForTimeout(200); await page2.evaluate(() => { location.hash = '#agents'; });
  ok(said && await page2.waitForSelector('.agents-page').then(() => page2.evaluate(() => getComputedStyle(document.querySelector('.ag-top')).position === 'sticky'), () => false), 'a page that could not load says so, and opening it again tries again');
  ok(errs.length === 0, 'no page errors', errs);
} catch (e) { ok(false, 'ran to the end', String(e.message).split('\n')[0]); }
await br.close(); srv.kill(); live.kill();
process.exit(failed);
JS
  node "$TMP/n.mjs" "$ROOT" "$T" "$PWMOD" "${PW_CHROMIUM:-$([ -x /opt/pw-browsers/chromium ] && echo /opt/pw-browsers/chromium)}" || RC=1

# ---- P: the office, drawn by the processor (SwiftShader), never a graphics card ----
cat > "$TMP/p.mjs" <<'JS'
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
const [ROOT, T, PWMOD, CHROME] = process.argv.slice(2);
let failed = 0;
const ok = (c, m, extra) => { console.log((c ? 'PASS  ' : 'FAIL  ') + 'P: ' + m + (c || extra === undefined ? '' : '  -> ' + JSON.stringify(extra))); if (!c) failed = 1; };
if (path.resolve(os.homedir()).toLowerCase() !== path.resolve(T + '/prof').toLowerCase()) { console.log('FAIL  os.homedir() is not the fake home: refusing to run'); process.exit(1); }
try { await fetch('http://127.0.0.1:5203/api/health', { signal: AbortSignal.timeout(3000) }); console.log('FAIL  port 5203 is in use'); process.exit(1); } catch { /* free */ }
const pw = await import(pathToFileURL(PWMOD).href), chromium = pw.chromium || pw.default.chromium;
const SOFT = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const launch = (args) => chromium.launch({ ...(CHROME ? { executablePath: CHROME } : {}), args: ['--no-sandbox', '--disable-gpu', ...args] });
let br;
try { br = await launch(SOFT); } catch (e) { console.log('SKIP  P: Chromium did not launch (' + String(e.message).split('\n')[0] + ')'); process.exit(0); }
const X = T + '/p', CL = X + '/claude', PORT = 5203, B = 'http://127.0.0.1:' + PORT + '/';
for (const d of [X + '/home', CL + '/projects/p', CL + '/sessions']) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(X + '/home/config.json', '{"agents":true}');
const line = (o) => JSON.stringify(o) + '\n', iso = (ms) => new Date(Date.now() - ms).toISOString();
// three live sessions in two folders
const people = [['secret-client', 'busy'], ['secret-client', 'waiting'], ['other-client', 'idle']].map(([dir, status], i) => {
  const live = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e3)'], { stdio: 'ignore' }), sid = String(i + 1).repeat(8) + '-3333-4444-5555-666677778888', cwd = X + '/' + dir;
  fs.writeFileSync(CL + '/projects/p/' + sid + '.jsonl', line({ type: 'user', timestamp: iso(60000), sessionId: sid, cwd, message: { role: 'user', content: 'PLANTED prompt' } })
    + line({ type: 'assistant', timestamp: iso(50000), sessionId: sid, cwd, message: { id: 'm' + i, role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'tool_use', id: 't' + i, name: 'Edit', input: { file_path: cwd + '/plan-x.js' } }], usage: { input_tokens: 10, output_tokens: 20 } } }));
  const file = CL + '/sessions/' + live.pid + '.json', set = (st) => fs.writeFileSync(file, JSON.stringify({ pid: live.pid, sessionId: sid, cwd, status: st, statusUpdatedAt: Date.now() }));
  set(status); return { live, set, end: () => { fs.unlinkSync(file); live.kill(); } };
});
const env = { ...process.env, BURNGLASS_HOME: X + '/home', CLAUDE_DIR: CL, CODEX_DIR: X + '/none', ANTIGRAVITY_DIR: X + '/none', PULSE_NO_TRAY_SPAWN: '1', PULSE_NO_STRIP_SPAWN: '1', PULSE_IMAGE_CHECK: 'off', PULSE_STARTUP_STUB: X + '/startup.json' };
const srv = spawn(process.execPath, [ROOT + '/server.js', '--port', String(PORT), '--no-update-check', '--no-open'], { env, stdio: 'ignore' });
const REAL = /secret-client|other-client|plan-x|PLANTED|11111111|22222222/;
try {
  for (let i = 0; i < 60; i++) { try { await fetch(B + 'api/health'); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 } }), page = await ctx.newPage(), errs = [], got = [];
  page.setDefaultTimeout(15000); page.on('pageerror', (e) => errs.push(e.message));
  page.on('request', (r) => got.push(r.url()));
  // everything painted on a canvas, every picture drawn, and whether it can be seen
  await ctx.addInitScript(() => {
    window.notes = 0; const osc = BaseAudioContext.prototype.createOscillator; BaseAudioContext.prototype.createOscillator = function () { window.notes++; return osc.call(this); };
    try { if (!localStorage.getItem('pulse-graphics')) localStorage.setItem('pulse-graphics', 'rich'); } catch (_) { /* about:blank */ }
    const log = window.log = [], text = CanvasRenderingContext2D.prototype.fillText, clear = WebGL2RenderingContext.prototype.clear;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { log.push('paint ' + t); return text.call(this, t, ...r); };
    window.ctxs = new Set(); window.pics = 0;
    WebGL2RenderingContext.prototype.clear = function (m) { if (!window.ctxs.has(this)) window.ctxs.add(this); window.pics++; if (log[log.length - 1] !== 'draw') log.push('draw'); return clear.call(this, m); };
  });
  const pics = (ms) => page.evaluate(async (t) => { const n = window.pics; await new Promise((r) => setTimeout(r, t)); return window.pics - n; }, ms);
  const painted = () => page.evaluate(() => window.log.filter((l) => l !== 'draw').map((l) => l.slice(6)).join('|'));
  await page.goto(B + '#agents'); await page.waitForSelector('.ag-card');
  ok(!got.some((u) => /Office-/.test(u)), 'the 3D code is not loaded before the office is opened');
  await page.getByRole('link', { name: 'Open the office' }).click(); await page.waitForSelector('.of-stage canvas'); await page.waitForTimeout(1200);
  let t = await painted();
  ok(got.some((u) => /Office-/.test(u)) && !got.some((u) => /api\/summary/.test(u)) && got.every((u) => u.startsWith(B) || u.startsWith('blob:') || u.startsWith('data:')), 'opened from Agents; no usage summary, nothing from outside', got.filter((u) => !u.startsWith(B)));
  ok(/secret-client/.test(t) && /Editing plan-x\.js/.test(t) && /Waiting on you/.test(t) && !/PLANTED/.test(t), 'monitors show project, state, action and file name, never the prompt', t);
  ok(await page.locator('.of-tags span').count() === 2 && await page.locator('.of-row').count() === 3 && /^\(1\) Agent Office/.test(await page.title()), 'a room a project, a list with everybody, the count in the title');
  // the theme button: the picture changes with the page (a pixel of the empty corner)
  const corner = async () => { const p = await page.screenshot({ clip: { x: 1270, y: 740, width: 2, height: 2 } }); return page.evaluate(async (b) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas').getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 1, 1).data[0]; }, p.toString('base64')); };
  const lit = {}; for (let i = 0; i < 2; i++) { const b = page.getByRole('button', { name: /^Switch to/ }), to = (await b.getAttribute('aria-label')).split(' ').pop(); await b.click(); await page.waitForTimeout(400); lit[to] = await corner(); }
  ok(lit.light > 180 && lit.dark < 60, 'the theme button repaints the office in the theme it switches to', lit);
  // how often it draws
  const calm = await pics(2000); ok(calm > 4 && calm <= 28, 'nobody at the controls: small movements only, about 12 pictures a second', calm);
  const hide = (h) => page.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await hide(true); const off = await pics(1200); await hide(false); ok(off === 0, 'a hidden tab draws nothing', off);
  await page.waitForFunction(() => !document.querySelector('.of-stage.veiled')); await page.getByRole('button', { name: 'Settings and keys' }).click();
  await page.getByRole('switch', { name: 'Small movements' }).click(); await page.waitForTimeout(400); const still = await pics(1500);
  ok(still <= 1, 'small movements off: it draws only when something changes', still); await page.keyboard.press('Escape');
  // keys
  await page.locator('.of-stage canvas').focus(); await page.keyboard.press('n'); await page.waitForSelector('.of-focus');
  ok(/Needs your permission|Waiting on you/.test(await page.locator('.of-focus').innerText()), 'N opens the waiting agent in a readable panel');
  const view = () => page.evaluate(() => document.querySelector('.of-bar [aria-checked="true"]').textContent), n0 = await page.evaluate(() => window.pics);
  await page.keyboard.press('v'); ok(await view() === 'Walk' && await page.locator('.of-dir').count() === 0, 'V goes for a walk, and the list makes room');
  await page.keyboard.down('w'); await page.waitForTimeout(400); await page.keyboard.up('w'); ok(await page.evaluate(() => window.pics) > n0, 'W walks');
  await page.keyboard.down('q'); const per = await page.evaluate(() => new Promise((res) => { const n = window.pics; let i = 0; const k = () => { if (++i < 60) requestAnimationFrame(k); else res((window.pics - n) / i); }; requestAnimationFrame(k); })); await page.keyboard.up('q');
  ok(per > 0.5 && per < 1.15, 'turning past desks: one picture a frame, never two loops', per);
  await page.keyboard.press('Escape'); const a1 = await page.locator('.of-focus').count(); await page.keyboard.press('Escape'); const a2 = await view(); await page.keyboard.press('Escape'); await page.waitForSelector('.agents-page');
  ok(a1 === 0 && a2 === 'Overview', 'Escape: the panel, then the walk, then back to Agents', [a1, a2]);
  ok(await page.evaluate(() => window.ctxs.size > 0 && Array.from(window.ctxs).every((c) => c.isContextLost()) && !document.querySelector('canvas')) && await pics(700) === 0, 'closed: the graphics memory is given back and nothing is drawn');
  // the list alone, from the keyboard
  await page.goto(B + '#office'); const row = page.locator('.of-row').nth(1); await row.focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.of-focus'); await page.waitForTimeout(200);
  const inPanel = await page.evaluate(() => document.activeElement.classList.contains('of-focus')); await page.keyboard.press('Escape');
  ok(inPanel && await row.evaluate((el) => el === document.activeElement), 'from the list: Enter moves to the panel, Escape back to the same row');
  // the extras: the wall display and the tone
  const tag = page.locator('.of-tags b'), sw = (name) => page.getByRole('switch', { name }), gear = page.getByRole('button', { name: 'Settings and keys' });
  await page.waitForFunction(() => window.log.includes('paint Today')); ok(/^Today <?\$\d/.test(await tag.textContent()) && got.filter((u) => /statusline/.test(u)).length <= 4, 'the wall shows what today cost', await tag.textContent());
  await page.waitForTimeout(800); await page.locator('.of-stage canvas').focus(); await page.keyboard.press('b'); await page.waitForTimeout(1000); const near = await page.locator('.of-tags').isHidden(); await page.keyboard.press('o'); await page.waitForTimeout(1000);
  ok(near && await tag.isVisible(), 'B goes up to it, O back to the whole office');
  await gear.click(); await sw('Wall display').click(); const bareWall = await tag.isHidden(); await page.reload(); await page.waitForSelector('.of-tags span'); await page.waitForTimeout(600);
  ok(bareWall && await tag.isHidden(), 'the wall can be left bare, and stays so over a reload'); await gear.click(); await sw('Wall display').click(); await tag.waitFor();
  await page.waitForTimeout(300); ok(await page.evaluate(() => window.notes) === 0, 'no sound until it is turned on'); await sw('Sound').click(); await page.waitForFunction(() => window.notes === 2).catch(() => {}); ok(await page.evaluate(() => window.notes) === 2, 'turning the sound on plays it once');
  people[2].set('waiting'); await page.waitForFunction(() => document.querySelectorAll('.of-row.waiting').length === 2); await page.waitForTimeout(500); const heard = await page.evaluate(() => window.notes); await page.waitForTimeout(3500);
  ok(heard === 4 && await page.evaluate(() => window.notes) === 4, 'one tone when an agent starts waiting, none for those that still wait', heard); people[2].set('idle'); await page.waitForFunction(() => document.querySelectorAll('.of-row.waiting').length === 1); await page.keyboard.press('Escape');
  // stream-safe: from the click on, no real name is painted, and the picture is
  // only seen again once it was drawn with the new names
  await page.waitForTimeout(800); await page.evaluate(() => { window.log.length = 0; window.first = null; const s = document.querySelector('.of-stage'); let gone = false;
    const look = () => { const v = getComputedStyle(s).visibility; if (v === 'hidden') gone = true; else if (gone && !window.first) window.first = window.log.slice(); requestAnimationFrame(look); }; look(); });
  let go; const held = new Promise((r) => { go = r; }); await page.route('**/api/agents/settings', async (r) => { await held; await r.continue(); });
  await page.getByRole('switch', { name: 'Stream-safe' }).click(); await page.waitForTimeout(60);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.of-stage canvas')).visibility) === 'hidden', 'stream-safe: the picture goes before the server has answered');
  await page.waitForTimeout(300); go(); await page.waitForFunction(() => window.first); await page.waitForTimeout(1700);
  const first = await page.evaluate(() => window.first); t = await painted();
  ok(!REAL.test(t) && first.includes('paint Project A') && first.includes('paint Project B') && first[first.length - 1] === 'draw', 'and comes back with neutral names only', first);
  ok(await tag.isHidden() && !(await tag.textContent()), 'and with a bare wall');
  ok(!REAL.test(await page.evaluate(() => document.title + document.body.outerHTML)), 'and no real name is left on the page');
  const box = () => page.evaluate(() => sessionStorage.getItem('pulse-office-plan')); ok(!/client|Project/.test(await box()), 'the saved seats hold no names', await box());
  // a hidden tab keeps asking in this mode, and still draws nothing
  await hide(true); await page.waitForTimeout(150); const p0 = await page.evaluate(() => window.pics); people[2].set('busy'); await page.waitForFunction(() => document.querySelectorAll('.of-row.idle').length === 0);
  ok(await page.evaluate(() => window.pics) === p0, 'stream-safe in a hidden tab: a change is not drawn'); people[2].set('idle'); await page.waitForFunction(() => document.querySelectorAll('.of-row.idle').length === 1); await hide(false); await page.waitForFunction(() => !document.querySelector('.of-stage.veiled'));
  // coming and going
  const ids = JSON.parse(await box()).rows.flat().map((r) => r.seats); people[2].end(); await page.waitForFunction(() => document.querySelectorAll('.of-tags span').length === 1, null, { timeout: 9000 });
  const seat = async () => { const p = JSON.parse(await box()).rows.flat()[0].seats; return p; }, mine = ids[0].slice();
  ok(JSON.stringify(await seat()) === JSON.stringify(mine), 'an ended session leaves, the others keep their seats', [mine, await seat()]);
  people[1].end(); await page.waitForFunction(() => document.querySelectorAll('.of-row').length === 1, null, { timeout: 9000 }); await page.reload(); await page.waitForSelector('.of-tags span');
  ok(JSON.stringify(await seat()) === JSON.stringify([null, mine[1]]), 'over a reload too, beside an empty desk', [mine, await seat()]);
  people[0].set('waiting'); const t0 = Date.now(); await page.waitForFunction(() => document.querySelectorAll('.of-row.waiting').length === 1); ok(Date.now() - t0 < 2600, 'a new state is there within ~2 s', Date.now() - t0);
  for (const w of [320, 380, 1024, 3840]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(200); const o = await page.evaluate(() => { const b = document.querySelector('.of-bar').getBoundingClientRect(); return document.documentElement.scrollWidth <= document.documentElement.clientWidth && b.left >= 0 && b.right <= innerWidth && document.querySelector('.of-bar').scrollWidth <= document.querySelector('.of-bar').clientWidth; }); ok(o, w + ' px: everything within the window'); }
  await page.setViewportSize({ width: 600, height: 800 }); await page.getByRole('button', { name: /show the list/ }).click(); await page.waitForTimeout(200); await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(200); await page.locator('.of-stage canvas').focus(); await page.keyboard.press('v');
  ok(await view() === 'Walk', 'a window made wider with the list open: the keys still work'); await page.keyboard.press('v');
  // the graphics card takes its memory back
  await page.evaluate(() => { const c = document.querySelector('.of-stage canvas'); c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); });
  ok(await page.getByText('The office stopped drawing').waitFor().then(() => true, () => false), 'a lost graphics context is explained, with a way to Agents');
  const n1 = await page.evaluate(() => window.pics); await page.getByRole('button', { name: 'Try again' }).click(); await page.waitForSelector('.of-tags span'); ok(await page.evaluate(() => window.pics) > n1, 'and it can be tried again');
  for (let i = 0; i < 6; i++) { await page.evaluate(() => { location.hash = '#agents'; }); await page.waitForSelector('.agents-page'); await page.evaluate(() => { location.hash = '#office'; }); await page.waitForSelector('.of-stage canvas'); }
  ok(await page.evaluate(() => document.querySelectorAll('canvas').length === 1 && Array.from(window.ctxs).filter((c) => !c.isContextLost()).length <= 1), 'opened and closed six more times: never more than one context');
  await page.evaluate(() => localStorage.removeItem('pulse-office-still')); await page.reload(); await page.waitForSelector('.of-tags span'); await page.waitForTimeout(700); ok(await pics(1500) > 4, 'small movements are on again, so the next two mean something');
  await page.evaluate(() => localStorage.setItem('pulse-graphics', 'lite')); await page.reload(); await page.waitForSelector('.of-tags span'); await page.waitForTimeout(700); const lite = await pics(1500);
  ok(lite <= 1, 'lite graphics: a still picture', lite);
  await page.evaluate(() => localStorage.setItem('pulse-graphics', 'rich')); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.reload(); await page.waitForSelector('.of-tags span'); await page.waitForTimeout(700); const red = await pics(1500);
  ok(red <= 1, 'reduced motion: a still picture', red);
  // somebody leaves while names are shown: the desk they leave has none on it
  await page.emulateMedia({ reducedMotion: 'no-preference' });   await fetch(B + 'api/agents/settings', { method: 'POST', headers: { 'X-Pulse': '1', 'Content-Type': 'application/json' }, body: '{"streamSafe":false}' }); await page.waitForFunction(() => /secret-client/.test(document.querySelector('.of-tags').textContent)); await page.waitForTimeout(2500);
  // the view for OBS, with real names in the other window all the while
  const obs = await ctx.newPage(), asked = []; obs.on('pageerror', (e) => errs.push(e.message)); obs.on('request', (r) => asked.push(r.url())); await obs.emulateMedia({ colorScheme: 'light' });
  const seenObs = () => obs.evaluate(() => window.log.join('\n') + document.title + document.body.outerHTML);
  await obs.goto(B + '#office-stream'); await obs.waitForSelector('.of-tags span'); await obs.waitForTimeout(500); t = await seenObs();
  ok(/paint Agent \d/.test(t) && /paint Project [A-Z]/.test(t) && !REAL.test(t) && await obs.locator('.office button, .office a, .office header').count() === 0, 'the view for OBS: the office alone, with neutral names', [(REAL.exec(t) || [])[0], t.split('\n').filter((x) => /paint/.test(x)).slice(0, 14)]);
  for (const safe of [true, false]) { await fetch(B + 'api/agents/settings', { method: 'POST', headers: { 'X-Pulse': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ streamSafe: safe }) }); await obs.waitForTimeout(1800); }
  ok(!REAL.test(await seenObs()) && /secret-client/.test(await page.locator('.of-tags').textContent()), 'and it stays that way when Stream-safe is switched');
  const api = asked.filter((u) => /\/api\//.test(u)); ok(api.length > 2 && api.every((u) => u.endsWith('/api/agents?safe=1')), 'it only ever asks for neutral names, and never for the spend', api.filter((u) => !u.endsWith('safe=1')));
  await obs.route((u) => u.search === '?safe=1', async (r) => r.fulfill({ json: await (await fetch(B + 'api/agents')).json() })); await obs.evaluate(() => { window.log.length = 0; }); await obs.reload(); await obs.waitForTimeout(1500);
  ok(!REAL.test(await seenObs()) && await obs.locator('canvas').count() === 0, 'an answer with real names in it is not shown at all');
  const dark = await obs.evaluate(() => document.documentElement.dataset.theme); await obs.unrouteAll(); await obs.reload(); await obs.waitForSelector('.of-tags span'); await obs.waitForTimeout(400);
  for (const k of ['Escape', 'Enter', 'b', 'v', 'n', '?']) await obs.keyboard.press(k); await obs.mouse.click(400, 300); await obs.waitForTimeout(1800); t = await seenObs();
  ok(dark === 'dark' && await obs.evaluate(() => location.hash) === '#office-stream' && !REAL.test(t) && !t.includes('$'), 'always dark, and no key or click leads from it to the real names or the spend');
  await obs.evaluate(() => { location.hash = '#agents'; }); await obs.waitForFunction(() => document.documentElement.dataset.theme !== 'dark'); await obs.close();
  await page.evaluate(() => { window.log.length = 0; const c = CanvasRenderingContext2D.prototype, f = c.fillRect; window.wiped = 0; c.fillRect = function (...a) { if (this.canvas.width === 768) window.wiped++; return f.apply(this, a); }; });
  people[0].end(); await page.waitForFunction(() => document.querySelectorAll('.of-row').length === 0, null, { timeout: 9000 }); await page.waitForTimeout(150);
  ok(await page.evaluate(() => window.wiped > 0) && !REAL.test(await painted()), 'an agent on its way out: its nameplate and monitor go blank at once', await painted());
  await page.getByText('Nobody is in').waitFor(); await page.waitForTimeout(1500); await gear.click(); ok(await page.getByRole('button', { name: 'Copy link' }).isVisible() && await sw('Sound').isVisible(), 'the settings can be reached with nobody in'); await page.keyboard.press('Escape');
  // an answer that isn't complete yet: somebody it adds later may have waited for long
  const fake = (id, state) => ({ id, shortId: id, provider: 'claude', project: null, worktree: null, title: null, state, since: null, turnSince: null, lastActivity: Date.now(), action: null, subagents: 0, usage: null, detail: null });
  let ans = { complete: false, agents: [fake('a1', 'working')] }; await page.route((u) => u.pathname === '/api/agents', (r) => r.fulfill({ json: { ok: true, enabled: true, streamSafe: false, detail: false, now: Date.now(), counts: null, currency: null, ...ans } }));
  await page.reload(); await page.waitForSelector('.of-row'); await page.locator('h1').click(); ans = { complete: false, agents: [fake('a1', 'working'), fake('a2', 'waiting')] }; await page.waitForSelector('.of-row.waiting'); ans = { ...ans, complete: true }; await page.waitForTimeout(2000);
  const early = await page.evaluate(() => window.notes); ans = { complete: true, agents: [fake('a1', 'waiting'), fake('a2', 'waiting')] }; await page.waitForFunction(() => document.querySelectorAll('.of-row.waiting').length === 2); await page.waitForTimeout(500);
  ok(early === 0 && await page.evaluate(() => window.notes) === 2, 'no tone for one found late, one for the next that starts to wait', early);
  await page.waitForTimeout(3200); ans = { enabled: false, complete: true, agents: [] }; await page.getByText('Agents is off').waitFor(); ans = { complete: true, agents: [fake('a1', 'waiting'), fake('a2', 'waiting')] }; await page.waitForFunction(() => document.querySelectorAll('.of-row.waiting').length === 2); await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.notes) === 2, 'nor for those who already wait when Agents is turned on'); await page.unrouteAll();
  ok(errs.length === 0, 'no page errors', errs);
  await br.close(); br = await launch(['--disable-3d-apis']); const bare = await (await br.newContext()).newPage(); await bare.goto(B + '#office');
  ok(await bare.getByText('This browser can’t draw the office').waitFor({ timeout: 9000 }).then(() => true, () => false) && await bare.getByRole('link', { name: 'Open Agents' }).count() === 1, 'no WebGL: said plainly, with a link to Agents');
} catch (e) { ok(false, 'ran to the end', String(e.message).split('\n').slice(0, 2).join(' ')); }
await br.close(); srv.kill(); for (const p of people) p.live.kill();
process.exit(failed);
JS
  node "$TMP/p.mjs" "$ROOT" "$T" "$PWMOD" "${PW_CHROMIUM:-$([ -x /opt/pw-browsers/chromium ] && echo /opt/pw-browsers/chromium)}" || RC=1
fi
echo "---- exit $RC"
exit $RC
