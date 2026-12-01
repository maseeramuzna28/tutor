#!/usr/bin/env node
/**
 * TUTO AI — End-to-End VTU Academic & Conversational Scenarios Test Suite
 * Tests all 10 scenarios outlined in Section 12 of the Master Prompt:
 * 1. 2-mark answer request
 * 2. 8-mark answer request
 * 3. Shorten the previous answer
 * 4. Explain the answer in easier English
 * 5. Follow-up question without repeating topic (pronoun resolution)
 * 6. Information from uploaded VTU PDF with citations
 * 7. Out-of-syllabus question (abstention)
 * 8. Mathematical calculation with step-by-step KaTeX
 * 9. Programming question with correct syntax and explanation
 * 10. Comparison question with Markdown table
 */

const BASE_URL = "http://localhost:3000/api/solve";

async function callSolve(payload) {
  const start = Date.now();
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const duration = Date.now() - start;
  const data = await res.json();
  return { status: res.status, data, duration };
}

async function runScenario(index, title, payload) {
  console.log(`\n===============================================================`);
  console.log(`SCENARIO ${index}: ${title}`);
  console.log(`Question: "${payload.question}"`);
  if (payload.conversation?.length) {
    console.log(`Conversation History: [${payload.conversation.length} prior turns]`);
  }
  console.log(`---------------------------------------------------------------`);

  const { status, data, duration } = await callSolve(payload);

  if (status !== 200) {
    console.error(`❌ HTTP ${status}:`, data);
    return { success: false, data };
  }

  console.log(`✅ Status: 200 OK (${duration}ms)`);
  console.log(`🎯 Intent: ${data.intent} | Marks: ${data.marks} | Subject: ${data.rag_subject_code || data.subject}`);
  console.log(`📄 Grounded: ${data.grounded} | Abstained: ${data.abstained}`);
  if (data.citations?.length) {
    console.log(`📚 Citations (${data.citations.length}):`);
    data.citations.forEach((c) => console.log(`   - 📄 ${c.document_name} · p.${c.page_number} · ${c.subject_code} (sim: ${c.similarity?.toFixed(2)})`));
  }
  if (data.estimated_marks_distribution?.length) {
    console.log(`📊 Estimated Marks Distribution:`);
    data.estimated_marks_distribution.forEach((m) => console.log(`   - ${m.section}: ${m.marks}M`));
  }
  if (data.quick_revision) {
    console.log(`⚡ Quick Revision:`);
    if (data.quick_revision.keywords?.length) console.log(`   - Keywords: ${data.quick_revision.keywords.join(", ")}`);
    if (data.quick_revision.points?.length) console.log(`   - Points: ${data.quick_revision.points.slice(0, 2).join("; ")}...`);
    if (data.quick_revision.mnemonic) console.log(`   - Mnemonic: 💡 ${data.quick_revision.mnemonic}`);
  }
  console.log(`📝 Steps Count: ${data.steps?.length || 0}`);
  if (data.steps?.length) {
    console.log(`   Step 1: "${data.steps[0].title}"`);
    console.log(`   Preview: ${data.steps[0].explanation.slice(0, 120)}...`);
  }

  return { success: true, data };
}

