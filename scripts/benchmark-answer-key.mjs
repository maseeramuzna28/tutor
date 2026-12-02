import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const PORT = 3198;
const srv = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
  stdio: 'ignore',
  env: process.env,
});

async function waitReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/login`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Server startup timeout');
}

async function runStream(body) {
  const t0 = Date.now();
  const res = await fetch(`http://127.0.0.1:${PORT}/api/tutor/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let ttft = 0;
  let doneEvt = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const evts = buf.split('\n\n');
    buf = evts.pop() || '';
    for (const e of evts) {
      if (!e.startsWith('data:')) continue;
      const j = JSON.parse(e.slice(5).trim());
      if (j.type === 'delta' && !ttft) ttft = Date.now() - t0;
      if (j.type === 'done') doneEvt = j;
      if (j.type === 'error') throw new Error(j.error);
    }
  }
  return { ttft, totalMs: Date.now() - t0, doneEvt };
}

let exitCode = 0;
try {
  await waitReady();

  // 1. Page TTFB + compression check
  const p0 = Date.now();
  const pageRes = await fetch(`http://127.0.0.1:${PORT}/app/tutor`);
  const html = await pageRes.text();
  console.log(
    'AFTER /app/tutor TTFB+HTML ms:',
    Date.now() - p0,
    '| encoding:',
    pageRes.headers.get('content-encoding'),
    '| HTML bytes:',
    html.length
  );

  // 2. Parallel 8M Diagram + 6M Comparison stream check
  const pStart = Date.now();
  const [diagRes, cmpRes] = await Promise.all([
    runStream({ question: 'Explain TCP 3-way handshake with diagram for 8 marks', mode: 'general', marks: 8 }),
    runStream({ question: 'Compare TCP and UDP for 6 marks', mode: 'general', marks: 6 }),
  ]);
  const parallelTotal = Date.now() - pStart;

  const ak1 = diagRes.doneEvt.answerKey;
  const mkSum1 = ak1.marks.reduce((a, m) => a + m.marks, 0);
  assert.equal(mkSum1, 8, '8M marks must sum to 8');
  assert.ok(ak1.diagrams.length >= 1, 'Diagram is mandatory for TCP handshake');
  assert.ok(ak1.diagrams[0].svg.includes('<svg'), 'Diagram must be inline SVG');

  const ak2 = cmpRes.doneEvt.answerKey;
  const mkSum2 = ak2.marks.reduce((a, m) => a + m.marks, 0);
  assert.equal(mkSum2, 6, '6M marks must sum to 6');

  console.log(
    `AFTER Streaming 8M+SVG -> TTFT: ${diagRes.ttft}ms | Total: ${diagRes.totalMs}ms | Provider: ${diagRes.doneEvt.provider} (${diagRes.doneEvt.model}) | Diagrams: ${ak1.diagrams.length} | MarksSum: ${mkSum1}/8`
  );
  console.log(
    `AFTER Streaming 6M Compare -> TTFT: ${cmpRes.ttft}ms | Total: ${cmpRes.totalMs}ms | MarksSum: ${mkSum2}/6 | Parallel Both Total: ${parallelTotal}ms`
  );

  // 3. Cached repeat request check (via fresh HTTP socket)
  const httpMod = await import('node:http');
  const c0 = Date.now();
  const cTxt = await new Promise((resolve, reject) => {
    const req = httpMod.request(
      `http://127.0.0.1:${PORT}/api/tutor/stream`,
      { method: 'POST', agent: false, headers: { 'Content-Type': 'application/json' } },
      (res) => {
        let out = '';
        res.on('data', (d) => (out += d));
        res.on('end', () => resolve(out));
      }
    );
    req.on('error', reject);
    req.write(JSON.stringify({ question: 'Explain TCP 3-way handshake with diagram for 8 marks', mode: 'general', marks: 8 }));
    req.end();
  });
  assert.ok(String(cTxt).includes('"cached":true'), 'Identical repeat request must hit cache');
  console.log(`AFTER Repeat Cached Request -> Total: ${Date.now() - c0}ms (cached=true)`);

  console.log('\n✅ ALL MODEL ANSWER-KEY & PERFORMANCE BENCHMARKS PASSED!');
} catch (err) {
  exitCode = 1;
  console.error('❌ Benchmark failed:', err);
} finally {
  try {
    srv.kill('SIGKILL');
  } catch {}
  process.exit(exitCode);
}
