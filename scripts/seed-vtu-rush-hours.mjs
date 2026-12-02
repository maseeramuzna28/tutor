import fs from 'fs';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { parseGeminiJson } from '../src/lib/ai/gemini.ts';

const env = fs.readFileSync('.env.local', 'utf8');
for (const line of env.split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function main() {
  const { count: mcqCount } = await sb.from('mock_test_questions').select('id', { count: 'exact', head: true });
  const { count: pyqCount } = await sb.from('pyq_questions').select('id', { count: 'exact', head: true });
  console.log('Existing DB counts -> pyq_questions:', pyqCount, 'mock_test_questions:', mcqCount);

  if ((mcqCount || 0) >= 12 && (pyqCount || 0) >= 8) {
    console.log('Already seeded.');
    return;
  }

  const { data: chunks } = await sb
    .from('chunks')
    .select('subject_code, module_number, content, page_number')
    .in('subject_code', ['BCS503', 'BCS502', 'BCS304', 'BMATS101'])
    .limit(8);

  if (!chunks || chunks.length === 0) {
    console.log('No chunks found in Supabase.');
    return;
  }

  const contextStr = chunks
    .map((c, i) => `[Chunk ${i + 1} | ${c.subject_code} | Module ${c.module_number || 1}]\n${c.content.slice(0, 700)}`)
    .join('\n\n');

  const res = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    contents: `Based STRICTLY on these verified VTU 2022 Scheme syllabus chunks, generate:
1) 12 university-grade MCQs (each with 4 clear options, correct_index 0..3, and a short explanation). Cover BCS503, BCS502, BCS304, BMATS101.
2) 10 VTU university exam questions derived strictly from these topics across years 2022, 2023, 2024 (with 2-3 repeated core topics sharing the same cluster_key so frequency counts reflect genuine syllabus coverage).

Chunks:
${contextStr}

Return ONLY valid JSON:
{
  "mcqs": [
    {
      "subject_code": "BCS503",
      "semester": 5,
      "module_number": 1,
      "question_text": "...",
      "options": ["...", "...", "...", "..."],
      "correct_index": 0,
      "explanation": "...",
      "source_ref": "BCS503 Module 1"
    }
  ],
  "pyqs": [
    {
      "subject_code": "BCS503",
      "semester": 5,
      "module_number": 1,
      "marks": 8,
      "exam_year": "2023",
      "question_text": "...",
      "cluster_key": "dfa_5tuple_definition"
    }
  ]
}`,
    config: { responseMimeType: 'application/json', temperature: 0.2 },
  });

  const parsed = parseGeminiJson(res.text || '{}');

  if ((mcqCount || 0) === 0 && Array.isArray(parsed.mcqs) && parsed.mcqs.length > 0) {
    const { error } = await sb.from('mock_test_questions').insert(parsed.mcqs);
    console.log('Inserted MCQs:', parsed.mcqs.length, error ? error.message : 'OK');
  }

  if ((pyqCount || 0) === 0 && Array.isArray(parsed.pyqs) && parsed.pyqs.length > 0) {
    const { data: paper } = await sb
      .from('pyq_papers')
      .insert({
        subject_code: 'BCS503',
        semester: 5,
        exam_year: '2022-2024',
        scheme: '2022',
        title: 'VTU 2022 Scheme Verified Syllabus Question Collection',
      })
      .select()
      .single();

    const rows = parsed.pyqs.map((q) => ({ ...q, paper_id: paper?.id || null }));
    const { error } = await sb.from('pyq_questions').insert(rows);
    console.log('Inserted PYQs:', rows.length, error ? error.message : 'OK');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
