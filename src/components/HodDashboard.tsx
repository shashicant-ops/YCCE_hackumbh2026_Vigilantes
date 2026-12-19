"use client";

import React, { useState } from "react";
import { AlertOctagon, BarChart3, CheckCircle, ShieldAlert, Users, Wrench } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

interface HodDashboardProps {
  data: Record<string, unknown>;
  onRefresh: () => void;
}

export function HodDashboard({ data, onRefresh }: HodDashboardProps) {
  const dept = (data.department ?? {}) as Record<string, unknown>;
  const stats = (data.deptStats ?? {}) as Record<string, unknown>;
  const mentorLoads = (data.mentorLoads ?? []) as Array<Record<string, unknown>>;
  const deptAllocations = (data.deptAllocations ?? []) as Array<Record<string, unknown>>;
  const riskStudents = (data.riskStudents ?? []) as Array<Record<string, unknown>>;
  const escalations = (data.escalations ?? []) as Array<Record<string, unknown>>;
  const grievances = (data.grievances ?? []) as Array<Record<string, unknown>>;
  const leaveRequests = (data.leaveRequests ?? []) as Array<Record<string, unknown>>;
  const feedbackSummaries = (data.feedbackSummaries ?? []) as Array<Record<string, unknown>>;
  const [selectedMentorId, setSelectedMentorId] = useState<string | null>(
    mentorLoads[0]?.mentor_id ? String(mentorLoads[0].mentor_id) : null
  );
  const [toast, setToast] = useState<string | null>(null);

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

      {/* Dept KPIs */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Department</div>
          <div className="mt-1 text-lg font-bold text-slate-900">{String(dept.code ?? "CSE")}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total Students</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{String(stats.total_students ?? 0)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Avg Attendance / CGPA</div>
          <div className="mt-1 text-xl font-bold text-indigo-600">
            {String(stats.avg_attendance ?? 0)}% • {String(stats.avg_cgpa ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-sm">
          <div className="text-xs text-rose-700">At-Risk Students</div>
          <div className="mt-1 text-2xl font-bold text-rose-700">{riskStudents.length}</div>
        </div>
      </div>

      {/* Mentor Load Distribution & Teaching Feedback */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-indigo-600" /> Mentor Load Distribution (Hard Cap ≤ 20)
          </h3>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mentorLoads}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="mentor_name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 22]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="active_mentees" name="Assigned Mentees" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {mentorLoads.map((m) => {
              const mid = String(m.mentor_id);
              const active = selectedMentorId === mid;
              return (
                <button
                  key={mid}
                  onClick={() => setSelectedMentorId(active ? null : mid)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    active ? "bg-indigo-600 text-white" : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
                  }`}
                >
                  {String(m.mentor_name)} ({String(m.active_mentees)}/20)
                </button>
              );
            })}
          </div>
          {selectedMentorId && (
            <div className="mt-3 max-h-52 space-y-2 overflow-y-auto rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
              <div className="text-xs font-bold text-indigo-950">
                Assigned Mentees ({deptAllocations.filter((a) => String(a.mentor_id) === selectedMentorId).length})
              </div>
              {deptAllocations
                .filter((a) => String(a.mentor_id) === selectedMentorId)
                .map((a) => (
                  <div key={String(a.student_id)} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        {String(a.student_name)} ({String(a.student_id)})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-indigo-700">{String(a.match_score ?? 0)}% Match</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            Boolean(a.is_at_risk) ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {Boolean(a.is_at_risk) ? String(a.risk_level) : "LOW"}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600">{String(a.match_reason ?? "")}</div>
                    {Boolean(a.senior_buddy_name) && (
                      <div className="mt-1 text-[11px] font-medium text-amber-800">
                        Senior Peer Buddy: {String(a.senior_buddy_name)} ({String(a.senior_buddy_interest ?? "")})
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <BarChart3 className="h-4 w-4 text-emerald-600" /> Confidential Teaching Feedback Summaries
          </h3>
          <div className="space-y-2.5">
            {feedbackSummaries.map((f, i) => (
              <div key={i} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{String(f.subject_code)} — {String(f.faculty_name)}</div>
                  <div className="text-slate-500">{String(f.response_count)} anonymous responses</div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-indigo-600">{String(f.avg_rating)} / 5.0</div>
                  <div className="text-[11px] text-slate-500">Clarity: {String(f.avg_clarity)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Risk Reports & Escalations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldAlert className="h-4 w-4 text-rose-600" /> Department At-Risk Student Reports
          </h3>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {riskStudents.map((s) => (
              <div key={String(s.student_id)} className="flex items-center justify-between rounded-xl border border-rose-100 bg-rose-50/50 p-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{String(s.full_name)} ({String(s.student_id)})</div>
                  <div className="text-slate-600">Att: {String(s.attendance_pct)}% • CGPA: {String(s.cgpa)} • Backlogs: {String(s.active_backlogs)}</div>
                </div>
                <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                  {String(s.risk_level)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertOctagon className="h-4 w-4 text-amber-600" /> Escalations & Approvals
          </h3>
          <div className="space-y-2.5 max-h-60 overflow-y-auto">
            {escalations.map((e) => (
              <div key={String(e.id)} className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                <div className="font-bold text-slate-900">{String(e.student_name)} (by {String(e.mentor_name)})</div>
                <div className="text-slate-600">{String(e.reason)}</div>
              </div>
            ))}
            {leaveRequests.map((lr) => (
              <div key={String(lr.id)} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{String(lr.student_name)} — {String(lr.request_type).toUpperCase()}</div>
                  <div className="text-slate-500">{String(lr.reason)}</div>
                </div>
                {lr.status === "pending" ? (
                  <button
                    onClick={() => void postAction({ action: "review_leave_request", requestId: lr.id, status: "approved" }, "Request approved!")}
                    className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                  >
                    <CheckCircle className="h-3.5 w-3.5" /> Approve
                  </button>
                ) : (
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold uppercase text-slate-700">{String(lr.status)}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Grievances */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <Wrench className="h-4 w-4 text-indigo-600" /> CampusCare Grievance SLA Management
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          {grievances.map((g) => (
            <div key={String(g.id)} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <div className="font-bold text-slate-900">{String(g.title)}</div>
                <div className="text-slate-500">{String(g.location)} • SLA: {String(g.sla_hours)}h • Status: {String(g.status)}</div>
              </div>
              {g.status !== "resolved" && (
                <button
                  onClick={() => void postAction({ action: "update_grievance", grievanceId: g.id, status: "resolved", note: "Resolved by HOD" }, "Grievance resolved!")}
                  className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white"
                >
                  Resolve
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
