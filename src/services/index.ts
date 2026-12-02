import { http } from "./http";
import { db, MockPost, MockProject, MockTopic, MockCurriculumUpdate } from "./mockData";

let seq = 100;
const nid = (prefix: string) => `${prefix}${++seq}`;
const now = () => new Date().toISOString();
const hottest = <T extends { heat: number }>(list: T[]) =>
  [...list].sort((a, b) => b.heat - a.heat);

export const auth = {
  // POST /auth/login   body: { email, password, portalRole }
  login: (body: { email: string; password: string; portalRole?: "student" | "faculty" }) =>
    http("/auth/login", {
      method: "POST",
      body,
    }),
  // POST /auth/signup  body: { name, email, password, role, college, branch?, semester?, usn? }
  signup: (body: any) =>
    http("/auth/signup", {
      method: "POST",
      body,
    }),
  // GET /auth/me
  me: () =>
    http<{ authenticated: boolean; user: any | null }>("/auth/me"),
  // POST /auth/logout
  logout: () =>
    http<{ authenticated: boolean }>("/auth/logout", {
      method: "POST",
    }),
};

export const courses = {
  // GET /courses
  list: () => http("/courses", { mock: () => db.courses }),
};

export const dashboard = {
  // GET /dashboard/student
  student: () =>
    http("/dashboard/student", {
      mock: () => ({
        user: db.users.student,
        openDoubts: db.doubts.slice(0, 3),
        suggestedLesson: db.lessons.find((l) => !l.completed) || db.lessons[0],
        topFlagged: hottest(db.topics.cs201)[0],
        points: db.points,
        streak: db.streak,
        latestPost: db.posts[0],
      }),
    }),
  // GET /dashboard/faculty
  faculty: () =>
    http("/dashboard/faculty", {
      mock: () => ({
        sections: db.sections,
        flagged: hottest(Object.values(db.topics).flat()).slice(0, 5),
        recentQuestions: db.doubts.map((d) => d.question),
      }),
    }),
};

export const tutor = {
  // POST /tutor/ask  body: { question, mode?, marks?, subject_code?, branch?, semester?, conversationId?, history? }
  ask: (body: {
    question: string;
    mode?: "vtu" | "general";
    marks?: any;
    subject_code?: string;
    branch?: string;
    semester?: number;
    conversationId?: string | null;
    history?: any[];
  }) =>
    http<any>("/tutor/ask", {
      method: "POST",
      body,
    }),
  // POST /tutor/clarify  body: { stepTitle, stepBody?, question?, attempt? }  returns { text }
  clarify: (body: { answerId?: string; stepIndex?: number; stepTitle: string; stepBody?: string; question?: string; attempt?: number }) =>
    http<{ text: string }>("/tutor/clarify", {
      method: "POST",
      body,
    }),
  // POST /tutor/chat
  chat: (body: any) =>
    http<any>("/tutor/chat", {
      method: "POST",
      body,
    }),
  // GET /tutor/conversations
  conversations: () => http<any[]>("/tutor/conversations"),
  // GET /tutor/conversations/:id
  conversation: (id: string) => http<any>(`/tutor/conversations/${id}`),
  // GET /tutor/history
  history: () => http<any[]>("/tutor/history"),
};

export const notebook = {
  list: (params?: { q?: string; mode?: string; subject?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.mode) qs.set("mode", params.mode);
    if (params?.subject) qs.set("subject", params.subject);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return http<any[]>(`/notebook${suffix}`);
  },
  save: (body: {
    question: string;
    answer_text: string;
    steps?: any[];
    mode?: "vtu" | "general";
    subject_code?: string | null;
    topic?: string | null;
    citations?: any[];
    tags?: string[];
  }) =>
    http<any>("/notebook", {
      method: "POST",
      body,
    }),
  remove: (id: string) =>
    http<{ deleted: boolean; id: string }>(`/notebook/${id}`, {
      method: "DELETE",
    }),
};

export const community = {
  list: () => http<any[]>("/community/posts"),
  create: (body: { body: string; tag: string; title?: string; subject_code?: string; is_announcement?: boolean }) =>
    http<any>("/community/posts", {
      method: "POST",
      body,
    }),
  upvote: (id: string) =>
    http<{ id: string; upvotes: number; upvoted: boolean }>(`/community/posts/${id}/upvote`, {
      method: "POST",
    }),
  reply: (id: string, text: string) =>
    http<any>(`/community/posts/${id}/replies`, {
      method: "POST",
      body: { body: text },
    }),
  report: (target_type: "post" | "reply", target_id: string, reason?: string) =>
    http<{ reported: boolean; hidden: boolean }>("/community/report", {
      method: "POST",
      body: { target_type, target_id, reason },
    }),
  remove: (id: string) =>
    http<{ removed: boolean; id: string }>(`/community/posts/${id}`, {
      method: "DELETE",
    }),
};

export const projects = {
  // GET /projects
  list: () => http<MockProject[]>("/projects", { mock: () => db.projects }),
  // POST /projects  body: { title, summary, skills, teamSize }
  create: (body: { title: string; summary: string; skills: string[]; teamSize: number }) =>
    http<MockProject>("/projects", {
      method: "POST",
      body,
      mock: (b: any) => {
        const project: MockProject = {
          id: nid("pr"),
          ...b,
          members: 1,
          interested: false,
        };
        db.projects.unshift(project);
        return project;
      },
    }),
  // POST /projects/:id/interest
  interest: (id: string) =>
    http<{ id: string; interested: boolean }>(`/projects/${id}/interest`, {
      method: "POST",
      mock: () => {
        const p = db.projects.find((x) => x.id === id);
        if (p) p.interested = true;
        return { id, interested: true };
      },
    }),
};

