#!/bin/bash
# Claude Code transcript-format changes (2.1.281):
#  - one message written as SEVERAL lines sharing message.id (one per content
#    block); in subagent transcripts the FIRST line carries the streaming
#    PARTIAL usage (a handful of output tokens) and a later line the final
#    count. Pulse must keep the fuller copy (first-wins lost ~99% of output).
#  - advisor sub-inferences live ONLY in the final line's usage.iterations[]
#    as type "advisor_message" with their own model, billed at that model's
#    rates and excluded from the top-level usage — each becomes its own entry.
#  - identical duplicate lines in a main transcript still count once.
# Big transcripts and the files beside them:
#  - a file over 4 MB is read in pieces: the same lines as reading it whole,
#    characters and lines cut by a piece's end included; one too big for a
#    single string (~512 MB) is still counted, and a read that fails half-way
#    is retried, never taken for "no data".
#  - the records of what Claude Code sends (api-request-*) are skipped unparsed.
#  - a .jsonl in tool-results/, mcp-tasks/ or connector-downloads/ is a file
#    somebody saved there, never usage; workflow agents' transcripts are.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
CL=$TMP/claude; PH=$TMP/pulse
mkdir -p "$CL/projects/demo/sess-main/subagents" "$PH"

node -e '
const fs=require("fs"); const now=Date.now(); const iso=(m)=>new Date(now-m*60e3).toISOString();
const CL=process.argv[1];
const A=(min, sid, id, model, usage, extra)=>Object.assign({ type:"assistant", timestamp: iso(min), sessionId: sid,
  requestId:"r"+id, cwd:"/p", message:{ id:"m"+id, model, usage } }, extra||{});
// Main transcript: the same message written twice with IDENTICAL usage -> once.
// claude-opus-4-8 100K out at $25/M = 2.50.
fs.writeFileSync(CL+"/projects/demo/sess-main.jsonl", [
  A(60, "sess-main", "main1", "claude-opus-4-8", { input_tokens: 0, output_tokens: 100000 }, { apiBlockIndex: 0 }),
  A(60, "sess-main", "main1", "claude-opus-4-8", { input_tokens: 0, output_tokens: 100000 }, { apiBlockIndex: 1 }),
].map(JSON.stringify).join("\n")+"\n");
// Subagent transcript. Message sub1 (claude-sonnet-5, $2/$10), three lines:
//   line 0: PARTIAL usage (8 output tokens), no iterations
//   lines 1-2: final usage 1M in + 1M out, iterations incl. an advisor call
//     on claude-opus-5-5 (1M in + 100K out = 4 + 2 = 6.00)
// Expected: sonnet-5 = 2 + 10 = 12.00 (first-wins gave 2.00008 and no advisor).
const finalU = { input_tokens: 1000000, output_tokens: 1000000, iterations: [
  { type: "message", input_tokens: 1000000, output_tokens: 1000000 },
  { type: "advisor_message", model: "claude-opus-5-5", input_tokens: 1000000, output_tokens: 100000, cache_read_input_tokens: 0 },
] };
// Message sub2: advisor iteration WITHOUT a model -> falls back to the
// entry-level advisorModel (claude-fable-5-1, 1M out at $50/M = 50.00).
fs.writeFileSync(CL+"/projects/demo/sess-main/subagents/agent-a1.jsonl", [
  A(50, "sess-main", "sub1", "claude-sonnet-5", { input_tokens: 1000000, output_tokens: 8 }, { apiBlockIndex: 0, isSidechain: true }),
  A(50, "sess-main", "sub1", "claude-sonnet-5", finalU, { apiBlockIndex: 1, isSidechain: true, advisorModel: "claude-opus-5-5" }),
  A(50, "sess-main", "sub1", "claude-sonnet-5", finalU, { apiBlockIndex: 2, isSidechain: true, advisorModel: "claude-opus-5-5" }),
  A(40, "sess-main", "sub2", "claude-sonnet-5", { input_tokens: 0, output_tokens: 0, iterations: [
    { type: "message", input_tokens: 0, output_tokens: 0 },
    { type: "advisor_message", input_tokens: 0, output_tokens: 1000000 } ] }, { advisorModel: "claude-fable-5-1" }),
].map(JSON.stringify).join("\n")+"\n");
// Over 4 MB, so read in pieces: messages before, between and after two 5 MB
// records nobody needs, multi-byte text all through, no newline at the end.
// claude-sonnet-5-6, 3 x 1M out at $10/M = 30. The request record quotes a
// whole message (opus-4-8 again): it is no message itself.
const big = (id) => A(30, "sess-big", id, "claude-sonnet-5-6", { input_tokens: 0, output_tokens: 1000000 }, { note: "naïve 漢字 🎄" });
const request = { type: "api-request-blob", text: "漢🎄".repeat(750000), quoted: A(30, "sess-big", "quoted", "claude-opus-4-8", { output_tokens: 9000000 }) };
fs.writeFileSync(CL+"/projects/demo/sess-big.jsonl",
  [big("big1"), request, big("big2"), request, big("big3")].map(JSON.stringify).join("\n"));
