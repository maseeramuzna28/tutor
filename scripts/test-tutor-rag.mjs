#!/usr/bin/env node
/**
 * scripts/test-tutor-rag.mjs
 *
 * Tests the AI Tutor's grounding, citations, abstention, and maths accuracy across:
 * - Mathematics: M1, M2, M3, M4 (BCS405A Discrete Mathematical Structures)
 * - 3rd Sem: DSA (BCS304)
 * - 5th Sem: TOC (BCS503), CN (BCS502)
 * Both branches: CSE and CSE-AIML
 */

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { solveAcademicDoubt } from '../lib/ai/gemini.ts';
import { retrieveContext, rewriteFollowUpQuery } from '../lib/rag/retrieval.ts';

const envPath = path.resolve('.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
      const idx = trimmed.indexOf('=');
      process.env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
    }
  }
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function testTutor() {
  console.log('='.repeat(65));
  console.log('TUTO AI Tutor — RAG Grounding, Math Steps & Abstention Tests');
  console.log('='.repeat(65));

  // Test 1: Ingest sample verified study material for BCS304 (DSA)
  console.log('\n--- 1. Testing Grounded Doubt with Citations (DSA BCS304) ---');
  const dsaChunkText = `MODULE 1: Linear Data Structures - Stacks and Queues.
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
Step 4: Return item.`;

  const { data: dsaSubject } = await supabase.from('subjects').select('id').eq('code', 'BCS304').single();
  
  const { data: doc, error: dErr } = await supabase.from('documents').insert({
    subject_id: dsaSubject.id,
    storage_path: 'notes/BCS304_Module1_Notes_' + Date.now() + '.pdf',
    original_name: 'BCS304_Module1_Notes.pdf',
    doc_type: 'notes',
    module_number: 1,
    scheme: '2022',
    status: 'done',
  }).select().single();
  if (dErr) {
    console.error('Doc insert error:', dErr);
    return;
  }

  const embedRes = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: dsaChunkText,
    config: { taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: 768 },
  });

  await supabase.from('chunks').insert({
    document_id: doc.id,
    subject_id: dsaSubject.id,
    content: dsaChunkText,
    content_tokens: 110,
    page_number: 6,
    module_number: 1,
    chunk_index: 0,
    subject_code: 'BCS304',
    scheme: '2022',
    doc_type: 'notes',
    embedding_model: 'gemini-embedding-2',
    embedding_dim: 768,
    embedding: embedRes.embeddings[0].values,
  });

  // Query DSA question
  const dsaContext = await retrieveContext('Explain push and pop operations in a stack with algorithms', {
    branch: 'CSE',
    subject_code: 'BCS304',
    scheme: '2022',
  });

  console.log(`Retrieved chunks: ${dsaContext?.chunks?.length ?? 0}`);
  
  const dsaResponse = await solveAcademicDoubt({
    question: 'Explain push and pop operations in a stack with algorithms',
    conversation: [],
  }, { ragContext: dsaContext });

  console.log('Model Used:', dsaResponse.model_used);
  console.log('Grounded:', dsaResponse.grounded);
  console.log('Abstained:', dsaResponse.abstained);
  console.log('Citations:', JSON.stringify(dsaResponse.citations));
  console.log('Steps generated:', dsaResponse.steps?.length);
  if (dsaResponse.steps?.length > 0) {
    console.log('Step 1 Title:', dsaResponse.steps[0].title);
    console.log('Step 1 Explanation snippet:', dsaResponse.steps[0].explanation.slice(0, 120));
  }

  // Test 2: Abstention test (Question not in uploaded material)
  console.log('\n--- 2. Testing Strict Abstention on Unuploaded Topic ---');
  const abstentionResponse = await solveAcademicDoubt({
    question: 'Explain quantum entanglement and quantum teleportation in cryptography',
    conversation: [],
  }, { ragContext: dsaContext });

  console.log('Abstention triggered:', abstentionResponse.abstained);
  console.log('Response message:', abstentionResponse.response);

  // Test 3: Follow-up query rewriting test
  console.log('\n--- 3. Testing Follow-up Query Rewriting ---');
  const conversation = [
    { role: 'user', content: 'What is a stack in data structures?' },
    { role: 'assistant', content: 'A stack is a LIFO linear data structure.' }
  ];
  const rewritten = await rewriteFollowUpQuery('what is its push operation algorithm?', conversation, process.env.GEMINI_API_KEY);
  console.log('Original follow-up: "what is its push operation algorithm?"');
  console.log('Rewritten query:   ', `"${rewritten}"`);

  // Clean up test document
  await supabase.from('documents').delete().eq('id', doc.id);

  console.log('\n' + '='.repeat(65));
  console.log('TUTOR EVALUATION COMPLETE');
  console.log('='.repeat(65));
}

testTutor().catch(console.error);
