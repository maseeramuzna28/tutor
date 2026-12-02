// POST /api/tutor/clarify — Real AI "Simplify More" endpoint for individual steps
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';

export async function POST(req: NextRequest) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return apiError('Invalid JSON request body.', 400);
    }

    const stepTitle = typeof body?.stepTitle === 'string' ? body.stepTitle.trim() : '';
    const stepBody = typeof body?.stepBody === 'string' ? body.stepBody.trim() : '';
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    const attempt = Number(body?.attempt) || 1;

    if (!stepTitle) {
      return apiError('stepTitle is required.', 400);
    }

    const prompt = `A college student is confused by this teaching step and clicked "Simplify More" (attempt #${attempt}).

Original Question: ${question || 'Concept explanation'}
Step Title: ${stepTitle}
Previous Step Explanation: ${stepBody || 'Not provided'}

TASK:
1. Rewrite ONLY this step in super simple, everyday English as if explaining to a beginner.
2. Give ONE short, concrete, relatable example (with tiny numbers or real-world comparison).
3. Do NOT repeat the exact wording of the previous explanation.
4. Keep it concise (3-5 short sentences max) and easy to read.`;

    // Prefer Groq for ultra-fast step simplification, fallback to Gemini
    const groqKey = process.env.GROQ_API_KEY;
    if (groqKey && !groqKey.includes('your-')) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
            messages: [
              { role: 'system', content: 'You are a patient personal teacher who simplifies difficult concepts clearly.' },
              { role: 'user', content: prompt },
            ],
            temperature: 0.45,
            max_tokens: 400,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          const text = json?.choices?.[0]?.message?.content?.trim();
          if (text) return apiSuccess({ text });
        }
      } catch {
        // Fallback to Gemini
      }
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return apiError('AI service key is not configured on the server.', 500);
    }

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      contents: prompt,
      config: { temperature: 0.45, maxOutputTokens: 450 },
    });

    const text = response.text?.trim() || 'Think of this step like breaking a big puzzle into one tiny piece first before solving the rest.';
    return apiSuccess({ text });
  } catch (err: any) {
    console.error('API /api/tutor/clarify error:', err);
    return apiError(err?.message || 'Failed to simplify step.', 500);
  }
}
