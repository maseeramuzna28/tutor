#!/usr/bin/env node
/**
 * scripts/verify-models.mjs
 *
 * Verifies that the configured Gemini models are available and working.
 * Run AFTER adding your GEMINI_API_KEY to .env.local:
 *
 *   node -r dotenv/config scripts/verify-models.mjs dotenv_config_path=.env.local
 *
 * Or if dotenv-cli is installed:
 *   npx dotenv -e .env.local -- node scripts/verify-models.mjs
 *
 * Records: model IDs, embedding dimension, test call result, and date.
 */

import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';

// Automatically parse .env.local if present
const envPath = path.resolve('.env.local');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
      const idx = trimmed.indexOf('=');
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim();
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2';
const GEMINI_EMBEDDING_DIM = parseInt(process.env.GEMINI_EMBEDDING_DIM || '768', 10);

if (!GEMINI_API_KEY || GEMINI_API_KEY === 'your-gemini-api-key-here') {
  console.error('❌ GEMINI_API_KEY is not set in .env.local. Add your key first.');
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

async function listModels() {
  console.log('\n📋 Listing available Gemini models…');
  try {
    const models = await ai.models.list();
    const available = [];
    for await (const model of models) {
      available.push(model.name);
    }
    return available;
  } catch (err) {
    console.warn('⚠️  Could not list models:', err.message);
    return [];
  }
}

async function testGenerationModel(modelId) {
  console.log(`\n🧠 Testing generation model: ${modelId}`);
  try {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: 'Reply with exactly: {"status":"ok","model":"' + modelId + '"}',
      config: {
        responseMimeType: 'application/json',
        maxOutputTokens: 50,
        temperature: 0,
      },
    });
    const text = response.text;
    console.log(`   ✅ Response: ${text?.slice(0, 100)}`);
    return { ok: true, text };
  } catch (err) {
    console.error(`   ❌ Failed: ${err.message}`);
    return { ok: false, error: err.message };
  }
}

async function testEmbeddingModel(modelId, dim) {
  console.log(`\n🔢 Testing embedding model: ${modelId} (target dim: ${dim})`);
  try {
    const response = await ai.models.embedContent({
      model: modelId,
      contents: 'VTU Data Structures stack queue linked list',
      config: {
        taskType: 'RETRIEVAL_DOCUMENT',
        outputDimensionality: dim,
      },
    });
    const values = response.embeddings?.[0]?.values;
    if (!Array.isArray(values)) {
      throw new Error('No values in embedding response. Response: ' + JSON.stringify(response));
    }
    console.log(`   ✅ Embedding dimension: ${values.length} (expected ${dim})`);
    console.log(`   ✅ First 5 values: [${values.slice(0, 5).map(v => v.toFixed(4)).join(', ')}]`);
    if (values.length !== dim) {
      console.warn(`   ⚠️  Dimension mismatch! Got ${values.length}, expected ${dim}. Update GEMINI_EMBEDDING_DIM.`);
    }
    return { ok: true, dim: values.length };
  } catch (err) {
    console.error(`   ❌ Failed: ${err.message}`);
    return { ok: false, error: err.message };
  }
}

async function main() {
  console.log('='.repeat(60));
  console.log('TUTO Gemini Model Verification Script');
  console.log('='.repeat(60));
  console.log(`Date: ${new Date().toISOString()}`);
  console.log(`Primary model:   ${GEMINI_MODEL}`);
  console.log(`Fallback model:  ${GEMINI_FALLBACK_MODEL}`);
  console.log(`Embedding model: ${GEMINI_EMBEDDING_MODEL}`);
  console.log(`Target dim:      ${GEMINI_EMBEDDING_DIM}`);

  const availableModels = await listModels();
  if (availableModels.length > 0) {
    const genOk = availableModels.some(m => m.includes(GEMINI_MODEL.replace('models/', '')));
    const fallbackOk = availableModels.some(m => m.includes(GEMINI_FALLBACK_MODEL.replace('models/', '')));
    const embOk = availableModels.some(m => m.includes(GEMINI_EMBEDDING_MODEL.replace('models/', '')));
    console.log(`\n📋 ${GEMINI_MODEL} (Primary) in list: ${genOk ? '✅ yes' : '⚠️  not found'}`);
    console.log(`📋 ${GEMINI_FALLBACK_MODEL} (Fallback) in list: ${fallbackOk ? '✅ yes' : '⚠️  not found'}`);
    console.log(`📋 ${GEMINI_EMBEDDING_MODEL} (Embedding) in list: ${embOk ? '✅ yes' : '⚠️  not found'}`);
  }

  const primaryResult = await testGenerationModel(GEMINI_MODEL);
  const fallbackResult = await testGenerationModel(GEMINI_FALLBACK_MODEL);
  const embResult = await testEmbeddingModel(GEMINI_EMBEDDING_MODEL, GEMINI_EMBEDDING_DIM);

  console.log('\n' + '='.repeat(60));
  console.log('SUMMARY');
  console.log('='.repeat(60));
  console.log(`Primary  (${GEMINI_MODEL}): ${primaryResult.ok ? '✅ PASS' : '⚠️ FAIL (Fallback will take over during spikes)'}`);
  console.log(`Fallback (${GEMINI_FALLBACK_MODEL}): ${fallbackResult.ok ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Embedding (${GEMINI_EMBEDDING_MODEL}): ${embResult.ok ? '✅ PASS' : '❌ FAIL'}`);
  if (embResult.ok) {
    console.log(`Embedding dimension confirmed: ${embResult.dim}`);
  }

  if (!fallbackResult.ok || !embResult.ok) {
    console.log('\n❌ Critical failure: Fallback model or Embedding model failed.');
    process.exit(1);
  }

  console.log('\n✅ Verification complete. System is ready for tutoring requests.');
  process.exit(0);
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
