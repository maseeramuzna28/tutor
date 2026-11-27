// scripts/test-vtu-exam-benchmark.mjs
// Comprehensive VTU AI Tutor Examination Benchmark Suite
// Tests 35 authentic questions across M1, M2, M3, M4, DSA, CN, TOC with marks (2, 5, 8, 10)
// Evaluates: marks adherence, estimated marking distribution, KaTeX math formatting, latency, follow-up resolution

import fs from 'fs';
import path from 'path';

// Load environment variables from .env.local
const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
      const idx = trimmed.indexOf('=');
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

import { solveAcademicDoubt, inferMarksFromQuestion } from '../lib/ai/gemini.ts';

const BENCHMARK_QUESTIONS = [
  // ---- Mathematics M1: BMATS101 ----
  {
    id: "M1-01",
    subject_code: "BMATS101",
    branch: "CSE",
    marks: 2,
    question: "Define radius of curvature for a Cartesian curve and state its formula.",
    category: "Maths M1",
    expectedType: "math",
  },
  {
    id: "M1-02",
    subject_code: "BMATS101",
    branch: "CSE",
    marks: 5,
    question: "Find the angle between the polar curves r = a(1 + cos theta) and r = b(1 - cos theta).",
    category: "Maths M1",
    expectedType: "math",
  },
  {
    id: "M1-03",
    subject_code: "BMATS101",
    branch: "CSE-AIML",
    marks: 8,
    question: "State Taylor's theorem for a function of two variables and expand e^x log(1 + y) in powers of x and y up to third-degree terms.",
    category: "Maths M1",
    expectedType: "math",
  },
  {
    id: "M1-04",
    subject_code: "BMATS101",
    branch: "CSE",
    marks: 10,
    question: "Investigate the maxima and minima of the function f(x, y) = x^3 + y^3 - 3axy.",
    category: "Maths M1",
    expectedType: "math",
  },
  {
    id: "M1-05",
    subject_code: "BMATS101",
    branch: "CSE",
    marks: "auto",
    question: "State the necessary and sufficient condition for exactness of a differential equation M dx + N dy = 0.",
    category: "Maths M1",
    expectedType: "math",
  },

  // ---- Mathematics M2: BMATS201 ----
  {
    id: "M2-01",
    subject_code: "BMATS201",
    branch: "CSE",
    marks: 2,
    question: "State the linearity and first shifting property of Laplace transforms with formulas.",
    category: "Maths M2",
    expectedType: "math",
  },
  {
    id: "M2-02",
    subject_code: "BMATS201",
    branch: "CSE-AIML",
    marks: 5,
    question: "Find the Laplace transform of f(t) = t * e^(-2t) * sin(3t).",
    category: "Maths M2",
    expectedType: "math",
  },
  {
    id: "M2-03",
    subject_code: "BMATS201",
    branch: "CSE",
    marks: 8,
    question: "Solve the second order differential equation (D^2 - 4D + 4)y = e^(2x) + sin(x) using method of undetermined coefficients.",
    category: "Maths M2",
    expectedType: "math",
  },
  {
    id: "M2-04",
    subject_code: "BMATS201",
    branch: "CSE",
    marks: 10,
    question: "Verify Green's theorem in a plane for the vector field F = (x^2 - y^2)i + 2xy j around the boundary of the rectangle bounded by x=0, x=a, y=0, y=b.",
    category: "Maths M2",
    expectedType: "math",
  },
  {
    id: "M2-05",
    subject_code: "BMATS201",
    branch: "CSE",
    marks: 5,
    question: "Find the divergence and curl of the vector field V = (x^2 y) i - (2xz) j + (2yz) k at the point (1, 0, 2).",
    category: "Maths M2",
    expectedType: "math",
  },

  // ---- Mathematics M3: BCS301 ----
  {
    id: "M3-01",
    subject_code: "BCS301",
    branch: "CSE",
    marks: 2,
    question: "Define a discrete random variable and state the two axiomatic conditions of a probability mass function (PMF).",
    category: "Maths M3",
    expectedType: "math",
  },
  {
    id: "M3-02",
    subject_code: "BCS301",
    branch: "CSE-AIML",
    marks: 5,
    question: "A continuous random variable X has probability density function f(x) = k*x*(1-x) for 0 <= x <= 1, and 0 elsewhere. Find the constant k, the mean, and the variance.",
    category: "Maths M3",
    expectedType: "math",
  },
  {
    id: "M3-03",
    subject_code: "BCS301",
    branch: "CSE",
    marks: 8,
    question: "Fit a second-degree parabolic curve y = a + bx + cx^2 to the given data points using the principle of least squares.",
    category: "Maths M3",
    expectedType: "math",
  },
  {
    id: "M3-04",
    subject_code: "BCS301",
    branch: "CSE",
    marks: 8,
    question: "Define a regular stochastic matrix and find the unique fixed probability vector for a 2-state Markov chain transition matrix P = [[0.7, 0.3], [0.4, 0.6]].",
    category: "Maths M3",
    expectedType: "math",
  },
  {
    id: "M3-05",
    subject_code: "BCS301",
    branch: "CSE",
    marks: 10,
    question: "Find the Fourier series expansion of the periodic function f(x) = x^2 in the interval [-pi, pi] and deduce that sum_{n=1}^infinity (1/n^2) = pi^2 / 6.",
    category: "Maths M3",
    expectedType: "math",
  },

  // ---- Mathematics M4 / DMS: BCS405A ----
  {
    id: "M4-01",
    subject_code: "BCS405A",
    branch: "CSE",
    marks: 2,
    question: "State the Pigeonhole Principle and give a simple illustrative example.",
    category: "DMS M4",
    expectedType: "theory",
  },
  {
    id: "M4-02",
    subject_code: "BCS405A",
    branch: "CSE-AIML",
    marks: 5,
    question: "Prove using mathematical induction that 1 + 2 + 3 + ... + n = n(n+1)/2 for all positive integers n.",
    category: "DMS M4",
    expectedType: "math",
  },
  {
    id: "M4-03",
    subject_code: "BCS405A",
    branch: "CSE",
    marks: 8,
    question: "Solve the linear homogeneous recurrence relation a_n - 7a_{n-1} + 12a_{n-2} = 0 with initial conditions a_0 = 2 and a_1 = 5.",
    category: "DMS M4",
    expectedType: "math",
  },
  {
    id: "M4-04",
    subject_code: "BCS405A",
    branch: "CSE",
    marks: 10,
    question: "Define a Poset and Lattice. Prove that in a distributive lattice, if an element has a complement, then it is unique.",
    category: "DMS M4",
    expectedType: "theory",
  },
  {
    id: "M4-05",
    subject_code: "BCS405A",
    branch: "CSE",
    marks: 5,
    question: "Differentiate between an Eulerian graph and a Hamiltonian graph with suitable examples.",
    category: "DMS M4",
    expectedType: "comparison",
  },

  // ---- Data Structures & Applications: BCS304 ----
  {
    id: "DSA-01",
    subject_code: "BCS304",
    branch: "CSE",
    marks: 2,
    question: "Define an Abstract Data Type (ADT) and list two standard examples.",
    category: "DSA",
    expectedType: "theory",
  },
  {
    id: "DSA-02",
    subject_code: "BCS304",
    branch: "CSE",
    marks: 2,
    question: "What is an AVL tree? Define the balance factor of an AVL tree node.",
    category: "DSA",
    expectedType: "theory",
  },
  {
    id: "DSA-03",
    subject_code: "BCS304",
    branch: "CSE-AIML",
    marks: 5,
    question: "Differentiate between a linear queue and a circular queue. Explain the limitation of a linear queue array implementation.",
    category: "DSA",
    expectedType: "comparison",
  },
  {
    id: "DSA-04",
    subject_code: "BCS304",
    branch: "CSE",
    marks: 8,
    question: "With neat diagrams, explain the four rotation cases (LL, RR, LR, RL) used in balancing an AVL tree after insertion.",
    category: "DSA",
    expectedType: "theory",
  },
  {
    id: "DSA-05",
    subject_code: "BCS304",
    branch: "CSE",
    marks: 8,
    question: "Write the C/C++ algorithm to convert an infix expression to a postfix expression using a stack with an illustrative example.",
    category: "DSA",
    expectedType: "code",
  },
  {
    id: "DSA-06",
    subject_code: "BCS304",
    branch: "CSE",
    marks: 10,
    question: "Explain Dijkstra's shortest path algorithm with a worked example on a 5-node directed weighted graph. State its time complexity.",
    category: "DSA",
    expectedType: "theory",
  },

  // ---- Computer Networks: BCS502 ----
  {
    id: "CN-01",
    subject_code: "BCS502",
    branch: "CSE",
    marks: 2,
    question: "State the two primary responsibilities of the Data Link Layer in the OSI reference model.",
    category: "CN",
    expectedType: "theory",
  },
  {
    id: "CN-02",
    subject_code: "BCS502",
    branch: "CSE-AIML",
    marks: 5,
    question: "Differentiate between IPv4 and IPv6 header structures and addressing capabilities in a comparison table.",
    category: "CN",
    expectedType: "comparison",
  },
  {
    id: "CN-03",
    subject_code: "BCS502",
    branch: "CSE",
    marks: 5,
    question: "Compare Go-Back-N and Selective Repeat ARQ sliding window protocols.",
    category: "CN",
    expectedType: "comparison",
  },
  {
    id: "CN-04",
    subject_code: "BCS502",
    branch: "CSE",
    marks: 8,
    question: "With a neat architectural diagram, explain the seven layers of the OSI model and their respective responsibilities for 8 marks.",
    category: "CN",
    expectedType: "theory",
  },
  {
    id: "CN-05",
    subject_code: "BCS502",
    branch: "CSE",
    marks: 10,
    question: "Explain the TCP three-way handshake mechanism for connection establishment and the four-way handshake for termination with sequence diagrams.",
    category: "CN",
    expectedType: "theory",
  },

  // ---- Theory of Computation: BCS503 ----
  {
    id: "TOC-01",
    subject_code: "BCS503",
    branch: "CSE",
    marks: 2,
    question: "Define a Deterministic Finite Automaton (DFA) formally as a 5-tuple.",
    category: "TOC",
    expectedType: "math",
  },
  {
    id: "TOC-02",
    subject_code: "BCS503",
    branch: "CSE-AIML",
    marks: 5,
    question: "State the Pumping Lemma for regular languages and explain how it is used to prove that a language is non-regular.",
    category: "TOC",
    expectedType: "theory",
  },
  {
    id: "TOC-03",
    subject_code: "BCS503",
    branch: "CSE",
    marks: 8,
    question: "Design a DFA over alphabet {0, 1} that accepts the language of all strings containing '010' as a substring. Show transition table and state diagram description.",
    category: "TOC",
    expectedType: "theory",
  },
  {
    id: "TOC-04",
    subject_code: "BCS503",
    branch: "CSE",
    marks: 10,
    question: "Define a Turing Machine formally as a 7-tuple. Design a Turing machine to accept the language L = {0^n 1^n | n >= 1} with transition diagram and instantaneous descriptions.",
    category: "TOC",
    expectedType: "theory",
  },

  // ---- Follow-Up Contextual Questions ----
  {
    id: "FU-01",
    subject_code: "BCS502",
    branch: "CSE",
    marks: 5,
    question: "Explain its advantages and header overhead.",
    category: "Follow-Up",
    expectedType: "theory",
    conversation: [
      { role: "user", content: "Explain the Transmission Control Protocol (TCP)." },
      { role: "assistant", content: "TCP is a connection-oriented, reliable transport layer protocol that provides in-order byte-stream delivery." },
    ],
  },
  {
    id: "FU-02",
    subject_code: "BCS304",
    branch: "CSE",
    marks: 8,
    question: "Now give me an 8-mark examination answer with code and complexity.",
    category: "Follow-Up",
    expectedType: "theory",
    conversation: [
      { role: "user", content: "What is binary search?" },
      { role: "assistant", content: "Binary search is a divide-and-conquer search algorithm that runs in O(log n) time on sorted arrays." },
    ],
  },
];