export const confusion = {
  // GET /confusion/:courseId
  map: (courseId: string) =>
    http<MockTopic[]>(`/confusion/${courseId}`, { mock: () => db.topics[courseId] || [] }),
  // POST /confusion/:courseId/mark  body: { topicId }
  mark: (courseId: string, topicId: string) =>
    http<MockTopic>(`/confusion/${courseId}/mark`, {
      method: "POST",
      body: { topicId },
      mock: () => {
        const list = db.topics[courseId] || [];
        const t = list.find((x) => x.id === topicId);
        if (t) {
          t.heat = Math.min(100, t.heat + 8);
          return t;
        }
        return { id: topicId, name: topicId, heat: 50 };
      },
    }),
  // POST /confusion/:courseId/pulse
  pulse: (courseId: string) =>
    http<{ ok: boolean; sentAt: string }>(`/confusion/${courseId}/pulse`, {
      method: "POST",
      mock: () => {
        const b = db.badges.find((x) => x.id === "b6");
        if (b) b.earned = true;
        return { ok: true, sentAt: now() };
      },
    }),
};

export const concepts = {
  // GET /concepts/graph
  graph: () => http<typeof db.concepts>("/concepts/graph", { mock: () => db.concepts }),
};

export const lessons = {
  // GET /lessons
  list: () => http<typeof db.lessons>("/lessons", { mock: () => db.lessons }),
  // POST /lessons/:id/complete  returns { pointsAwarded, points }
  complete: (id: string) =>
    http<{ id: string; pointsAwarded: number; points: number }>(`/lessons/${id}/complete`, {
      method: "POST",
      mock: () => {
        const l = db.lessons.find((x) => x.id === id);
        if (!l) return { id, pointsAwarded: 0, points: db.points };
        const first = !l.completed;
        l.completed = true;
        if (first) {
          db.points += 10;
          const b = db.badges.find((x) => x.id === "b3");
          if (b) b.earned = true;
        }
        return { id, pointsAwarded: first ? 10 : 0, points: db.points };
      },
    }),
};

export const rewards = {
  // GET /rewards/summary
  summary: () =>
    http<{
      points: number;
      streak: number;
      badges: typeof db.badges;
      transactions?: Array<{ id: string; action: string; points: number; created_at: string }>;
      rank?: number;
    }>("/rewards/summary"),
  // GET /rewards/leaderboard?scope=class|college&range=week|all
  leaderboard: (scope: "class" | "college", range: "week" | "all") =>
    http<Array<{ name: string; points: number; you: boolean; rank: number }>>(
      `/rewards/leaderboard?scope=${scope}&range=${range}`,
      {
        mock: () => {
          const list = db.leaderboard[scope][range] || [];
          const rows = list.map(([name, points]) => ({
            name,
            points,
            you: false,
          }));
          rows.push({
            name: "You",
            points: range === "week" ? Math.min(db.points, 130) : db.points,
            you: true,
          });
          return rows
            .sort((a, b) => b.points - a.points)
            .map((r, i) => ({ ...r, rank: i + 1 }));
        },
      }
    ),
};

export const notifications = {
  // GET /notifications
  list: (_role?: "student" | "faculty") => http<any[]>("/notifications"),
};

export const profile = {
  // GET /profile
  get: (role: "student" | "faculty") =>
    http<typeof db.users.student>("/profile", { mock: () => db.users[role] }),
  // PUT /profile  body: { name, college, department, year, bio, anonymousByDefault, notifyEmail, notifyPulse }
  update: (role: "student" | "faculty", body: any) =>
    http<typeof db.users.student>("/profile", {
      method: "PUT",
      body,
      mock: (b: any) => {
        if (!b.name || !b.name.trim()) throw new Error("Name is required.");
        db.users[role] = { ...db.users[role], ...b };
        return db.users[role];
      },
    }),
  // POST /profile/deletion-request
  requestDeletion: () =>
    http<{ ok: boolean }>("/profile/deletion-request", {
      method: "POST",
      mock: () => ({ ok: true }),
    }),
};

export const outcomes = {
  // GET /outcomes/:courseId
  get: (courseId: string) =>
    http<typeof db.outcomes.cs201>(`/outcomes/${courseId}`, {
      mock: () => db.outcomes[courseId] || [],
    }),
};

export const curriculum = {
  // GET /curriculum/updates
  list: () =>
    http<MockCurriculumUpdate[]>("/curriculum/updates", {
      mock: () => db.updates,
    }),
  // POST /curriculum/updates  body: { title, course, section, effective, body }
  publish: (body: any) =>
    http<MockCurriculumUpdate>("/curriculum/updates", {
      method: "POST",
      body,
      mock: (b: any) => {
        const update: MockCurriculumUpdate = {
          id: nid("u"),
          ...b,
          publishedAt: now(),
        };
        db.updates.unshift(update);
        return update;
      },
    }),
};
