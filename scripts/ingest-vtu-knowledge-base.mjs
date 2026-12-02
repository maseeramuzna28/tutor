#!/usr/bin/env node
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";

const envPath = path.resolve(".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#") && trimmed.includes("=")) {
      const idx = trimmed.indexOf("=");
      process.env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
    }
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Comprehensive syllabus chunks for all 7 VTU subjects
const KNOWLEDGE_BASE = [
  // -------------------------------------------------------------
  // BCS503: Theory of Computation
  // -------------------------------------------------------------
  {
    subject_code: "BCS503",
    original_name: "BCS503_Module2_Regular_Expressions_and_NFA.pdf",
    doc_type: "notes",
    module_number: 2,
    page_number: 14,
    content: `MODULE 2: REGULAR EXPRESSIONS AND THOMPSON'S CONSTRUCTION
Definition: Regular expressions describe regular languages. Thompson's Construction Algorithm converts any regular expression r into an equivalent Non-deterministic Finite Automaton with epsilon transitions (epsilon-NFA).
1. Base Cases:
   - For r = epsilon: Initial state s transitions to final state f with label epsilon.
   - For r = phi (empty set): Initial state s and final state f with no transition.
   - For r = a (symbol in Sigma): State s transitions to final state f on input symbol 'a'.
2. Inductive Rules:
   - Concatenation (r1 r2): The final state of NFA(r1) is connected to the initial state of NFA(r2) using an epsilon-transition. The start state is NFA(r1)'s start, and the accept state is NFA(r2)'s accept.
   - Union (r1 + r2): Introduce a new initial state s0 and a new final state f0. Add epsilon-transitions from s0 to the start states of NFA(r1) and NFA(r2). Add epsilon-transitions from the final states of NFA(r1) and NFA(r2) to f0.
   - Kleene Closure (r*): Introduce new initial state s0 and new final state f0. Add an epsilon-transition from s0 to f0 (allowing 0 repetitions). Add an epsilon-transition from s0 to the start state of NFA(r). Add an epsilon-transition from the final state of NFA(r) back to its start state (or to f0), and a loop-back epsilon-transition from the final state of NFA(r) to the start of NFA(r).
Example: For (01 + 1)*, build NFA for 01 by concatenating NFA(0) and NFA(1) with epsilon. Then take union with NFA(1) using new start and final states with epsilon transitions. Finally apply Kleene closure wrapping.`
  },
  {
    subject_code: "BCS503",
    original_name: "BCS503_Module1_Finite_Automata.pdf",
    doc_type: "notes",
    module_number: 1,
    page_number: 8,
    content: `MODULE 1: FINITE AUTOMATA (DFA, NFA, EQUIVALENCE)
A Deterministic Finite Automaton (DFA) is defined by a 5-tuple M = (Q, Sigma, delta, q0, F) where:
- Q is a finite set of states.
- Sigma is a finite set of input symbols (alphabet).
- delta: Q x Sigma -> Q is the transition function.
- q0 in Q is the start (initial) state.
- F subset of Q is the set of final (accepting) states.
Nondeterministic Finite Automata (NFA) allows delta: Q x Sigma -> 2^Q (transitions to multiple states).
Epsilon-NFA allows delta: Q x (Sigma union {epsilon}) -> 2^Q.
Epsilon-closure of state q (denoted epsilon-CLOSURE(q)) is the set of all states reachable from q by traversing only epsilon-transitions, including q itself.
Subset Construction Method converts any NFA to an equivalent DFA where each DFA state corresponds to a subset of NFA states.`
  },
  {
    subject_code: "BCS503",
    original_name: "BCS503_Module3_Context_Free_Grammars.pdf",
    doc_type: "notes",
    module_number: 3,
    page_number: 22,
    content: `MODULE 3: CONTEXT-FREE GRAMMARS AND CHOMSKY NORMAL FORM (CNF)
A Context-Free Grammar (CFG) is a 4-tuple G = (V, T, P, S) where V is variables, T is terminals, P is production rules (A -> alpha), and S is the start symbol.
Chomsky Normal Form (CNF): A CFG is in CNF if every production is of the form:
1. A -> BC (where A, B, C are variables in V)
2. A -> a (where 'a' is a terminal in T)
Steps to Convert CFG to CNF (8 Marks):
Step 1: Eliminate epsilon-productions (A -> epsilon) by substituting nullable variables.
Step 2: Eliminate unit productions (A -> B) by replacing A -> B with all productions of B.
Step 3: Eliminate useless symbols (variables that cannot generate terminals, or are unreachable from start symbol S).
Step 4: Replace terminals in productions of length >= 2 with new variables (e.g., A -> aB becomes A -> Ca B, Ca -> a).
Step 5: Break down productions with more than two variables using cascade variables (e.g., A -> BCD becomes A -> B E1, E1 -> CD).`
  },
  {
    subject_code: "BCS503",
    original_name: "BCS503_VTU_2022_Syllabus.pdf",
    doc_type: "syllabus",
    module_number: null,
    page_number: 1,
    content: `VTU 2022 SCHEME SYLLABUS — THEORY OF COMPUTATION (BCS503, 5th Semester CSE)
Module 1: Introduction to Finite Automata, Alphabets, Strings, Languages, DFA, NFA, Equivalence of DFA and NFA, Epsilon-NFA, Epsilon-closure.
Module 2: Regular Expressions, Finite Automata and Regular Expressions, Thompson's Construction, Pumping Lemma for Regular Languages, Closure Properties, DFA Minimization.
Module 3: Context-Free Grammars (CFG), Parse Trees, Ambiguity, Pushdown Automata (PDA), Languages of PDA, Equivalence of CFG and PDA, DPDA.
Module 4: Properties of Context-Free Languages, Chomsky Normal Form (CNF), Greibach Normal Form (GNF), Pumping Lemma for Context-Free Languages, Closure and Decision Properties of CFLs.
Module 5: Turing Machines (TM), Transition Diagrams, Multi-tape & Non-deterministic TMs, Recursive and Recursively Enumerable Languages, Halting Problem, Undecidability, Rice's Theorem.
Recommended Textbooks: Hopcroft, Motwani, Ullman (Introduction to Automata Theory, Languages, and Computation); John C. Martin; Elaine Rich.`
  },
  {
    subject_code: "BCS503",
    original_name: "BCS503_Module4_Properties_of_CFL_and_PDA.pdf",
    doc_type: "notes",
    module_number: 4,
    page_number: 27,
    content: `MODULE 4: PUSHDOWN AUTOMATA (PDA) AND PUMPING LEMMA FOR CFLs
Pushdown Automaton (PDA) is a 7-tuple M = (Q, Sigma, Gamma, delta, q0, Z0, F) where:
- Q: finite set of states, Sigma: input alphabet, Gamma: stack alphabet, Z0 in Gamma: initial stack symbol, F: accepting states.
- delta: Q x (Sigma union {epsilon}) x Gamma -> finite subsets of Q x Gamma*.
- Acceptance: (1) By Final State L(M), (2) By Empty Stack N(M). Both are equivalent in expressive power to Context-Free Languages.
Pumping Lemma for Context-Free Languages (CFLs):
If L is a CFL, there exists a pumping length n >= 1 such that any string z in L with |z| >= n can be written as z = uvwxy where:
1. |vwx| <= n
2. |vx| >= 1 (both v and x cannot be empty simultaneously)
3. For all i >= 0, u v^i w x^i y is in L.
Used to prove languages like {a^n b^n c^n | n >= 0} and {ww | w in {0,1}*} are NOT context-free.`
  },
  {
    subject_code: "BCS503",
    original_name: "BCS503_Module5_Turing_Machines.pdf",
    doc_type: "notes",
    module_number: 5,
    page_number: 35,
    content: `MODULE 5: TURING MACHINES AND COMPUTABILITY
A Turing Machine is a 7-tuple M = (Q, Sigma, Gamma, delta, q0, B, F) where:
- Q: finite set of states.
- Sigma: input alphabet (not containing blank symbol B).
- Gamma: tape alphabet, where Sigma subset of Gamma, and B in Gamma.
- delta: transition function Q x Gamma -> Q x Gamma x {L, R}.
- q0: initial state.
- B: blank symbol.
- F: set of final states.
Instantaneous Description (ID) of a Turing Machine is written as alpha1 q alpha2, where alpha1 alpha2 is the tape content and the head scans the first symbol of alpha2 in state q.
The Halting Problem: Proved undecidable by Alan Turing using diagonalization.`
  },

  // -------------------------------------------------------------
  // BCS502: Computer Networks
  // -------------------------------------------------------------
  {
    subject_code: "BCS502",
    original_name: "BCS502_VTU_2022_Syllabus.pdf",
    doc_type: "syllabus",
    module_number: null,
    page_number: 1,
    content: `VTU 2022 SCHEME SYLLABUS — COMPUTER NETWORKS (BCS502, 5th Semester CSE)
Module 1: Introduction & Physical Layer — Data Communications, Network Types, Protocol Layering, TCP/IP Suite, OSI 7-Layer Model, Guided and Unguided Transmission Media, Packet Switching.
Module 2: Data Link Layer — Error Detection & Correction (Block Coding, CRC, Checksum), Data Link Control (Framing, Flow & Error Control, Stop-and-Wait, Go-Back-N, Selective Repeat), HDLC, PPP, MAC (Random Access CSMA/CD, CSMA/CA, Controlled Access).
Module 3: Network Layer — Packet Switching, IPv4 & IPv6 Addressing, Subnetting, Routing Algorithms, Distance Vector Routing (RIP), Link State Routing (OSPF), Path Vector Routing (BGP), MOSPF.
Module 4: Transport Layer — UDP, TCP Services & Segments, TCP 3-Way Handshake, Flow Control, Error Control, Congestion Control (Slow Start, Congestion Avoidance, Fast Retransmit, Fast Recovery), Leaky Bucket & Token Bucket.
Module 5: Application Layer — Client-Server Paradigm, Peer-to-Peer Networks, HTTP, DNS, DHCP, SMTP, FTP, SSH.
Recommended Textbook: Behrouz A. Forouzan, Data Communications and Networking (5th Ed.).`
  },
  {
    subject_code: "BCS502",
    original_name: "BCS502_Module1_OSI_Model.pdf",
    doc_type: "notes",
    module_number: 1,
    page_number: 5,
    content: `MODULE 1: OSI 7-LAYER REFERENCE MODEL
The ISO Open Systems Interconnection (OSI) Reference Model divides computer communication into 7 distinct layers (8/10 Marks):
1. Physical Layer: Transmits raw bits over transmission medium (cables/radio). Defines voltage levels, bit rates, pin layouts. PDU: Bits.
2. Data Link Layer: Provides node-to-node reliable delivery, framing, physical MAC addressing, flow control, and error detection (CRC). PDU: Frame.
3. Network Layer: Responsible for source-to-destination packet delivery, logical IP addressing, and routing across multiple subnets. Protocols: IPv4, IPv6, ICMP, OSPF, BGP. PDU: Packet.
4. Transport Layer: End-to-end process-to-process delivery, segmentation, flow control, and error recovery. Protocols: TCP (reliable, connection-oriented) and UDP (unreliable, connectionless). PDU: Segment.
5. Session Layer: Establishes, manages, synchronizes, and terminates communication sessions between applications. Controls duplex dialogues.
6. Presentation Layer: Handles data translation, character encoding (ASCII, Unicode), encryption/decryption (SSL/TLS), and compression.
7. Application Layer: Provides user interfaces and network services. Protocols: HTTP, DNS, SMTP, FTP, DHCP, SSH. PDU: Data/Message.`
  },
  {
    subject_code: "BCS502",
    original_name: "BCS502_Module2_Data_Link_Layer.pdf",
    doc_type: "notes",
    module_number: 2,
    page_number: 11,
    content: `MODULE 2: DATA LINK LAYER — ERROR DETECTION, FLOW CONTROL & MAC
Cyclic Redundancy Check (CRC): Error detection using polynomial division modulo-2. Sender appends r = degree(G(x)) zero bits to dataword, divides by generator polynomial G(x), and appends remainder (CRC) to form codeword. Receiver divides received codeword by G(x); non-zero remainder indicates error.
Sliding Window Protocols:
1. Stop-and-Wait ARQ: Sender transmits 1 frame and waits for ACK before sending next. Simple but low channel utilization for high bandwidth-delay products.
2. Go-Back-N ARQ: Sender window size N <= 2^m - 1, receiver window size = 1. On error/timeout, sender retransmits the lost frame and all subsequent frames.
3. Selective Repeat ARQ: Sender and receiver window size <= 2^(m-1). Only the damaged or lost frame is retransmitted; receiver buffers out-of-order frames.
CSMA/CD (Carrier Sense Multiple Access with Collision Detection): Used in wired Ethernet (IEEE 802.3); stations listen before transmitting, detect collisions, send jam signal, and run binary exponential backoff.`
  },
  {
    subject_code: "BCS502",
    original_name: "BCS502_Module3_Network_Layer_Routing.pdf",
    doc_type: "notes",
    module_number: 3,
    page_number: 15,
    content: `MODULE 3: NETWORK LAYER — IPv4/IPv6 & ROUTING PROTOCOLS
IPv4 Addressing & Subnetting: 32-bit addresses written in dotted-decimal (e.g. 192.168.1.0/24). CIDR (Classless Inter-Domain Routing) uses prefix length /n for subnet masks.
IPv6: 128-bit address space written in 8 groups of 4 hex digits; simplified fixed 40-byte header for faster router forwarding.
Unicast Routing Protocols:
1. Distance Vector Routing (DVR / Bellman-Ford): Each router shares its routing table (distance vector) with immediate neighbors periodically. Used by RIP (Routing Information Protocol, hop-count metric, max 15 hops). Suffers from count-to-infinity problem.
2. Link State Routing (LSR / Dijkstra's Shortest Path First): Each router floods Link State Packets (LSPs) to all routers to build a complete topology map, then runs Dijkstra's algorithm. Used by OSPF (Open Shortest Path First).
3. Path Vector Routing: Used by BGP (Border Gateway Protocol) for inter-autonomous-system (inter-AS) routing, preventing loops via AS-path.`
  },
  {
    subject_code: "BCS502",
    original_name: "BCS502_Module5_Application_Layer.pdf",
    doc_type: "notes",
    module_number: 5,
    page_number: 24,
    content: `MODULE 5: APPLICATION LAYER PARADIGMS AND PROTOCOLS
Client-Server vs Peer-to-Peer (P2P): Client-Server uses an always-on central server (e.g. HTTP web server), while P2P peers communicate directly without dedicated servers.
Domain Name System (DNS): Hierarchical distributed database translating human-readable domain names to IP addresses over UDP/TCP port 53 (Root -> TLD -> Authoritative name servers).
HTTP (HyperText Transfer Protocol): Stateless application protocol over TCP port 80 (HTTPS port 443) using request methods GET, POST, PUT, DELETE; persistent vs non-persistent connections.
DHCP (Dynamic Host Configuration Protocol): Automatically assigns IPv4 address, subnet mask, default gateway, and DNS server using DORA (Discover, Offer, Request, Acknowledge).`
  },
  {
    subject_code: "BCS502",
    original_name: "BCS502_Module4_Transport_Layer.pdf",
    doc_type: "notes",
    module_number: 4,
    page_number: 18,
    content: `MODULE 4: TRANSPORT LAYER PROTOCOLS AND CONGESTION CONTROL
TCP 3-Way Handshake Connection Establishment:
1. Client sends SYN (Synchronize sequence number = x).
2. Server responds with SYN-ACK (ACK = x + 1, SYN sequence number = y).
3. Client sends ACK (ACK = y + 1). Connection is ESTABLISHED.
TCP Congestion Control Algorithms (8 Marks):
1. Slow Start: Congestion window (cwnd) begins at 1 MSS and doubles every RTT (exponential growth: 1, 2, 4, 8) until it reaches ssthresh (slow start threshold).
2. Congestion Avoidance: Once cwnd >= ssthresh, cwnd increases linearly by 1 MSS per RTT.
3. Fast Retransmit: Upon receiving 3 duplicate ACKs, TCP retransmits the missing segment immediately without waiting for the retransmission timeout (RTO).
4. Fast Recovery: cwnd is set to ssthresh + 3 MSS, and increases linearly.
Leaky Bucket vs Token Bucket:
- Leaky Bucket discharges packets at a strictly constant rate, smoothing bursty traffic.
- Token Bucket allows bursts of traffic up to the bucket capacity while maintaining an average rate.`
  },

  // -------------------------------------------------------------
  // BCS304: Data Structures and Applications
  // -------------------------------------------------------------
  {
    subject_code: "BCS304",
    original_name: "BCS304_VTU_2022_Syllabus.pdf",
    doc_type: "syllabus",
    module_number: null,
    page_number: 1,
    content: `VTU 2022 SCHEME SYLLABUS — DATA STRUCTURES AND APPLICATIONS (BCS304, CSE)
Module 1: Introduction, Pointers, Dynamic Memory Allocation (malloc, calloc, realloc, free), Arrays, Structures, Polynomials, Sparse Matrices, Strings & KMP Pattern Matching.
Module 2: Stacks (Push/Pop, Infix to Postfix, Postfix Evaluation), Recursion (Tower of Hanoi, Ackermann's Function), Queues, Circular Queues, Deques, Priority Queues.
Module 3: Linked Lists — Singly Linked Lists, Circular Linked Lists, Doubly Linked Lists, Polynomial Addition and Sparse Matrix Representation using Linked Lists.
Module 4: Trees — Binary Trees, Inorder/Preorder/Postorder Traversals, Expression Trees, Binary Search Trees (BST), Threaded Binary Trees, AVL Trees and Rotations (LL, RR, LR, RL).
Module 5: Graphs & Hashing — Graph Representations (Adjacency Matrix/List), BFS, DFS, Hash Tables, Collision Resolution (Linear Probing, Quadratic Probing, Double Hashing, Chaining).
Recommended Textbook: Horowitz, Sahni, Anderson-Freed, Fundamentals of Data Structures in C.`
  },
  {
    subject_code: "BCS304",
    original_name: "BCS304_Module2_Infix_Postfix_and_Recursion.pdf",
    doc_type: "notes",
    module_number: 2,
    page_number: 12,
    content: `MODULE 2: STACK APPLICATIONS — INFIX TO POSTFIX & RECURSION
Infix to Postfix Conversion using Stack:
1. Scan infix expression from left to right.
2. If operand, append to postfix output.
3. If '(', push onto stack.
4. If ')', pop and output until '(' is encountered.
5. If operator, pop operators from stack with higher or equal precedence (for left-associative operators) and output them, then push current operator.
6. After scanning, pop all remaining operators from stack.
Postfix Evaluation: Scan left to right; push operands onto stack; on operator, pop top two operands (B = pop, A = pop), compute A op B, and push result.
Recursion: Tower of Hanoi moves n disks in 2^n - 1 moves (T(n) = 2T(n-1) + 1).`
  },
  {
    subject_code: "BCS304",
    original_name: "BCS304_Module3_Linked_Lists.pdf",
    doc_type: "notes",
    module_number: 3,
    page_number: 19,
    content: `MODULE 3: LINKED LISTS (SINGLY, CIRCULAR, DOUBLY)
Singly Linked List (SLL): Dynamic collection of nodes where each node contains data and a next pointer (struct Node { int data; struct Node *link; }). Supports O(1) insertion/deletion at front.
Circular Singly Linked List: Last node's link points back to the first (or header) node instead of NULL, enabling continuous traversal and efficient queue/polynomial representation.
Doubly Linked List (DLL): Each node has llink (previous), data, and rlink (next) pointers, allowing O(1) bidirectional traversal and deletion given a node pointer.`
  },
  {
    subject_code: "BCS304",
    original_name: "BCS304_Module5_Graphs_and_Hashing.pdf",
    doc_type: "notes",
    module_number: 5,
    page_number: 34,
    content: `MODULE 5: GRAPHS (BFS, DFS) AND HASHING
Graph Traversals:
- Breadth First Search (BFS): Uses a Queue (FIFO) to explore vertices level by level. Time complexity O(V + E) using adjacency list.
- Depth First Search (DFS): Uses a Stack (or recursion) to explore as deep as possible before backtracking. Time complexity O(V + E).
Hashing & Collision Resolution:
Hash function h(k) = k mod m maps keys to table indices.
Collision occurs when h(k1) = h(k2) for k1 != k2.
Resolution Techniques:
1. Open Addressing: Linear Probing h(k,i) = (h(k) + i) mod m (suffers from primary clustering); Quadratic Probing h(k,i) = (h(k) + c1*i + c2*i^2) mod m; Double Hashing h(k,i) = (h1(k) + i*h2(k)) mod m.
2. Separate Chaining: Each bucket holds a linked list of colliding keys.`
  },
  {
    subject_code: "BCS304",
    original_name: "BCS304_Module1_Stacks_and_Queues.pdf",
    doc_type: "notes",
    module_number: 1,
    page_number: 6,
    content: `MODULE 1: LINEAR DATA STRUCTURES - STACKS AND QUEUES
Definition: A Stack is an ordered list in which insertions and deletions are made at one end called the Top. It operates on LIFO (Last In First Out) principle.
Algorithm for Push Operation on Stack S of size MAX:
Step 1: If Top == MAX - 1, then print "Stack Overflow" and exit.
Step 2: Set Top = Top + 1.
Step 3: Set S[Top] = item.
Step 4: Exit.
Algorithm for Pop Operation:
Step 1: If Top == -1, then print "Stack Underflow" and exit.
Step 2: Set item = S[Top].
Step 3: Set Top = Top - 1.
Step 4: Return item.
Circular Queue: Solves false overflow condition of linear queue.
Condition for Circular Queue Full: (rear + 1) % MAX == front.
Condition for Circular Queue Empty: front == -1.`
  },
  {
    subject_code: "BCS304",
    original_name: "BCS304_Module4_Trees_and_AVL.pdf",
    doc_type: "notes",
    module_number: 4,
    page_number: 28,
    content: `MODULE 4: BINARY SEARCH TREES AND AVL TREES
Binary Search Tree (BST) Property: For every node X, all values in its left subtree are less than X.val, and all values in its right subtree are greater than X.val.
Inorder traversal of BST yields elements in strictly sorted ascending order.
AVL Tree (Adelson-Velsky and Landis):
A self-balancing Binary Search Tree where the Balance Factor (BF) of every node is in {-1, 0, +1}.
Balance Factor: BF(node) = Height(Left_Subtree) - Height(Right_Subtree).
Four Rotations to restore AVL balance (8 Marks):
1. LL Rotation (Single Right Rotation): Applied when insertion occurs in the left subtree of the left child.
2. RR Rotation (Single Left Rotation): Applied when insertion occurs in the right subtree of the right child.
3. LR Rotation (Double Rotation: Left then Right): Applied when insertion occurs in the right subtree of the left child.
4. RL Rotation (Double Rotation: Right then Left): Applied when insertion occurs in the left subtree of the right child.`
  },

  // -------------------------------------------------------------
  // BMATS101: Mathematics-I for CSE
  // -------------------------------------------------------------
  {
    subject_code: "BMATS101",
    original_name: "BMATS101_Module3_Matrices_and_Rank.pdf",
    doc_type: "notes",
    module_number: 3,
    page_number: 12,
    content: `MODULE 3: MATRICES, RANK, AND LINEAR SYSTEMS
Rank of a Matrix: The rank of a matrix A (denoted rho(A)) is the number of non-zero rows in its row-echelon form.
Row Echelon Form Properties:
1. All zero rows are at the bottom.
2. The leading non-zero element (pivot) of a non-zero row appears strictly to the right of the leading element of the row above it.
Consistency of Linear System AX = B:
- If rho(A) != rho([A|B]): System is Inconsistent (No solution).
- If rho(A) == rho([A|B]) == n (number of variables): Unique solution.
- If rho(A) == rho([A|B]) < n: Infinitely many solutions (system has n - r free parameters).
Gauss Elimination: Transforms augmented matrix [A|B] to upper triangular form using elementary row operations, then finds solutions via back-substitution.`
  },
  {
    subject_code: "BMATS101",
    original_name: "BMATS101_Module4_Eigenvalues.pdf",
    doc_type: "notes",
    module_number: 4,
    page_number: 24,
    content: `MODULE 4: EIGENVALUES AND EIGENVECTORS
Characteristic Equation: For a square matrix A of order n, det(A - lambda * I) = 0.
Properties of Eigenvalues:
1. Sum of eigenvalues equals the Trace of matrix A (sum of main diagonal elements): sum(lambda_i) = tr(A).
2. Product of eigenvalues equals the Determinant of matrix A: prod(lambda_i) = det(A).
3. The eigenvalues of a triangular or diagonal matrix are simply its diagonal entries.
4. If lambda is an eigenvalue of A, then lambda^k is an eigenvalue of A^k, and 1/lambda is an eigenvalue of A^(-1) (if A is invertible).
Cayley-Hamilton Theorem: Every square matrix satisfies its own characteristic equation, i.e., p(A) = 0. Used to compute A^(-1) and higher matrix powers A^n.`
  },

  // -------------------------------------------------------------
  // BMATS201: Mathematics-II for CSE
  // -------------------------------------------------------------
  {
    subject_code: "BMATS201",
    original_name: "BMATS201_Module5_Laplace_Transforms.pdf",
    doc_type: "notes",
    module_number: 5,
    page_number: 15,
    content: `MODULE 5: LAPLACE TRANSFORMS AND INVERSE LAPLACE
Definition: L{f(t)} = integral from 0 to infinity of e^(-st) * f(t) dt.
Standard Laplace Transforms:
1. L{1} = 1 / s (s > 0)
2. L{t^n} = n! / s^(n+1) (for integer n >= 0)
3. L{e^(at)} = 1 / (s - a) (s > a)
4. L{sin(at)} = a / (s^2 + a^2)
5. L{cos(at)} = s / (s^2 + a^2)
6. L{sinh(at)} = a / (s^2 - a^2)
7. L{cosh(at)} = s / (s^2 - a^2)
First Shifting Theorem: If L{f(t)} = F(s), then L{e^(at) f(t)} = F(s - a).
Convolution Theorem: L^(-1){F(s) * G(s)} = integral from 0 to t of f(u) * g(t - u) du.`
  },

  // -------------------------------------------------------------
  // BCS301: Mathematics-III for Computer Science
  // -------------------------------------------------------------
  {
    subject_code: "BCS301",
    original_name: "BCS301_Module1_Fourier_Series.pdf",
    doc_type: "notes",
    module_number: 1,
    page_number: 10,
    content: `MODULE 1: FOURIER SERIES AND HARMONIC ANALYSIS
Dirichlet's Conditions for Fourier Expansion of f(x) in (c, c + 2L):
1. f(x) is single-valued and periodic with period 2L.
2. f(x) and its derivatives are piecewise continuous.
3. f(x) has a finite number of finite discontinuities in any period.
4. f(x) has a finite number of maxima and minima in any period.
Euler's Fourier Series Formula:
f(x) = a0 / 2 + sum_{n=1}^infinity [an * cos(n pi x / L) + bn * sin(n pi x / L)]
where:
- a0 = (1 / L) * integral from c to c+2L of f(x) dx
- an = (1 / L) * integral from c to c+2L of f(x) * cos(n pi x / L) dx
- bn = (1 / L) * integral from c to c+2L of f(x) * sin(n pi x / L) dx`
  },

  // -------------------------------------------------------------
  // BCS405A: Discrete Mathematical Structures (M4)
  // -------------------------------------------------------------
  {
    subject_code: "BCS405A",
    original_name: "BCS405A_Module1_Logic_and_Proofs.pdf",
    doc_type: "notes",
    module_number: 1,
    page_number: 7,
    content: `MODULE 1: MATHEMATICAL LOGIC AND LAWS OF LOGIC
Proposition: A declarative statement that is either True (T) or False (F), but not both.
Connectives: Conjunction (p AND q), Disjunction (p OR q), Negation (NOT p), Implication (p -> q), Biconditional (p <-> q).
Truth Table for Conditional p -> q:
p -> q is False ONLY when p is True and q is False. In all other cases, it is True.
Key Logical Equivalences (De Morgan's Laws):
1. ~(p AND q) <=> ~p OR ~q
2. ~(p OR q) <=> ~p AND ~q
Rules of Inference:
- Modus Ponens: From p and (p -> q), infer q.
- Modus Tollens: From ~q and (p -> q), infer ~p.
- Hypothetical Syllogism: From (p -> q) and (q -> r), infer (p -> r).`
  }
];

