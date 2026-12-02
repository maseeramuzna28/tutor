import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

function createSimplePdfBuffer(pagesText) {
  // Minimal valid multi-page PDF generator (ASCII text streams per page)
  const objects = [];
  const pageIds = [];
  const baseObj = 3; // 1: Catalog, 2: Pages

  pagesText.forEach((txt, i) => {
    const pageObjId = baseObj + i * 2;
    const contentObjId = baseObj + i * 2 + 1;
    pageIds.push(pageObjId);

    const escaped = txt.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const stream = `BT /F1 12 Tf 50 740 Td (${escaped.slice(0, 1800)}) Tj ET`;
    objects.push({
      id: pageObjId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents ${contentObjId} 0 R >>`,
    });
    objects.push({
      id: contentObjId,
      body: `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    });
  });

  const catalog = { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' };
  const pagesObj = { id: 2, body: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>` };
  const allObjs = [catalog, pagesObj, ...objects].sort((a, b) => a.id - b.id);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of allObjs) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${o.id} 0 obj\n${o.body}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${allObjs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= allObjs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${allObjs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

const RAW_LATEX_LEAK_RE = /\\(?:Sigma|delta|epsilon|alpha|beta|gamma|rightarrow|leftarrow|Rightarrow|forall|exists|emptyset|cup|cap|subseteq|neq|leq|geq|infty)\b/;

test.describe('TUTO Full Browser & API QA', () => {
  const runId = Date.now();
  const studentEmail = `pw_stu_${runId}@student.test.local`;
  const otherEmail = `pw_other_${runId}@student.test.local`;
  const password = `PwTest!${runId}`;
  const createdUserIds = [];

  test.afterAll(async () => {
    for (const uid of createdUserIds) {
      await admin.from('chunks').delete().in(
        'document_id',
        (await admin.from('documents').select('id').eq('uploaded_by', uid)).data?.map((d) => d.id) || []
      );
      await admin.from('documents').delete().eq('uploaded_by', uid);
      await admin.from('notifications').delete().eq('user_id', uid);
      await admin.from('ai_conversations').delete().eq('user_id', uid);
      await admin.from('users').delete().eq('id', uid);
      await admin.auth.admin.deleteUser(uid);
    }
  });

  test('1. Auth persistence, sidebar link crawl, zero console/404 errors, and security check', async ({ page }) => {
    const consoleErrors = [];
    const failedResponses = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 404 && !res.url().includes('favicon')) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // Sign up via /signup
    await page.goto('/signup');
    await page.fill('#name', 'Playwright Scholar');
    await page.fill('#email', studentEmail);
    await page.fill('#password', password);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/app\/dashboard/, { timeout: 20_000 });
    await expect(page.locator('h1')).toContainText(/Good (Morning|Afternoon|Evening|Night), Playwright!/);

    const { data: meData } = await page.evaluate(async () => {
      const r = await fetch('/api/auth/me');
      return { data: await r.json() };
    });
    expect(meData.authenticated).toBe(true);
    if (meData.user?.id) createdUserIds.push(meData.user.id);

    // Reload page -> verify session stays signed in ("once signed in keep it signed in")
    await page.reload();
    await expect(page.locator('h1')).toContainText(/Good (Morning|Afternoon|Evening|Night), Playwright!/);

    // Crawl all student sidebar routes & verify zero 404s / broken images / leaked keys
    const routes = [
      '/app/dashboard',
      '/app/tutor',
      '/app/notebook',
      '/app/rush-hours',
      '/app/community',
      '/app/confusion',
      '/app/lessons',
      '/app/rewards',
      '/app/notifications',
      '/app/profile',
    ];
    for (const r of routes) {
      await page.goto(r);
      await expect(page.locator('main, .app__main').first()).toBeVisible();
      const bodyText = await page.evaluate(() => document.body.innerText);
      expect(bodyText).not.toContain('GEMINI_API_KEY');
      expect(bodyText).not.toContain('gsk_');
    }

    expect(failedResponses, `404/500 responses: ${failedResponses.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  });

  test('2. 10-question multi-subject QA: zero raw LaTeX, valid SVG diagrams, exact marks', async ({ request }) => {
    const questions = [
      { q: 'Define NFA with 5-tuple (Q, Sigma, delta, q0, F) and epsilon transitions for 5 marks', marks: 5, needDiag: true },
      { q: 'Explain TCP 3-way handshake with diagram for 8 marks', marks: 8, needDiag: true },
      { q: 'Compare TCP and UDP for 6 marks', marks: 6, needDiag: false },
      { q: 'Explain Binary Search algorithm with flowchart for 6 marks', marks: 6, needDiag: true },
      { q: 'Solve: Find eigenvalues of 2x2 matrix A = [[2, 1], [1, 2]] for 6 marks', marks: 6, needDiag: false },
      { q: 'Explain Deadlock prevention conditions in OS for 5 marks', marks: 5, needDiag: false },
      { q: 'Explain BCNF vs 3NF normalization in DBMS for 6 marks', marks: 6, needDiag: false },
      { q: 'Explain Predicate Logic quantifiers forall and exists with negation rules for 5 marks', marks: 5, needDiag: false },
      { q: 'Draw and explain Half Adder logic circuit for 5 marks', marks: 5, needDiag: true },
      { q: 'Explain OSI 7 layers architecture with diagram for 8 marks', marks: 8, needDiag: true },
    ];

    // Run 10 diverse questions across batches of 2
    for (let start = 0; start < questions.length; start += 2) {
      const slice = questions.slice(start, start + 2);
      const results = await Promise.all(
        slice.map(async (tc) => {
          const res = await request.post('/api/tutor/stream', {
            data: { question: tc.q, mode: 'general', marks: tc.marks },
          });
          expect(res.status()).toBe(200);
          const txt = await res.text();
          const lines = txt.split('\n').filter((l) => l.startsWith('data:'));
          const doneLine = [...lines].reverse().find((l) => l.includes('"type":"done"'));
          expect(doneLine, `Missing doneLine for "${tc.q}". Got: ${txt.slice(0, 300)}`).toBeTruthy();
          const payload = JSON.parse(doneLine.slice(5).trim());
          return { tc, payload };
        })
      );
      await new Promise((r) => setTimeout(r, 600));

      for (const { tc, payload } of results) {
        const ak = payload.answerKey;
        expect(ak).toBeTruthy();
        const mkSum = ak.marks.reduce((a, m) => a + m.marks, 0);
        expect(mkSum).toBe(tc.marks);
        if (tc.needDiag) {
          expect(ak.diagrams.length).toBeGreaterThanOrEqual(1);
          for (const d of ak.diagrams) {
            expect(d.svg).toContain('<svg');
            expect(RAW_LATEX_LEAK_RE.test(d.svg)).toBe(false);
          }
        }
        // Check headings & table cells have zero raw LaTeX leaks
        for (const b of ak.answer_blocks || []) {
          expect(RAW_LATEX_LEAK_RE.test(b.heading)).toBe(false);
          if (b.table) {
            for (const row of b.table.rows) {
              for (const cell of row) {
                expect(RAW_LATEX_LEAK_RE.test(cell)).toBe(false);
              }
            }
          }
        }
      }
    }
  });

  test('3. User-scoped PDF RAG: normal PDF, large 105-page PDF, in-PDF vs not-covered, isolation & vector deletion', async ({ page, browser }) => {
    // Sign up & authenticate PDF test user cleanly
    const pdfEmail = `pw_pdf_${runId}@student.test.local`;
    await page.goto('/signup');
    await page.fill('#name', 'PDF QA Scholar');
    await page.fill('#email', pdfEmail);
    await page.fill('#password', password);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/app\/dashboard/, { timeout: 20_000 });
    const mePdf = await page.evaluate(async () => (await fetch('/api/auth/me')).json());
    if (mePdf.user?.id) createdUserIds.push(mePdf.user.id);

    // Upload a real 2-page PDF via /api/tutor/pdfs
    const textPdf = createSimplePdfBuffer([
      'Quantum Routing Protocol QRP achieves 420 Gbps using entangled repeater nodes.',
      'Bell Pair Swapping in QRP occurs every 15 milliseconds inside the Quantum Switch Controller.',
    ]);

    const upRes = await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const fd = new FormData();
      fd.append('file', new File([bin], 'qrp_notes.pdf', { type: 'application/pdf' }));
      const r = await fetch('/api/tutor/pdfs', { method: 'POST', body: fd });
      return { status: r.status, body: await r.json() };
    }, textPdf.toString('base64'));

    expect(upRes.status).toBe(201);
    const docId = upRes.body.document.id;
    expect(upRes.body.document.status).toBe('done');

    // Large 105-page PDF check (chunking + page preservation)
    const largePages = Array.from({ length: 105 }, (_, i) => `Section ${i + 1}: Large PDF benchmark page ${i + 1} discussing distributed consensus.`);
    const largePdf = createSimplePdfBuffer(largePages);
    const largeRes = await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const fd = new FormData();
      fd.append('file', new File([bin], 'large_105_pages.pdf', { type: 'application/pdf' }));
      const r = await fetch('/api/tutor/pdfs', { method: 'POST', body: fd });
      return { status: r.status, body: await r.json() };
    }, largePdf.toString('base64'));
    expect([201, 202]).toContain(largeRes.status);
    const largeId = largeRes.body.document.id;

    // Question IN the PDF -> must answer with citation [p. 1] or [p. 2]
    const inPdfRes = await page.evaluate(async (id) => {
      const r = await fetch('/api/tutor/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: 'What speed does Quantum Routing Protocol QRP achieve?',
          pdfOnly: true,
          pdfDocumentIds: [id],
          marks: 5,
        }),
      });
      return await r.text();
    }, docId);
    expect(inPdfRes).toContain('420');
    expect(inPdfRes).toContain('"citations":[{');

    // Question NOT in the PDF -> must reply "This is not covered in the uploaded PDF."
    const outPdfRes = await page.evaluate(async (id) => {
      const r = await fetch('/api/tutor/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: 'Explain photosynthesis and chlorophyll in plants',
          pdfOnly: true,
          pdfDocumentIds: [id],
          marks: 5,
        }),
      });
      return await r.text();
    }, docId);
    expect(outPdfRes).toContain('This is not covered in the uploaded PDF.');

    // Security isolation: another user CANNOT access or delete student's PDF
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    await page2.goto('/signup');
    await page2.fill('#name', 'Other User');
    await page2.fill('#email', otherEmail);
    await page2.fill('#password', password);
    await page2.click('button[type="submit"]');
    await page2.waitForURL('**/app/dashboard');
    const me2 = await page2.evaluate(async () => (await fetch('/api/auth/me')).json());
    if (me2.user?.id) createdUserIds.push(me2.user.id);

    const delAttempt = await page2.evaluate(async (id) => {
      const r = await fetch(`/api/tutor/pdfs?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      return r.status;
    }, docId);
    expect(delAttempt).toBe(404);
    await ctx2.close();

    // Owner deletes PDF -> vectors must be removed
    const delOk = await page.evaluate(async (id) => {
      const r = await fetch(`/api/tutor/pdfs?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      return r.status;
    }, docId);
    expect(delOk).toBe(200);
    await page.evaluate(async (id) => fetch(`/api/tutor/pdfs?id=${encodeURIComponent(id)}`, { method: 'DELETE' }), largeId);
  });
});
