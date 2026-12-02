import fs from 'fs';
import { retrieveContext } from '../src/lib/rag/retrieval.ts';
import { solveGeneralMode } from '../src/lib/ai/groq.ts';

const env = fs.readFileSync('.env.local', 'utf8');
for (const line of env.split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const EVAL_CASES = [
  { subject_code: 'BCS503', expectedFile: 'BCS503_Module1', q: 'Define Deterministic Finite Automata with 5 tuple' },
  { subject_code: 'BCS503', expectedFile: 'BCS503_Module2', q: "Explain Thompson's Construction for (01 + 1)*" },
  { subject_code: 'BCS503', expectedFile: 'BCS503_Module3', q: 'Steps to convert Context Free Grammar to Chomsky Normal Form' },
  { subject_code: 'BCS502', expectedFile: 'BCS502_Module1', q: 'Seven layers of OSI reference model' },
  { subject_code: 'BCS502', expectedFile: 'BCS502_Module4', q: 'TCP vs UDP comparison in transport layer' },
  { subject_code: 'BCS304', expectedFile: 'BCS304', q: 'Stack operations push pop and AVL tree rotations' },
  { subject_code: 'BMATS101', expectedFile: 'BMATS101', q: 'Find eigenvalues and eigenvectors of matrix' },
  { subject_code: 'BCS503', expectedFile: '__NONE__', q: 'Explain photosynthesis and chlorophyll light reactions' }, // Negative out-of-scope check
];

async function main() {
  let hit = 0;
  let totalPositive = 0;
  let negativeRejected = false;

  console.log('=== VTU RAG RETRIEVAL EVALUATION ===');
  for (const tc of EVAL_CASES) {
    const ctx = await retrieveContext(tc.q, { branch: 'CSE', subject_code: tc.subject_code, scheme: '2022' });
    const chunks = ctx?.chunks || [];
    const topFile = chunks[0]?.original_name || 'NONE';
    const topSim = chunks[0]?.similarity ?? 0;

    if (tc.expectedFile === '__NONE__') {
      negativeRejected = chunks.length === 0 || topSim < 0.35;
      console.log(`[NEGATIVE] "${tc.q.slice(0, 42)}..." -> chunks=${chunks.length}, topSim=${topSim.toFixed(2)} -> ${negativeRejected ? 'PASS (abstained)' : 'FAIL'}`);
    } else {
      totalPositive++;
      const matched = chunks.some((c) => (c.original_name || '').includes(tc.expectedFile));
      if (matched) hit++;
      console.log(`[${tc.subject_code}] "${tc.q.slice(0, 42)}..." -> top=${topFile} (${topSim.toFixed(2)}) -> ${matched ? 'HIT' : 'MISS'}`);
    }
  }

  console.log(`\nRetrieval Recall@5: ${hit}/${totalPositive} (${Math.round((hit / totalPositive) * 100)}%)`);
  console.log(`Out-of-Scope Rejection: ${negativeRejected ? 'PASS' : 'FAIL'}`);

  console.log('\n=== GROQ GENERAL AI MODE CHECK ===');
  const gen = await solveGeneralMode('Explain Binary Search in simple words with Python code');
  console.log('Provider:', gen.provider, 'Model:', gen.model_used, 'Steps:', gen.steps.length, 'Topic:', gen.topic);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
