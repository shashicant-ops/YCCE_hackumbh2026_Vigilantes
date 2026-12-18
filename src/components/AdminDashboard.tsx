"use client";

import React, { useState } from "react";
import { Activity, Briefcase, Calendar, CheckCircle2, Cpu, RefreshCw, ShieldCheck, Zap } from "lucide-react";

interface AdminDashboardProps {
  data: Record<string, unknown>;
  onRefresh: () => void;
}

export function AdminDashboard({ data, onRefresh }: AdminDashboardProps) {
  const departments = (data.departments ?? []) as Array<Record<string, unknown>>;
  const timetableValidation = (data.timetableValidation ?? { valid: true, totalActiveSlots: 0, violations: [] }) as {
    valid: boolean;
    totalActiveSlots: number;
    violations: unknown[];
  };
  const rooms = (data.rooms ?? []) as Array<Record<string, unknown>>;
  const facultyList = (data.facultyList ?? []) as Array<Record<string, unknown>>;
  const placementReadiness = (data.placementReadiness ?? []) as Array<Record<string, unknown>>;
  const auditLogs = (data.auditLogs ?? []) as Array<Record<string, unknown>>;

  const [engineOutput, setEngineOutput] = useState<string | null>(null);
  const [outageForm, setOutageForm] = useState({
    outageType: "room" as "room" | "faculty",
    targetId: String(rooms[0]?.id ?? "rm_a101"),
    dayOfWeek: "MON",
    reason: "Emergency AV & Projector Maintenance",
  });
  const [calForm, setCalForm] = useState({ title: "", eventDate: "2027-01-12", description: "" });

  const runEngine = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/engines", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setEngineOutput(JSON.stringify(json.result ?? json, null, 2));
    onRefresh();
  };

  const addCalendarEvent = async () => {
    if (!calForm.title) return;
    await fetch("/api/student/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_calendar", ...calForm }),
    });
    setCalForm({ title: "", eventDate: "2027-01-12", description: "" });
    onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Institution-wide Department Overview */}
      <div className="grid gap-4 md:grid-cols-3">
        {departments.map((d) => (
          <div key={String(d.id)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-600">{String(d.code)}</span>
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                {String(d.at_risk_count ?? 0)} At-Risk
              </span>
            </div>
            <div className="mt-1 text-sm font-bold text-slate-900">{String(d.name)}</div>
            <div className="mt-2 flex justify-between text-xs text-slate-600">
              <span>Students: {String(d.student_count)}</span>
              <span>Avg Att: {String(d.avg_attendance)}%</span>
              <span>CGPA: {String(d.avg_cgpa)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Four Deterministic Engines Control Center */}
      <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Cpu className="h-5 w-5 text-indigo-600" /> Deterministic Engines & Live Disruption Repair
            </h3>
            <p className="text-xs text-slate-500">
              Timetable Status: {timetableValidation.totalActiveSlots} active slots •{" "}
              <strong className="text-emerald-700">{timetableValidation.violations.length} Hard Constraint Violations</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void runEngine({ action: "allocate_mentors" })}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Run Mentor Allocator (≤20)
            </button>
            <button
              onClick={() => void runEngine({ action: "evaluate_risk" })}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Activity className="h-3.5 w-3.5" /> Run Risk Engine (F1 Check)
            </button>
            <button
              onClick={() => void runEngine({ action: "verify_rbac" })}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Run RBAC Verifier
            </button>
          </div>
        </div>

        {/* Live Disruption Injector */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-900">
            <Zap className="h-4 w-4 text-amber-600" /> Live Timetable Disruption Simulator & Transactional Repair
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <select
              value={outageForm.outageType}
              onChange={(e) => {
                const t = e.target.value as "room" | "faculty";
                setOutageForm({
                  ...outageForm,
                  outageType: t,
                  targetId: t === "room" ? String(rooms[0]?.id ?? "rm_a101") : String(facultyList[0]?.faculty_id ?? "FAC_CSE_01"),
                });
              }}
              className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="room">Room Outage</option>
              <option value="faculty">Faculty Outage</option>
            </select>
            <select
              value={outageForm.targetId}
              onChange={(e) => setOutageForm({ ...outageForm, targetId: e.target.value })}
              className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
            >
              {outageForm.outageType === "room"
                ? rooms.map((r) => (
                    <option key={String(r.id)} value={String(r.id)}>
                      Room {String(r.code)} ({String(r.room_type)})
                    </option>
                  ))
                : facultyList.map((f) => (
                    <option key={String(f.faculty_id)} value={String(f.faculty_id)}>
                      {String(f.full_name)}
                    </option>
                  ))}
            </select>
            <select
              value={outageForm.dayOfWeek}
              onChange={(e) => setOutageForm({ ...outageForm, dayOfWeek: e.target.value })}
              className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
            >
              {["MON", "TUE", "WED", "THU", "FRI"].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              onClick={() => void runEngine({ action: "repair_disruption", ...outageForm })}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
            >
              Inject & Repair Live
            </button>
          </div>
        </div>

        {engineOutput && (
          <pre className="mt-4 max-h-52 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-emerald-400">
            {engineOutput}
          </pre>
        )}
      </div>

      {/* Placement Readiness & Calendar */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Briefcase className="h-4 w-4 text-indigo-600" /> Training & Placement Readiness Leaderboard
          </h3>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {placementReadiness.map((p) => (
              <div key={String(p.id)} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{String(p.full_name)} ({String(p.dept_code)})</div>
                  <div className="text-slate-500">CGPA: {String(p.cgpa)} • Mock: {String(p.mock_interview_score)}%</div>
                </div>
                <span className="flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 font-bold text-indigo-700">
                  <CheckCircle2 className="h-3 w-3" /> {String(p.readiness_score)}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Calendar className="h-4 w-4 text-indigo-600" /> Academic Calendar Publisher (Instant Student Alert)
          </h3>
          <div className="space-y-2 text-xs">
            <input
              placeholder="Event / Exam Title"
              value={calForm.title}
              onChange={(e) => setCalForm({ ...calForm, title: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            />
            <input
              type="date"
              value={calForm.eventDate}
              onChange={(e) => setCalForm({ ...calForm, eventDate: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            />
            <input
              placeholder="Details..."
              value={calForm.description}
              onChange={(e) => setCalForm({ ...calForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            />
            <button
              onClick={() => void addCalendarEvent()}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              Publish & Notify All Students
            </button>
          </div>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Immutable RBAC & Engine Audit Trail</h3>
        <div className="max-h-56 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-1.5">Actor Role</th>
                <th className="py-1.5">Action</th>
                <th className="py-1.5">Resource</th>
                <th className="py-1.5">Status</th>
                <th className="py-1.5">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={String(log.id)}>
                  <td className="py-1.5 font-semibold uppercase text-slate-700">{String(log.actor_role)}</td>
                  <td className="py-1.5 font-mono text-[11px]">{String(log.action)}</td>
                  <td className="py-1.5 text-slate-500">{String(log.resource_type)}</td>
                  <td className="py-1.5">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        log.status === "SUCCESS" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {String(log.status)}
                    </span>
                  </td>
                  <td className="py-1.5 text-slate-400">{String(log.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
