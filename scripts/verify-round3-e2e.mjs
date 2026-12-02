/**
 * Live End-to-End Integration Verification for Round 3 TUTO Ecosystem.
 * Tests real Supabase DB + Supabase Auth SSR cookies + Role Guards + Dual-Mode AI + Community Anonymity + Confusion Map + Outcomes.
 * Automatically cleans up ALL temporary users and test rows in a `finally` block.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

// Load .env.local
const envRaw = fs.readFileSync('.env.local', 'utf8');
for (const line of envRaw.split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const PORT = 3199;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

class CookieClient {
  constructor() {
    this.cookies = new Map();
  }
  updateCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of setCookies) {
      const pair = c.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (!v || v === '""' || c.toLowerCase().includes('max-age=0')) {
          this.cookies.delete(k);
        } else {
          this.cookies.set(k, v);
        }
      }
    }
  }
  async req(path, opts = {}) {
    const headers = new Headers(opts.headers || {});
    if (this.cookies.size > 0) {
      headers.set(
        'cookie',
        Array.from(this.cookies.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ')
      );
    }
    if (opts.json !== undefined && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    const res = await fetch(`${BASE_URL}${path}`, {
      method: opts.method || 'GET',
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
    });
    this.updateCookies(res);
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  }
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/courses`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Next.js production server did not become ready in time.');
}

async function main() {
  const runId = Date.now();
  const studentEmail = `e2e_student_${runId}@student.test.local`;
  const facultyEmail = `e2e_faculty_${runId}@vtu.ac.in`; // Matches FACULTY_EMAIL_DOMAINS=@vtu.ac.in
  const badFacultyEmail = `unauthorized_${runId}@gmail.com`;
  const password = `TutoTest!${runId}`;

  const createdUserIds = [];
  const createdIds = {
    tasks: [],
    reminders: [],
    conversations: [],
    notebook: [],
    impQuestions: [],
    posts: [],
    topics: [],
    lessons: [],
  };

  // Clean up any leftover e2e_ test users from prior interrupted runs
  try {
    const { data: listed } = await admin.auth.admin.listUsers({ perPage: 200 });
    for (const u of listed?.users || []) {
      if (u.email?.startsWith('e2e_student_') || u.email?.startsWith('e2e_faculty_')) {
        await admin.from('users').delete().eq('id', u.id);
        await admin.auth.admin.deleteUser(u.id);
      }
    }
  } catch {}

  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    env: process.env,
  });

  let exitCode = 0;
  try {
    await waitForServer();
    console.log(`[E2E] Server ready at ${BASE_URL}`);

    const anon = new CookieClient();
    const student = new CookieClient();
    const faculty = new CookieClient();

    // 1. Auth & RBAC verification
    const unauthDash = await anon.req('/api/dashboard/student');
    assert.equal(unauthDash.status, 401, 'Unauthenticated dashboard access must return 401');

    const badFacSignup = await anon.req('/api/auth/signup', {
      method: 'POST',
      json: {
        name: 'Fake Faculty',
        email: badFacultyEmail,
        password,
        college: 'VTU Test',
        role: 'faculty',
      },
    });
    assert.equal(badFacSignup.status, 403, 'Non-institutional faculty signup must be rejected with 403');
    console.log('[PASS] 1. Auth rejects unauthenticated (401) & unauthorized faculty email (403)');

    // 2. Real Student & Faculty Signups
    const stuSignup = await student.req('/api/auth/signup', {
      method: 'POST',
      json: {
        name: 'E2E Test Student',
        username: `stu_${runId}`,
        usn: `1VT22CS999`,
        email: studentEmail,
        password,
        college: 'VTU Engineering',
        branch: 'CSE',
        semester: 5,
        role: 'student',
      },
    });
    assert.equal(stuSignup.status, 201, `Student signup failed: ${JSON.stringify(stuSignup.data)}`);
    const studentId = stuSignup.data.user.id;
    createdUserIds.push(studentId);

    // Portal mismatch login check
    const mismatchLogin = await anon.req('/api/auth/login', {
      method: 'POST',
      json: { email: studentEmail, password, portalRole: 'faculty' },
    });
    assert.equal(mismatchLogin.status, 403, 'Student logging into faculty portal must return 403');

    const facSignup = await faculty.req('/api/auth/signup', {
      method: 'POST',
      json: {
        name: 'Dr. E2E Faculty',
        username: `fac_${runId}`,
        email: facultyEmail,
        password,
        college: 'VTU Engineering',
        branch: 'CSE',
        role: 'faculty',
      },
    });
    assert.equal(facSignup.status, 201, `Faculty signup failed: ${JSON.stringify(facSignup.data)}`);
    const facultyId = facSignup.data.user.id;
    createdUserIds.push(facultyId);
    console.log('[PASS] 2. Student & Faculty SSR cookie auth + portal role enforcement verified');

    // 3. Tasks, Past Reminder -> Auto Notification, & Personalized Dashboard
    const tCreate = await student.req('/api/tasks', {
      method: 'POST',
      json: { title: 'Revise DFA Minimization', subject_code: 'BCS503' },
    });
    assert.equal(tCreate.status, 201, `Task create failed (${tCreate.status}): ${JSON.stringify(tCreate.data)}`);
    const taskId = tCreate.data.id;
    createdIds.tasks.push(taskId);

    const tPatch = await student.req(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      json: { completed: true },
    });
    assert.equal(tPatch.status, 200);
    assert.equal(tPatch.data.completed, true);

    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const rCreate = await student.req('/api/reminders', {
      method: 'POST',
      json: { title: 'Solve M1 PYQs', subject_code: 'BCS503', remind_at: pastIso },
    });
    assert.equal(rCreate.status, 201);
    createdIds.reminders.push(rCreate.data.id);

    const stuDash = await student.req('/api/dashboard/student');
    assert.equal(stuDash.status, 200);
    assert.equal(stuDash.data.user.display_name, 'E2E Test Student');
    assert.ok(stuDash.data.unreadCount >= 1, 'Triggered reminder should create notification');
    console.log('[PASS] 3. Tasks CRUD + Reminder->Notification trigger + Student Dashboard verified');

    // 4. Dual-Mode AI Tutor + Clarify + Private My Notebook Isolation
    const vtuAsk = await student.req('/api/tutor/ask', {
      method: 'POST',
      json: {
        question: 'Define Deterministic Finite Automata with 5 tuple',
        mode: 'vtu',
        subject_code: 'BCS503',
        marks: 8,
      },
    });
    assert.equal(vtuAsk.status, 200, `VTU ask failed: ${JSON.stringify(vtuAsk.data)}`);
    assert.equal(vtuAsk.data.mode, 'vtu');
    assert.ok((vtuAsk.data.steps || []).length >= 2, 'VTU ask must return step-by-step response');
    if (vtuAsk.data.conversationId) createdIds.conversations.push(vtuAsk.data.conversationId);

    const genAsk = await student.req('/api/tutor/ask', {
      method: 'POST',
      json: { question: 'Explain Binary Search with a tiny array example', mode: 'general' },
    });
    assert.equal(genAsk.status, 200, `General ask failed: ${JSON.stringify(genAsk.data)}`);
    assert.equal(genAsk.data.mode, 'general');
    if (genAsk.data.conversationId) createdIds.conversations.push(genAsk.data.conversationId);

    const clarify = await student.req('/api/tutor/clarify', {
      method: 'POST',
      json: {
        question: 'Explain Binary Search',
        stepTitle: 'Middle Element Check',
        stepBody: 'Compare target with mid index element.',
        attempt: 1,
      },
    });
    assert.equal(clarify.status, 200);
    assert.ok((clarify.data.text || '').length > 15);

    const nbCreate = await student.req('/api/notebook', {
      method: 'POST',
      json: {
        question: 'DFA 5-Tuple Private Note',
        answer_text: 'M = (Q, Sigma, delta, q0, F)',
        subject_code: 'BCS503',
        mode: 'vtu',
      },
    });
    assert.equal(nbCreate.status, 201, `Notebook create failed (${nbCreate.status}): ${JSON.stringify(nbCreate.data)}`);
    const nbId = nbCreate.data.id;
    createdIds.notebook.push(nbId);

    const facNbAttempt = await faculty.req('/api/notebook');
    assert.equal(facNbAttempt.status, 200);
    assert.ok(
      !(facNbAttempt.data || []).some((n) => n.id === nbId),
      'Private notebook entry must NEVER be visible to another user'
    );
    console.log('[PASS] 4. Dual-mode AI Tutor (VTU RAG + Groq General) + Clarify + Private Notebook isolation verified');

    // 5. 3-Layer RUSH HOURS + Mock Test Scoring + Leaderboard
    const impCreate = await faculty.req('/api/rush-hours', {
      method: 'POST',
      json: {
        subject_code: 'BCS503',
        semester: 5,
        module_number: 1,
        question_text: 'E2E Important Question: Convert NFA to DFA.',
        explanation: 'Use subset construction.',
      },
    });
    assert.equal(impCreate.status, 201);
    createdIds.impQuestions.push(impCreate.data.id);

    const rushGet = await student.req('/api/rush-hours?subject=BCS503');
    assert.equal(rushGet.status, 200);
    assert.ok((rushGet.data.facultyImportantQuestions || []).some((q) => q.id === impCreate.data.id));
    assert.ok((rushGet.data.pyqs || []).length > 0, 'Seeded PYQs should be present');

    const mcqGet = await student.req('/api/mock-tests?subject=BCS503');
    assert.equal(mcqGet.status, 200);
    const mcqs = mcqGet.data.questions || [];
    assert.ok(mcqs.length > 0, 'Seeded MCQs should be present');
    assert.equal(mcqs[0].correct_index, undefined, 'MCQ GET must NOT leak correct_index');

    const submitTest = await student.req('/api/mock-tests/submit', {
      method: 'POST',
      json: {
        subject_code: 'BCS503',
        module_number: 1,
        mode: 'practice',
        answers: mcqs.slice(0, 2).map((q) => ({ questionId: q.id, selectedIndex: 0 })),
      },
    });
    assert.equal(submitTest.status, 200);
    assert.equal(submitTest.data.totalQuestions, 2);

    const lb = await student.req('/api/rewards/leaderboard?scope=college&range=all');
    assert.equal(lb.status, 200);
    assert.ok(Array.isArray(lb.data));
    console.log('[PASS] 5. 3-Layer Rush Hours + Non-leaking Mock Tests + Scoring & Leaderboard verified');

    // 6. Community Anonymity Engine (Zero PII leakage) + Profanity Rejection
    const profPost = await student.req('/api/community/posts', {
      method: 'POST',
      json: { body: 'This bullshit exam question makes no sense' },
    });
    assert.equal(profPost.status, 400, 'Profanity filter must block abusive content');

    const postCreate = await student.req('/api/community/posts', {
      method: 'POST',
      json: {
        tag: 'Question',
        subject_code: 'BCS503',
        title: 'Anonymous DFA Doubt',
        body: 'Why must delta be total in a DFA?',
      },
    });
    assert.equal(postCreate.status, 201);
    const postId = postCreate.data.id;
    createdIds.posts.push(postId);

    const facReply = await faculty.req(`/api/community/posts/${postId}/replies`, {
      method: 'POST',
      json: { body: 'Every state requires one defined transition per input symbol.' },
    });
    assert.equal(facReply.status, 201);

    const feedRes = await anon.req('/api/community/posts');
    assert.equal(feedRes.status, 200);
    const serializedFeed = JSON.stringify(feedRes.data);
    assert.ok(!serializedFeed.includes(studentEmail), 'Community feed leaked student email!');
    assert.ok(!serializedFeed.includes('1VT22CS999'), 'Community feed leaked student USN!');
    assert.ok(!serializedFeed.includes('E2E Test Student'), 'Community feed leaked student name!');
    assert.ok(!serializedFeed.includes('Dr. E2E Faculty'), 'Community feed leaked faculty name!');
    console.log('[PASS] 6. Community anonymity (zero PII leak) + Faculty reply + profanity block verified');

    // 7. Confusion Map + Student Voting + Live Faculty Outcomes + Courses
    const topicRes = await faculty.req('/api/confusion', {
      method: 'POST',
      json: {
        subject_code: 'BMATS401',
        semester: 4,
        module_number: 1,
        topic_name: `E2E Numerical Solution ${runId}`,
        is_completed: true,
      },
    });
    assert.equal(topicRes.status, 201);
    const topicId = topicRes.data.id;
    createdIds.topics.push(topicId);

    const vote1 = await student.req('/api/confusion/vote', {
      method: 'POST',
      json: { topic_id: topicId, vote: 'need_explanation' },
    });
    assert.equal(vote1.status, 200);
    assert.equal(vote1.data.needExplanationCount, 1);

    const vote2 = await student.req('/api/confusion/vote', {
      method: 'POST',
      json: { topic_id: topicId, vote: 'understood' },
    });
    assert.equal(vote2.status, 200);
    assert.equal(vote2.data.understoodCount, 1);
    assert.equal(vote2.data.needExplanationCount, 0);

    const coursesRes = await faculty.req('/api/courses');
    assert.equal(coursesRes.status, 200);
    assert.ok((coursesRes.data || []).some((c) => c.code === 'BMATS401'));

    const outcomesRes = await faculty.req('/api/outcomes/BMATS401');
    assert.equal(outcomesRes.status, 200);
    assert.equal(outcomesRes.data[0].attainment, 100);
    console.log('[PASS] 7. Realtime Confusion Map voting + Faculty Courses & Live Outcomes verified');

    // 8. Visual Micro Lessons (/api/concepts-lessons)
    const lessonRes = await student.req('/api/concepts-lessons', {
      method: 'POST',
      json: {
        topic: 'Stack Operations',
        subject_code: 'BCS304',
        mode: 'vtu',
      },
    });
    assert.ok([200, 201].includes(lessonRes.status), `Concept lesson failed (${lessonRes.status}): ${JSON.stringify(lessonRes.data)}`);
    assert.ok((lessonRes.data.illustrations || []).length === 4, 'Lesson must generate 4 stage cards');
    if (lessonRes.data.id) createdIds.lessons.push(lessonRes.data.id);
    const aiImages = (lessonRes.data.illustrations || []).filter((i) => i.isAiImage).length;
    console.log(`[PASS] 8. Unified Concept Cluster + 4-Stage Visual Micro Lesson verified (AI images: ${aiImages}/4)`);

    console.log('\n✅ ALL ROUND 3 LIVE INTEGRATION CHECKS PASSED CLEANLY!');
  } catch (err) {
    exitCode = 1;
    console.error('❌ E2E Verification Failed:', err);
  } finally {
    // Cleanup ALL temp database records & test auth users
    console.log('[E2E] Cleaning up temporary test records...');
    try {
      if (createdIds.tasks.length) await admin.from('tasks').delete().in('id', createdIds.tasks);
      if (createdIds.reminders.length) await admin.from('reminders').delete().in('id', createdIds.reminders);
      if (createdIds.conversations.length) await admin.from('ai_conversations').delete().in('id', createdIds.conversations);
      if (createdIds.notebook.length) await admin.from('notebook_entries').delete().in('id', createdIds.notebook);
      if (createdIds.impQuestions.length) {
        for (const iq of createdIds.impQuestions) {
          await admin.from('notifications').delete().eq('source_key', `IMPQ:${iq}`);
        }
        await admin.from('faculty_important_questions').delete().in('id', createdIds.impQuestions);
      }
      if (createdIds.posts.length) await admin.from('community_posts').delete().in('id', createdIds.posts);
      if (createdIds.topics.length) {
        for (const tid of createdIds.topics) {
          await admin.from('notifications').delete().eq('source_key', `TOPIC_DONE:${tid}`);
        }
        await admin.from('confusion_topics').delete().in('id', createdIds.topics);
      }
      if (createdIds.lessons.length) await admin.from('concept_lessons').delete().in('id', createdIds.lessons);
      for (const uid of createdUserIds) {
        await admin.from('notifications').delete().eq('user_id', uid);
        await admin.from('points_log').delete().eq('user_id', uid);
        await admin.from('test_attempts').delete().eq('user_id', uid);
        await admin.from('users').delete().eq('id', uid);
        await admin.auth.admin.deleteUser(uid);
      }
    } catch (cleanErr) {
      console.error('[E2E Cleanup Warning]', cleanErr);
    }
    try {
      server.kill('SIGKILL');
    } catch {}
    process.exit(exitCode);
  }
}

main();
