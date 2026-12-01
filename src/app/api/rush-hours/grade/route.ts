// POST /api/rush-hours/grade - AI Rubric Evaluator for VTU Engineering Exams
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { GoogleGenAI } from '@google/genai';
import { retrieveContext, detectSubjectFromQuestion } from '@/lib/rag/retrieval';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { question, studentAnswer, subject, targetMarks = 10, moduleNumber = 1 } = body;

    if (!question || typeof question !== 'string') {
      return apiError('Question is required for rubric evaluation.', 400);
    }
    if (!studentAnswer || typeof studentAnswer !== 'string') {
      return apiError('Student answer is required for grading.', 400);
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return apiError('GEMINI_API_KEY is not configured on the server.', 500);
    }

    const detected = detectSubjectFromQuestion(question + ' ' + (subject || ''));
    const ragContext = await retrieveContext(question, {
      branch: detected?.branch || 'CSE',
      subject_code: detected?.subject_code || 'BCS503',
      scheme: '2022',
    }).catch(() => null);

    const ragSnippet = ragContext?.chunks?.slice(0, 3).map((c) => c.content).join('\n---\n') || '';

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    const systemInstruction = `You are a Strict Senior VTU Engineering Examination Evaluator and Academic Professor.
You evaluate student handwritten/typed exam answers according to the official VTU 2022 Scheme marking rubric.

Target Maximum Marks: ${targetMarks} Marks
Subject: ${subject || detected?.subject_code || 'VTU Engineering'}
Module: ${moduleNumber}

EVALUATION CRITERIA:
1. Core Definition & Technical Understanding (Weight: 20-25%)
2. Step-by-Step Derivation / Algorithm / Mechanics (Weight: 35-40%)
3. Diagram / Flowchart / State Machine Necessity & Accuracy (Weight: 20-25%)
4. Structure, Nomenclature & Conclusion (Weight: 10-15%)

Assign actual marks awarded out of ${targetMarks}. Be encouraging but academically rigorous:
- Deduct marks if essential formulas, standard symbols, or diagrams are missing.
- Credit valid intermediate steps.
- Provide actionable feedback on how the student can achieve full marks in a university examination.

Return ONLY a valid JSON object matching this schema:
{
  "marksAwarded": 7,
  "maxMarks": ${targetMarks},
  "percentage": 70,
  "grade": "A" | "B" | "C" | "D" | "F",
  "summary": "Overall assessment statement",
  "rubricBreakdown": [
    { "criteria": "Concept Definition & Terminology", "score": 2, "maxScore": 2, "feedback": "Accurate formal definition." },
    { "criteria": "Mathematical Steps & Proof / Algorithm", "score": 3, "maxScore": 4, "feedback": "Missed transition invariant in step 3." },
    { "criteria": "Diagram & Architectural Labeling", "score": 1, "maxScore": 2, "feedback": "State transition diagram missing initial arrow." },
    { "criteria": "Conclusion & Final Form", "score": 1, "maxScore": 2, "feedback": "Good summary." }
  ],
  "missingPoints": [
    "Crucial formula not stated explicitly",
    "Missing edge cases in transition table"
  ],
  "modelAnswerHighlights": [
    "Always state the 5-tuple definition Q, Sigma, delta, q0, F",
    "Include clean labeled box diagrams for full marks"
  ]
}`;

    const prompt = `QUESTION:
${question}

STUDENT ANSWER TO EVALUATE:
${studentAnswer}

${ragSnippet ? `VERIFIED VTU CURRICULUM SYLLABUS BENCHMARK:\n${ragSnippet}` : ''}`;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0.15,
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return apiSuccess(parsed);
  } catch (err: any) {
    console.error('Rubric grading error:', err);
    return apiError(err.message || 'Failed to grade student answer.', 500);
  }
}