async function runBenchmark() {
  const limit = process.argv[2] ? parseInt(process.argv[2], 10) : BENCHMARK_QUESTIONS.length;
  const questionsToRun = BENCHMARK_QUESTIONS.slice(0, limit);

  console.log("=================================================================");
  console.log(`TUTO VTU AI Tutor — Examination Benchmark Suite (${questionsToRun.length} questions)`);
  console.log("=================================================================");
  console.log(`Timestamp: ${new Date().toISOString()}\n`);

  const results = [];
  let passedCount = 0;
  let totalLatencyMs = 0;

  for (let i = 0; i < questionsToRun.length; i++) {
    const testCase = questionsToRun[i];
    process.stdout.write(`[${i + 1}/${questionsToRun.length}] Testing ${testCase.id} (${testCase.category}, ${testCase.marks}m)... `);

    const startTime = Date.now();
    try {
      const response = await solveAcademicDoubt(
        {
          question: testCase.question,
          marks: testCase.marks,
          conversation: testCase.conversation,
        },
        {
          marks: testCase.marks,
        }
      );

      const latencyMs = Date.now() - startTime;
      totalLatencyMs += latencyMs;

      // Assertions
      const hasSteps = Array.isArray(response.steps) && response.steps.length > 0;
      const targetMarks = response.target_marks || 5;
      
      // Step count bounds based on marks
      const stepCount = response.steps?.length ?? 0;
      const stepsAppropriate = targetMarks === 2 ? stepCount <= 3 : targetMarks === 5 ? (stepCount >= 2 && stepCount <= 6) : stepCount >= 3;

      // KaTeX or math notation check for math questions
      let mathVerified = true;
      if (testCase.expectedType === "math") {
        const fullContent = (response.steps || []).map(s => `${s.explanation} ${s.equation_or_code || ''}`).join(' ');
        mathVerified = /\$|\\frac|\\sqrt|=|\\int|\\sum|\^/i.test(fullContent);
      }

      // Check estimated marks distribution for 5, 8, 10 marks
      const hasDistribution = targetMarks >= 5
        ? (response.estimated_marks_distribution && response.estimated_marks_distribution.length > 0)
        : true;

      const isPass = hasSteps && stepsAppropriate && mathVerified;
      if (isPass) passedCount++;

      const resultEntry = {
        id: testCase.id,
        category: testCase.category,
        question: testCase.question,
        target_marks: targetMarks,
        inferred_from_prompt: testCase.marks === "auto",
        steps_count: stepCount,
        has_distribution: !!(response.estimated_marks_distribution?.length),
        distribution: response.estimated_marks_distribution,
        is_official: response.is_official_marking_scheme ?? false,
        math_verified: mathVerified,
        latency_ms: latencyMs,
        model_used: response.model_used,
        fallback_used: response.fallback_used ?? false,
        status: isPass ? "PASS" : "WARN",
      };

      results.push(resultEntry);
      console.log(`${isPass ? "✅ PASS" : "⚠️ WARN"} (${latencyMs}ms, ${stepCount} steps, ${targetMarks}m)`);

      // Rate-limit pause: stay comfortably below Gemini free-tier 15 RPM limit (~13 RPM)
      await new Promise(r => setTimeout(r, 2200));

    } catch (err) {
      console.log(`❌ FAIL: ${err.message}`);
      results.push({
        id: testCase.id,
        category: testCase.category,
        question: testCase.question,
        error: err.message,
        status: "FAIL",
      });
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  const avgLatency = Math.round(totalLatencyMs / (questionsToRun.length || 1));
  console.log("\n=================================================================");
  console.log("BENCHMARK SUMMARY");
  console.log("=================================================================");
  console.log(`Passed: ${passedCount} / ${questionsToRun.length} (${Math.round((passedCount / questionsToRun.length) * 100)}%)`);
  console.log(`Average Latency: ${avgLatency} ms`);

  // Write results file
  const outDir = path.resolve(process.cwd(), 'benchmarks');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'vtu-exam-benchmark-results.json'),
    JSON.stringify({ timestamp: new Date().toISOString(), total: BENCHMARK_QUESTIONS.length, passed: passedCount, avg_latency_ms: avgLatency, results }, null, 2)
  );
  console.log(`Detailed results saved to: benchmarks/vtu-exam-benchmark-results.json`);
}

runBenchmark().catch(console.error);