async function ingestAll() {
  console.log("=========================================================");
  console.log("Ingesting Comprehensive VTU 2022 Scheme Study Materials");
  console.log("=========================================================\n");

  const { data: subjects, error: sErr } = await supabase.from("subjects").select("id, code, name");
  if (sErr || !subjects) {
    console.error("Failed to load subjects:", sErr);
    process.exit(1);
  }

  const subjectMap = new Map();
  subjects.forEach((s) => subjectMap.set(s.code, s.id));

  for (const item of KNOWLEDGE_BASE) {
    const subjectId = subjectMap.get(item.subject_code);
    if (!subjectId) {
      console.warn(`Subject ${item.subject_code} not found in DB!`);
      continue;
    }

    console.log(`Processing: [${item.subject_code}] ${item.original_name} (Module ${item.module_number})...`);

    // 1. Create document record
    const { data: doc, error: dErr } = await supabase
      .from("documents")
      .insert({
        subject_id: subjectId,
        storage_path: `notes/${item.original_name}`,
        original_name: item.original_name,
        doc_type: item.doc_type,
        module_number: item.module_number,
        scheme: "2022",
        status: "done",
      })
      .select()
      .single();

    if (dErr || !doc) {
      console.error(`Document insert error for ${item.original_name}:`, dErr);
      continue;
    }

    // 2. Generate embedding with gemini-embedding-2 (768 dimensions)
    const embedRes = await ai.models.embedContent({
      model: "gemini-embedding-2",
      contents: item.content,
      config: {
        taskType: "RETRIEVAL_DOCUMENT",
        outputDimensionality: 768,
      },
    });

    const vector = embedRes.embeddings?.[0]?.values;
    if (!vector || vector.length !== 768) {
      console.error(`Invalid vector for ${item.original_name}: length = ${vector?.length}`);
      continue;
    }

    // 3. Store chunk
    const { error: cErr } = await supabase.from("chunks").insert({
      document_id: doc.id,
      subject_id: subjectId,
      content: item.content,
      content_tokens: Math.ceil(item.content.length / 4),
      page_number: item.page_number,
      module_number: item.module_number,
      chunk_index: 0,
      subject_code: item.subject_code,
      scheme: "2022",
      doc_type: item.doc_type,
      embedding_model: "gemini-embedding-2",
      embedding_dim: 768,
      embedding: vector,
    });

    if (cErr) {
      console.error(`Chunk insert error for ${item.original_name}:`, cErr);
    } else {
      console.log(`  -> Successfully stored chunk with 768-dim vector (Page ${item.page_number})`);
    }
  }

  // Count total chunks
  const { count } = await supabase.from("chunks").select("*", { count: "exact", head: true });
  console.log(`\n✅ INGESTION COMPLETE! Total chunks in database: ${count}`);
}

ingestAll().catch(console.error);
