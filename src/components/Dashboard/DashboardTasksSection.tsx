"use client";

import React, { useState } from "react";
import { Check } from "@/components/Icons";

export default function DashboardTasksSection({
  tasks,
  reminders,
  onAddTask,
  onToggleTask,
  onSaveEditTask,
  onDeleteTask,
  onAddReminder,
  onDeleteReminder,
}: {
  tasks: any[];
  reminders: any[];
  onAddTask: (title: string, subject: string) => Promise<void>;
  onToggleTask: (task: any) => Promise<void>;
  onSaveEditTask: (id: string, title: string) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onAddReminder: (title: string, remindAt: string) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
}) {
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskSubject, setNewTaskSubject] = useState("");
  const [taskBusy, setTaskBusy] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState("");
  const [remTitle, setRemTitle] = useState("");
  const [remAt, setRemAt] = useState("");
  const [remBusy, setRemBusy] = useState(false);

  const pendingTasks = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.filter((t) => t.completed);

  return (
    <div className="split-main" style={{ marginTop: 8 }}>
      {/* Study To-Do List */}
      <section className="card" aria-labelledby="todo-heading" style={{ borderRadius: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
          <h2 id="todo-heading" className="card__title" style={{ margin: 0, fontSize: 18 }}>
            Study To-Do List
          </h2>
          <span className="meta">
            {pendingTasks.length} pending · {completedTasks.length} completed
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (newTaskTitle.trim().length < 2) return;
            setTaskBusy(true);
            try {
              await onAddTask(newTaskTitle.trim(), newTaskSubject);
              setNewTaskTitle("");
              setNewTaskSubject("");
            } finally {
              setTaskBusy(false);
            }
          }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}
        >
          <input
            type="text"
            aria-label="New study task"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Add study task (e.g. Revise DFA Minimization)"
            style={{
              flex: "1 1 200px",
              padding: "8px 12px",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: 6,
            }}
          />
          <select
            aria-label="Task subject"
            value={newTaskSubject}
            onChange={(e) => setNewTaskSubject(e.target.value)}
            style={{
              padding: "8px 10px",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: 6,
            }}
          >
            <option value="">General</option>
            <option value="BMATS101">M1</option>
            <option value="BMATS201">M2</option>
            <option value="BCS301">M3</option>
            <option value="BMATS401">M4</option>
            <option value="BCS304">DSA</option>
            <option value="BCS405A">DMS</option>
            <option value="BCS502">CN</option>
            <option value="BCS503">TOC</option>
          </select>
          <button type="submit" className="btn btn--primary btn--sm" disabled={taskBusy}>
            Add
          </button>
        </form>

        {tasks.length === 0 ? (
          <p className="meta">No tasks yet. Add your first study goal above.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule, #cfccc7)" }}>
            {tasks.map((t) => (
              <li
                key={t.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "10px 4px",
                  borderBottom: "1px solid var(--rule, #cfccc7)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                  <button
                    type="button"
                    aria-label={t.completed ? "Mark incomplete" : "Mark complete"}
                    onClick={() => onToggleTask(t)}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      border: "1.5px solid var(--ink, #14100f)",
                      background: t.completed ? "var(--ink, #14100f)" : "transparent",
                      color: "#fff",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {t.completed && <Check size={12} />}
                  </button>

                  {editingTaskId === t.id ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (editingTaskTitle.trim().length < 2) return;
                        await onSaveEditTask(t.id, editingTaskTitle.trim());
                        setEditingTaskId(null);
                      }}
                      style={{ display: "flex", gap: 6, flex: 1 }}
                    >
                      <input
                        type="text"
                        value={editingTaskTitle}
                        onChange={(e) => setEditingTaskTitle(e.target.value)}
                        style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--rule)" }}
                      />
                      <button type="submit" className="btn btn--sm">Save</button>
                    </form>
                  ) : (
                    <span
                      style={{
                        textDecoration: t.completed ? "line-through" : "none",
                        opacity: t.completed ? 0.55 : 1,
                        fontSize: 14,
                      }}
                    >
                      {t.subject_code && (
                        <span className="tag" style={{ marginRight: 6 }}>{t.subject_code}</span>
                      )}
                      {t.title}
                    </span>
                  )}
                </div>

                <div style={{ display: "flex", gap: 6 }}>
                  {editingTaskId !== t.id && (
                    <button
                      type="button"
                      className="btn-text"
                      style={{ fontSize: 12, padding: "2px 6px" }}
                      onClick={() => {
                        setEditingTaskId(t.id);
                        setEditingTaskTitle(t.title);
                      }}
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-text"
                    style={{ fontSize: 12, padding: "2px 6px", color: "var(--red-deep, #8f0b22)" }}
                    onClick={() => onDeleteTask(t.id)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Study Reminders */}
      <section className="card" aria-labelledby="rem-heading" style={{ borderRadius: 12 }}>
        <h2 id="rem-heading" className="card__title" style={{ fontSize: 18, margin: "0 0 12px 0" }}>
          Study Reminders
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (remTitle.trim().length < 2 || !remAt) return;
            setRemBusy(true);
            try {
              await onAddReminder(remTitle.trim(), remAt);
              setRemTitle("");
              setRemAt("");
            } finally {
              setRemBusy(false);
            }
          }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}
        >
          <input
            type="text"
            aria-label="Reminder title"
            value={remTitle}
            onChange={(e) => setRemTitle(e.target.value)}
            placeholder="Reminder (e.g. Solve CN M4 PYQs)"
            style={{
              flex: "1 1 180px",
              padding: "8px 10px",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: 6,
            }}
          />
          <input
            type="datetime-local"
            aria-label="Reminder date and time"
            value={remAt}
            onChange={(e) => setRemAt(e.target.value)}
            style={{
              padding: "8px 10px",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: 6,
            }}
          />
          <button type="submit" className="btn btn--sm" disabled={remBusy}>
            Set Reminder
          </button>
        </form>

        {reminders.length === 0 ? (
          <p className="meta">No reminders scheduled.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule, #cfccc7)" }}>
            {reminders.map((r) => (
              <li
                key={r.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 4px",
                  borderBottom: "1px solid var(--rule, #cfccc7)",
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>{r.title}</strong>
                  <span className="meta" style={{ marginLeft: 8 }}>
                    {new Date(r.remind_at).toLocaleString()} {r.is_triggered ? "· Notified" : ""}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-text"
                  style={{ fontSize: 12, padding: "2px 6px" }}
                  onClick={() => onDeleteReminder(r.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
