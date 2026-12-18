"use client";

import React, { useState } from "react";
import { AlertTriangle, BookOpen, Calendar, ClipboardList, MessageSquare, Upload } from "lucide-react";

interface FacultyDashboardProps {
  data: Record<string, unknown>;
  onRefresh: () => void;
}

export function FacultyDashboard({ data, onRefresh }: FacultyDashboardProps) {
  const mentees = (data.mentees ?? []) as Array<Record<string, unknown>>;
  const meetings = (data.meetings ?? []) as Array<Record<string, unknown>>;
  const actionPlans = (data.actionPlans ?? []) as Array<Record<string, unknown>>;
  const timetable = (data.timetable ?? []) as Array<Record<string, unknown>>;
  const courses = (data.courses ?? []) as Array<Record<string, unknown>>;
  const feedback = (data.feedback ?? []) as Array<Record<string, unknown>>;

  const [selectedStudent, setSelectedStudent] = useState(String(mentees[0]?.student_id ?? ""));
  const [meetingAgenda, setMeetingAgenda] = useState("");
  const [planTitle, setPlanTitle] = useState("");
  const [escalationReason, setEscalationReason] = useState("");
  const [materialForm, setMaterialForm] = useState({
    courseId: String(courses[0]?.id ?? "crs_cs302"),
    title: "",
    contentText: "",
  });
  const [toast, setToast] = useState<string | null>(null);

  const atRiskCount = mentees.filter((m) => Boolean(m.is_at_risk)).length;

  const postAction = async (payload: Record<string, unknown>, msg: string) => {
    const res = await fetch("/api/student/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setToast(msg);
      setTimeout(() => setToast(null), 3000);
      onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-20 right-6 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Assigned Mentees (Cap ≤ 20)</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{mentees.length} / 20</div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-sm">
          <div className="text-xs font-medium text-rose-700">At-Risk Mentee Alerts</div>
          <div className="mt-1 text-2xl font-bold text-rose-700">{atRiskCount}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Weekly Teaching Slots</div>
          <div className="mt-1 text-2xl font-bold text-indigo-600">{timetable.length}</div>
        </div>
      </div>

      {/* Assigned Mentees Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <AlertTriangle className="h-4 w-4 text-rose-600" /> Assigned Mentees & Early-Warning Risk Status
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2">Student</th>
                <th className="py-2">Group</th>
                <th className="py-2">Attendance</th>
                <th className="py-2">CGPA</th>
                <th className="py-2">Backlogs</th>
                <th className="py-2">Risk Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {mentees.map((m) => (
                <tr key={String(m.student_id)} className="hover:bg-slate-50">
                  <td className="py-2.5 font-semibold text-slate-900">{String(m.full_name)}</td>
                  <td className="py-2.5 text-slate-600">{String(m.group_name)}</td>
                  <td className="py-2.5">{String(m.attendance_pct)}%</td>
                  <td className="py-2.5">{String(m.cgpa)}</td>
                  <td className="py-2.5">{String(m.active_backlogs)}</td>
                  <td className="py-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        Boolean(m.is_at_risk) ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {String(m.risk_level ?? "LOW")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mentor Workflows: Meeting, Action Plan, Escalation */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <ClipboardList className="h-4 w-4 text-indigo-600" /> Mentor Meeting, Action Plan & HOD/Parent Escalation
          </h3>
          <div className="space-y-3 text-xs">
            <select
              value={selectedStudent}
              onChange={(e) => setSelectedStudent(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2"
            >
              {mentees.map((m) => (
                <option key={String(m.student_id)} value={String(m.student_id)}>
                  {String(m.full_name)} ({String(m.risk_level ?? "LOW")})
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <input
                placeholder="Log meeting agenda..."
                value={meetingAgenda}
                onChange={(e) => setMeetingAgenda(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
              <button
                onClick={() => {
                  void postAction({ action: "log_meeting", studentId: selectedStudent, agenda: meetingAgenda }, "Meeting logged!");
                  setMeetingAgenda("");
                }}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white"
              >
                Log Meeting
              </button>
            </div>

            <div className="flex gap-2">
              <input
                placeholder="Create action plan title..."
                value={planTitle}
                onChange={(e) => setPlanTitle(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
              <button
                onClick={() => {
                  void postAction({ action: "create_action_plan", studentId: selectedStudent, title: planTitle }, "Action plan assigned!");
                  setPlanTitle("");
                }}
                className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white"
              >
                Add Plan
              </button>
            </div>

            <div className="flex gap-2">
              <input
                placeholder="Escalate to HOD & Parent (reason)..."
                value={escalationReason}
                onChange={(e) => setEscalationReason(e.target.value)}
                className="flex-1 rounded-lg border border-rose-200 px-2.5 py-1.5"
              />
              <button
                onClick={() => {
                  void postAction({ action: "create_escalation", studentId: selectedStudent, reason: escalationReason, escalatedTo: "BOTH" }, "Escalated to HOD & Parent!");
                  setEscalationReason("");
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
              >
                Escalate
              </button>
            </div>

            <div className="pt-2 text-[11px] text-slate-500">
              Logged Meetings: {meetings.length} • Active Action Plans: {actionPlans.length}
            </div>
          </div>
        </div>

        {/* Upload Braille-Ready Study Material */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Upload className="h-4 w-4 text-indigo-600" /> Upload Course Material (Auto-Braille Ready)
          </h3>
          <div className="space-y-2.5 text-xs">
            <select
              value={materialForm.courseId}
              onChange={(e) => setMaterialForm({ ...materialForm, courseId: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            >
              {courses.map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  {String(c.subject_code)} — {String(c.subject_name)}
                </option>
              ))}
            </select>
            <input
              placeholder="Note / Lecture Title"
              value={materialForm.title}
              onChange={(e) => setMaterialForm({ ...materialForm, title: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            />
            <textarea
              rows={3}
              placeholder="Paste lecture notes (automatically converted to Braille Unicode for Udaan students)..."
              value={materialForm.contentText}
              onChange={(e) => setMaterialForm({ ...materialForm, contentText: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            />
            <button
              onClick={() => {
                void postAction({ action: "upload_material", ...materialForm }, "Material published & Braille-converted!");
                setMaterialForm({ ...materialForm, title: "", contentText: "" });
              }}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              Publish & Generate Braille
            </button>
          </div>
        </div>
      </div>

      {/* Timetable & Confidential Feedback */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Calendar className="h-4 w-4 text-indigo-600" /> My Teaching Schedule
          </h3>
          <div className="space-y-2">
            {timetable.map((t) => (
              <div key={String(t.id)} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
                <span>
                  <strong>{String(t.day_of_week)} Slot {String(t.slot_index)}</strong> • {String(t.subject_code)} ({String(t.group_name)})
                </span>
                <span className="rounded bg-white px-2 py-0.5 font-semibold text-indigo-700 border border-slate-200">Room {String(t.room_code)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <MessageSquare className="h-4 w-4 text-emerald-600" /> Confidential Student Feedback (Anonymized)
          </h3>
          <div className="space-y-2">
            {feedback.map((f) => (
              <div key={String(f.id)} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between font-bold text-slate-800">
                  <span>{String(f.subject_code)}</span>
                  <span className="text-amber-600">Rating: {String(f.rating)}/5</span>
                </div>
                <p className="mt-1 text-slate-600">{String(f.comment)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