// Saved files beside the transcripts, each with a line that looks like usage
// (haiku-4-5): never counted. A workflow agent (opus-5-6, 1M out = 20) is.
const put = (rel, lines) => { const f = CL+"/projects/"+rel; fs.mkdirSync(require("path").dirname(f), { recursive: true });
  fs.writeFileSync(f, lines.map(JSON.stringify).join("\n")+"\n"); };
for (const rel of ["demo/sess-main/tool-results/out.jsonl", "demo/sess-main/mcp-tasks/task.jsonl", "demo.1a2b3c/connector-downloads/export.jsonl"])
  put(rel, [A(20, "saved", "s"+rel.length, "claude-haiku-4-5", { input_tokens: 0, output_tokens: 1000000 })]);
put("demo/sess-main/subagents/workflows/wf_1/agent-w.jsonl",
  [A(20, "sess-main", "wf1", "claude-opus-5-6", { input_tokens: 0, output_tokens: 1000000 }, { isSidechain: true })]);
' "$CL"

PORT=4918
if curl -s -m 1 "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "FAIL  port $PORT already in use"; echo "---- exit 1"; exit 1
fi
PULSE_HOME=$PH CLAUDE_DIR=$CL CODEX_DIR=$TMP/no-codex \
node "$ROOT/server.js" --port $PORT --no-update-check >"$TMP/srv.log" 2>&1 &
SRV=$!
sleep 2.5
curl -s "http://127.0.0.1:$PORT/api/summary" > "$TMP/out.json"
kill $SRV 2>/dev/null; wait $SRV 2>/dev/null

node -e '
const fs=require("fs"); const T=process.argv[1];
let fail=0; const ok=(c,m)=>{console.log((c?"PASS":"FAIL")+"  "+m); if(!c) fail=1;};
const near=(a,b)=>Math.abs(a-b)<0.005;
const s=require(T+"/out.json");
const p=(s.periods||[]).find(x=>x.key==="last30")||{};
const bm=p.byModel||{};
const son=bm["claude-sonnet-5"], adv=bm["claude-opus-5-5"], fab=bm["claude-fable-5-1"], op=bm["claude-opus-4-8"];
ok(son && near(son.cost, 12), "multi-line message keeps the FULLER usage: sonnet-5 = 12.00, not the partial 2.00 (got "+(son&&son.cost)+")");
ok(son && son.messages === 2, "the three lines of one message count as ONE message (sonnet-5 msgs "+(son&&son.messages)+", want 2 = sub1 + sub2)");
ok(adv && near(adv.cost, 6) && adv.messages === 1, "advisor_message iteration becomes its own opus-5-5 entry: 4 + 2 = 6.00 (got "+JSON.stringify(adv&&{c:adv.cost,m:adv.messages})+")");
ok(fab && near(fab.cost, 50), "advisor iteration without a model falls back to advisorModel (fable-5-1 = 50) (got "+(fab&&fab.cost)+")");
ok(op && near(op.cost, 2.5) && op.messages === 1, "identical duplicate lines in a main transcript still count once (got "+JSON.stringify(op&&{c:op.cost,m:op.messages})+")");
const big=bm["claude-sonnet-5-6"], wf=bm["claude-opus-5-6"];
ok(big && near(big.cost, 30) && big.messages === 3, "a transcript over 4 MB, read in pieces: all three messages, 30.00 (got "+JSON.stringify(big&&{c:big.cost,m:big.messages})+")");
ok(!bm["claude-haiku-4-5"], "files in tool-results / mcp-tasks / connector-downloads are not usage (got "+JSON.stringify(bm["claude-haiku-4-5"])+")");
ok(wf && near(wf.cost, 20), "a workflow agent transcript still counts (got "+(wf&&wf.cost)+")");
ok(near(p.cost, 12 + 6 + 50 + 2.5 + 30 + 20), "period total = 120.50 (got "+p.cost+")");
ok(s.selfCheck && s.selfCheck.ok, "selfCheck ok (unique keys; block entries = Claude entries) — got "+JSON.stringify(s.selfCheck&&s.selfCheck.issues));
ok(!/unknown model/.test(fs.readFileSync(T+"/srv.log","utf8")), "no unknown-model warnings");
process.exit(fail);
' "$TMP"
RES=$?

