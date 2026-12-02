/**
 * Strict Subject Isolation & Cross-Subject Validation for VTU 2022 Scheme
 * Enforces backend subject boundaries before any retrieval or LLM call.
 */

import type { VTUBranch } from '../types/rag';

export interface SubjectMeta {
  code: string;
  shortName: string;
  fullName: string;
  semester: number;
  branch: VTUBranch;
}

export const VTU_SUBJECT_MAP: Record<string, SubjectMeta> = {
  BMATS101: { code: 'BMATS101', shortName: 'M1', fullName: 'Mathematics for CSE Stream-I', semester: 1, branch: 'CSE' },
  BMATS201: { code: 'BMATS201', shortName: 'M2', fullName: 'Mathematics for CSE Stream-II', semester: 2, branch: 'CSE' },
  BCS301: { code: 'BCS301', shortName: 'M3', fullName: 'Mathematics for Computer Science', semester: 3, branch: 'CSE' },
  BCS304: { code: 'BCS304', shortName: 'DSA', fullName: 'Data Structures and Applications', semester: 3, branch: 'CSE' },
  BMATS401: { code: 'BMATS401', shortName: 'M4', fullName: 'Mathematics for CSE Stream-IV', semester: 4, branch: 'CSE' },
  BCS405A: { code: 'BCS405A', shortName: 'DMS', fullName: 'Discrete Mathematical Structures', semester: 4, branch: 'CSE' },
  BCS502: { code: 'BCS502', shortName: 'CN', fullName: 'Computer Networks', semester: 5, branch: 'CSE' },
  BCS503: { code: 'BCS503', shortName: 'TOC', fullName: 'Theory of Computation', semester: 5, branch: 'CSE' },
};

const SUBJECT_PATTERNS: Array<{ code: string; strong: RegExp }> = [
  {
    code: 'BCS503',
    strong: /\b(dfa|nfa|epsilon[\s-]*nfa|finite automat[a-z]*|deterministic finite|nondeterministic finite|regular expression|thompson'?s construction|chomsky normal form|greibach normal form|pumping lemma|turing machine|pushdown automat[a-z]*|pda|dpda|context[\s-]*free grammar|cfg|halting problem|rice'?s theorem|kleene|myhill[\s-]*nerode|decidability|undecidable|recursively enumerable|moore machine|mealy machine)\b/i,
  },
  {
    code: 'BCS502',
    strong: /\b(osi model|osi 7[\s-]*layer|tcp|three[\s-]*way handshake|3[\s-]*way handshake|udp|ip address|ipv4|ipv6|subnetting|cidr|routing|router|distance vector|link state|ospf|rip|bgp|congestion control|slow start|sliding window|go[\s-]*back[\s-]*n|selective repeat|stop[\s-]*and[\s-]*wait|csma\/cd|csma\/ca|hdlc|ppp|crc|cyclic redundancy|leaky bucket|token bucket|transport layer|data link layer|network layer|application layer|dns|dhcp|arp|icmp|http|smtp|ftp)\b/i,
  },
  {
    code: 'BCS304',
    strong: /\b(linked list|singly linked|doubly linked|circular linked|stack|circular queue|deque|priority queue|infix to postfix|postfix evaluation|tower of hanoi|ackermann|sparse matrix|kmp|knuth[\s-]*morris[\s-]*pratt|binary search tree|bst|avl tree|threaded binary tree|expression tree|inorder|preorder|postorder|heap|max[\s-]*heap|min[\s-]*heap|bfs|dfs|dijkstra|prim'?s|kruskal'?s|hashing|hash table|linear probing|quadratic probing|double hashing|malloc|calloc|realloc)\b/i,
  },
  {
    code: 'BMATS101',
    strong: /\b(taylor'?s series|maclaurin'?s series|rank of matrix|echelon form|gauss[\s-]*jordan|eigenvalue|eigenvector|cayley[\s-]*hamilton|jacobian|radius of curvature|polar curve|pedal equation)\b/i,
  },
  {
    code: 'BMATS201',
    strong: /\b(laplace transform|inverse laplace|heaviside|unit step function|dirac delta|beta function|gamma function|first order ode|exact differential equation)\b/i,
  },
  {
    code: 'BCS301',
    strong: /\b(fourier series|euler'?s formula|half[\s-]*range|harmonic analysis|z[\s-]*transform|inverse z[\s-]*transform|poisson distribution|binomial distribution|normal distribution)\b/i,
  },
  {
    code: 'BMATS401',
    strong: /\b(cauchy[\s-]*riemann|analytic function|conformal mapping|bilinear transformation|laurent series|residue theorem|cauchy'?s integral|joint probability|markov chain|stochastic)\b/i,
  },
  {
    code: 'BCS405A',
    strong: /\b(tautology|predicate logic|quantifier|mathematical induction|pigeonhole principle|recurrence relation|generating function|hasse diagram|poset|lattice|boolean algebra)\b/i,
  },
];

export function getSubjectMeta(code: string): SubjectMeta {
  const upper = (code || '').trim().toUpperCase();
  return (
    VTU_SUBJECT_MAP[upper] || {
      code: upper || 'BCS503',
      shortName: upper || 'VTU',
      fullName: upper || 'Selected Subject',
      semester: 5,
      branch: 'CSE',
    }
  );
}

/**
 * Detect which VTU subject a question clearly belongs to.
 * Returns null if no strong single-subject signature is present.
 */
export function detectStrictSubjectFromQuestion(question: string): SubjectMeta | null {
  const matches: SubjectMeta[] = [];
  for (const entry of SUBJECT_PATTERNS) {
    if (entry.strong.test(question)) {
      matches.push(getSubjectMeta(entry.code));
    }
  }
  // Only return if a single unambiguous subject matched
  if (matches.length === 1) {
    return matches[0];
  }
  return null;
}

export interface SubjectValidationResult {
  allowed: boolean;
  selected: SubjectMeta;
  detected: SubjectMeta | null;
  rejectionMessage?: string;
}

/**
 * Validate whether a question belongs to the selected subject.
 * If the question clearly belongs to another VTU subject, reject at backend level.
 */
export function validateSubjectIsolation(
  question: string,
  selectedSubjectCode: string
): SubjectValidationResult {
  const selected = getSubjectMeta(selectedSubjectCode);
  const detected = detectStrictSubjectFromQuestion(question);

  if (detected && detected.code !== selected.code) {
    return {
      allowed: false,
      selected,
      detected,
      rejectionMessage: `This question appears to be outside your selected subject (${selected.shortName}). Please switch to ${detected.fullName} to ask this question.`,
    };
  }

  return {
    allowed: true,
    selected,
    detected,
  };
}