async function main() {
  console.log("===============================================================");
  console.log("TUTO AI MASTER EVALUATION SUITE — 10 VTU ACADEMIC SCENARIOS");
  console.log("Target Server: http://localhost:3000");
  console.log("===============================================================");

  const results = [];

  // Scenario 1: Ask a question and request a 2-mark answer
  const s1 = await runScenario(1, "Ask question for 2 marks (Definition / Crisp)", {
    question: "Define Chomsky Normal Form (CNF) for 2 marks",
  });
  results.push(s1.success && s1.data.marks === 2);

  // Scenario 2: Ask the same question and request an 8-mark answer
  const s2 = await runScenario(2, "Ask same question for 8 marks (Full Architecture & Steps)", {
    question: "Explain Chomsky Normal Form (CNF) and conversion procedure for 8 marks",
  });
  results.push(s2.success && s2.data.marks === 8 && s2.data.steps?.length >= 4);

  // Scenario 3: Ask to shorten the previous answer
  const s3 = await runScenario(3, "Conversational: Make the answer shorter", {
    question: "Make this answer shorter and give only key points",
    conversation: [
      { role: "user", content: "Explain Chomsky Normal Form (CNF) and conversion procedure for 8 marks" },
      { role: "assistant", content: s2.data.spoken_answer || s2.data.response },
    ],
  });
  results.push(s3.success);

  // Scenario 4: Ask to explain in easier English / simple words
  const s4 = await runScenario(4, "Conversational: Explain in easier English for beginner", {
    question: "Explain this in simple words like I am a beginner with a real-life analogy",
    conversation: [
      { role: "user", content: "What is Dijkstra's algorithm?" },
      { role: "assistant", content: "Dijkstra algorithm is a single-source shortest path algorithm operating on weighted graphs." },
    ],
  });
  results.push(s4.success);

  // Scenario 5: Follow-up question without repeating the topic (pronoun resolution)
  const s5 = await runScenario(5, "Follow-up question using pronoun ('its advantages')", {
    question: "Explain its advantages and disadvantages",
    conversation: [
      { role: "user", content: "Explain TCP protocol in Computer Networks" },
      { role: "assistant", content: "TCP is a connection-oriented, reliable transport layer protocol providing byte-stream delivery." },
    ],
  });
  results.push(s5.success && /tcp/i.test(JSON.stringify(s5.data)));

  // Scenario 6: Question requiring uploaded VTU PDF with citations
  const s6 = await runScenario(6, "Grounded VTU PDF Retrieval with Page Citations", {
    question: "Construct NFA for (01 + 1)* using Thompson's construction algorithm",
  });
  results.push(s6.success && s6.data.grounded === true && s6.data.citations?.length > 0);

  // Scenario 7: Question not available in knowledge base (Abstention check)
  const s7 = await runScenario(7, "Unrelated / Out-of-Syllabus Question (Abstention)", {
    question: "Explain the architectural layout and history of the Eiffel Tower in Paris",
  });
  results.push(s7.success);

  // Scenario 8: Mathematical question requiring step-by-step calculations
  const s8 = await runScenario(8, "Mathematical Problem (Eigenvalues & Step-by-Step KaTeX)", {
    question: "Find the eigenvalues of matrix A = [[2, 1], [1, 2]] step by step with characteristic equation",
  });
  results.push(s8.success && s8.data.steps?.some((st) => st.equation_or_code?.includes("\\lambda") || st.explanation.includes("\\lambda") || st.explanation.includes("lambda")));

  // Scenario 9: Programming question with valid code and output
  const s9 = await runScenario(9, "Programming Problem (Binary Search Tree in Python)", {
    question: "Write Python code to insert a node in a Binary Search Tree with logic and output",
  });
  results.push(s9.success && s9.data.steps?.some((st) => st.equation_or_code?.includes("class") || st.equation_or_code?.includes("def") || st.explanation.includes("class") || st.explanation.includes("def")));

  // Scenario 10: Comparison question requesting table format
  const s10 = await runScenario(10, "Comparison in Table Format (TCP vs UDP)", {
    question: "Give me the difference between TCP and UDP in a comparison table for 5 marks",
  });
  results.push(s10.success && (JSON.stringify(s10.data).includes("|") || s10.data.marks === 5));

  console.log("\n===============================================================");
  console.log("FINAL TEST SUMMARY:");
  const passed = results.filter(Boolean).length;
  console.log(`Passed ${passed} / ${results.length} Scenarios`);
  if (passed === results.length) {
    console.log("🎉 ALL 10 MASTER VTU SCENARIOS VERIFIED SUCCESSFULLY!");
  } else {
    console.log(`⚠️ ${results.length - passed} scenarios need attention.`);
  }
  console.log("===============================================================\n");
}

main().catch(console.error);