# ---- the line reader itself, on small pieces and on pretend files -------------
cat > "$TMP/lines.js" <<'EOF2'
const fs = require('fs'), path = require('path');
const [ROOT, DIR] = process.argv.slice(2);
const S = require(ROOT + '/server.js');
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) fail = 1; };
const f = path.join(DIR, 'lines.jsonl');
const text = { plain: 'a\nbb\nccc\n', 'no last newline': 'a\nbb\nccc', empty: '', 'only newlines': '\n\n\n', crlf: 'a\r\nb\r\n',
  'multi-byte': 'é\n漢字かな\n🎄🎁\nnaïve–“q”\n', 'long lines': 'x'.repeat(100) + '\n' + 'y'.repeat(37), 'byte-order mark': '\uFEFFa\nb' };
const wrong = [];
const cut = Buffer.concat([Buffer.from('a\n'), Buffer.from([0xf0, 0x9f, 0x8e])]); // mid-write, inside a character
for (const [name, t] of [...Object.entries(text), ['a cut-off character', cut]]) {
  fs.writeFileSync(f, t);
  const want = JSON.stringify(fs.readFileSync(f, 'utf8').split('\n').filter(Boolean));
  for (const piece of [1, 2, 3, 4, 5, 7, 16, 64]) {
    const src = S.readLines(f, piece);
    const got = JSON.stringify([...src].filter(Boolean));
    if (got !== want || src.failed) wrong.push(name + ' @' + piece + ': ' + got);
  }
}
ok(!wrong.length, 'readLines = reading the file whole, at every piece size ' + (wrong.slice(0, 3).join(' | ')));
fs.writeFileSync(f, 'ab\n' + 'z'.repeat(50) + '\ncd\n');
ok([...S.readLines(f, 8, 20)].join('|') === 'ab||cd', 'a line over the length limit is dropped, its neighbours are kept');
ok(S.readLines(path.join(DIR, 'missing.jsonl')) === null && S.parseFile(path.join(DIR, 'missing.jsonl')) === null, 'a file that cannot be opened: null (retried)');

// Pretend files (served from memory): no 560 MB on disk for a test.
const real = { statSync: fs.statSync, openSync: fs.openSync, readSync: fs.readSync, closeSync: fs.closeSync, readFileSync: fs.readFileSync };
const FD = 1e6, MB = 1048576;
let opened, closed;
function pretend(name, size, head, tail, failAt) {
  let pos = 0;
  opened = closed = 0;
  fs.statSync = (p, ...a) => (p === name ? { size, mtimeMs: 1, isFile: () => true } : real.statSync(p, ...a));
  fs.readFileSync = (p, ...a) => { if (p === name) throw new Error('Cannot create a string longer than 0x1fffffe8 characters'); return real.readFileSync(p, ...a); };
  fs.openSync = (p, ...a) => { if (p !== name) return real.openSync(p, ...a); opened++; pos = 0; return FD; };
  fs.closeSync = (fd) => { if (fd !== FD) return real.closeSync(fd); closed++; };
  fs.readSync = (fd, buf, off, len, at) => {
    if (fd !== FD) return real.readSync(fd, buf, off, len, at);
    if (pos >= failAt) throw new Error('EIO');
    const n = Math.max(0, Math.min(len, size - pos));
    buf.fill(120, off, off + n);
    for (const [start, b] of [[0, head], [size - tail.length, tail]]) {
      const from = Math.max(start, pos), to = Math.min(start + b.length, pos + n);
      if (to > from) b.copy(buf, off + from - pos, from - start, to - start);
    }
    pos += n;
    return n;
  };
}
const A = (i) => JSON.stringify({ type: 'assistant', timestamp: '2026-12-20T12:00:0' + i + '.000Z', sessionId: 's', requestId: 'r' + i, cwd: '/p',
  message: { id: 'm' + i, model: 'claude-opus-5-6', usage: { input_tokens: 0, output_tokens: 1e6 } } });
const sum = (r) => (r ? r.entries.length + ' entries, $' + r.entries.reduce((a, e) => a + e.cost, 0) : 'null');
fs.writeFileSync(f, [A(1), JSON.stringify({ type: 'api-request-blob', text: 'x' }), A(2)].join('\n') + '\n');
const parse = JSON.parse;
let parsed = 0;
JSON.parse = (...a) => { parsed++; return parse(...a); };
const skipped = S.parseFile(f);
JSON.parse = parse;
ok(sum(skipped) === '2 entries, $40' && parsed === 2, 'a record of what Claude Code sends is skipped without parsing it (got ' + sum(skipped) + ', ' + parsed + ' of 3 lines parsed)');
pretend('huge.jsonl', 560 * MB, Buffer.from(A(1) + '\n'), Buffer.from('\n' + A(2) + '\n'), Infinity);
let r = S.parseFile('huge.jsonl');
ok(sum(r) === '2 entries, $40' && opened === 1 && closed === 1, 'a 560 MB transcript (over the size of one string) is counted (got ' + sum(r) + ', opened ' + opened + ', closed ' + closed + ')');
pretend('huge.jsonl', 560 * MB, Buffer.from(A(1) + '\n'), Buffer.from('\n' + A(2) + '\n'), 40 * MB);
r = S.parseFile('huge.jsonl');
ok(r === null && opened === 1 && closed === 1, 'a read that fails half-way: null (retried), the file closed (got ' + sum(r) + ', closed ' + closed + ')');
const C = (i, total) => JSON.stringify({ timestamp: '2026-12-20T12:00:0' + i + '.000Z', type: 'event_msg', payload: { type: 'token_count',
  info: { last_token_usage: { input_tokens: 0, output_tokens: 1e6, total_tokens: 1e6 }, total_token_usage: { input_tokens: 0, output_tokens: total, total_tokens: total } } } });
const head = [JSON.stringify({ timestamp: '2026-12-20T12:00:00.000Z', type: 'session_meta', payload: { id: 'c', session_id: 'c', cwd: '/p' } }),
  JSON.stringify({ timestamp: '2026-12-20T12:00:00.000Z', type: 'turn_context', payload: { model: 'gpt-6.2-sol' } }), C(1, 1e6), ''].join('\n');
pretend('rollout-c.jsonl', 40 * MB, Buffer.from(head), Buffer.from('\n' + C(2, 2e6) + '\n'), Infinity);
r = S.parseCodexFile('rollout-c.jsonl');
ok(sum(r) === '2 entries, $20' && closed === 1, 'a big Codex rollout is read in pieces too (got ' + sum(r) + ')');
pretend('rollout-c.jsonl', 40 * MB, Buffer.from(head), Buffer.from('\n' + C(2, 2e6) + '\n'), 12 * MB);
ok(S.parseCodexFile('rollout-c.jsonl') === null && closed === 1, 'a Codex read that fails half-way: null (retried)');
Object.assign(fs, real);
process.exit(fail);
EOF2
PULSE_HOME=$PH CLAUDE_DIR=$CL CODEX_DIR=$TMP/no-codex node "$TMP/lines.js" "$ROOT" "$TMP"
RES2=$?
[ $RES -eq 0 ] && RES=$RES2
echo "---- exit $RES"
exit $RES
