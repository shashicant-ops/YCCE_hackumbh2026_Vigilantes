"use client";

import React, { useState } from "react";
import { Activity, Briefcase, Calendar, CheckCircle2, ChevronDown, ChevronUp, Cpu, Download, RefreshCw, ShieldCheck, Upload, UserPlus, Users, Zap } from "lucide-react";

const SAMPLE_UNSEEN_COHORT = [
  { roll_no: "26CSE901", name: "Riya Deshmukh", department: "CSE", semester: 6, attendance: 61, cgpa: 5.8, internal_marks: 11, active_backlogs: 2, weak_subjects: ["CS302"], interests: ["AI/ML", "Cloud Computing"] },
  { roll_no: "26CSE902", name: "Aryan Kulkarni", department: "CSE", semester: 6, attendance: 91, cgpa: 8.9, internal_marks: 27, active_backlogs: 0, weak_subjects: ["CS303"], interests: ["Cybersecurity", "Distributed Systems"] },
  { roll_no: "26IT903", name: "Snehal Joshi", department: "IT", semester: 6, attendance: 64, cgpa: 6.1, internal_marks: 12, active_backlogs: 1, weak_subjects: ["IT301"], interests: ["Full-Stack", "DevOps"] },
  { roll_no: "26IT904", name: "Omkar Patil", department: "IT", semester: 6, attendance: 88, cgpa: 8.6, internal_marks: 25, active_backlogs: 0, weak_subjects: ["IT302"], interests: ["Computer Networks", "IoT"] },
  { roll_no: "26ECE905", name: "Tanvi Nair", department: "ECE", semester: 6, attendance: 59, cgpa: 5.5, internal_marks: 10, active_backlogs: 2, weak_subjects: ["EC301"], interests: ["VLSI", "Embedded Systems"] },
  { roll_no: "26CSE906", name: "Kunal Sharma", department: "CSE", semester: 6, attendance: 84, cgpa: 8.2, internal_marks: 24, active_backlogs: 0, weak_subjects: ["CS301"], interests: ["AI/ML", "Data Structures"] },
];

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
  const mentorLoads = (data.mentorLoads ?? []) as Array<Record<string, unknown>>;
  const allocationDetails = (data.allocationDetails ?? []) as Array<Record<string, unknown>>;

  const [engineOutput, setEngineOutput] = useState<string | null>(null);
  const [allocOpen, setAllocOpen] = useState(true);
  const [allocDeptFilter, setAllocDeptFilter] = useState("ALL");
  const [allocRiskOnly, setAllocRiskOnly] = useState(false);
  const [allocSearch, setAllocSearch] = useState("");
  const [reassignTargets, setReassignTargets] = useState<Record<string, string>>({});
  const [allocMsg, setAllocMsg] = useState<string | null>(null);
  const [cohortText, setCohortText] = useState("");
  const [cohortLoading, setCohortLoading] = useState(false);
  const [cohortBanner, setCohortBanner] = useState<{
    injectedCount: number;
    flaggedAtRiskCount: number;
    allocatedTotal: number;
    maxLoadViolations: number;
    verifierPassed: boolean;
    error?: string;
  } | null>(null);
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

  const hardCapViolations = mentorLoads.filter((m) => Number(m.active_mentees ?? 0) > 20).length;
  const avgMatchScore =
    allocationDetails.length > 0
      ? Math.round(
          (allocationDetails.reduce((acc, a) => acc + Number(a.match_score ?? 0), 0) / allocationDetails.length) * 10
        ) / 10
      : 0;
  const seniorPeerPairsCount = allocationDetails.filter((a) => Boolean(a.senior_buddy_name)).length;

  const filteredAllocations = allocationDetails.filter((a) => {
    if (allocDeptFilter !== "ALL" && String(a.dept_code) !== allocDeptFilter) return false;
    if (allocRiskOnly && !Boolean(a.is_at_risk)) return false;
    if (allocSearch.trim()) {
      const q = allocSearch.toLowerCase();
      const hay = `${String(a.student_name)} ${String(a.mentor_name)} ${String(a.weak_subject)} ${String(a.match_reason)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const exportAllocationCsv = () => {
    const header = ["Student ID", "Student Name", "Dept", "Risk", "Weak Subject", "Interests", "Faculty Mentor", "Senior Peer", "Match Score %", "Why Matched"];
    const rows = filteredAllocations.map((a) => [
      String(a.student_id),
      String(a.student_name),
      String(a.dept_code),
      Boolean(a.is_at_risk) ? String(a.risk_level) : "LOW",
      String(a.weak_subject ?? ""),
      String(a.interests_json ?? "[]"),
      String(a.mentor_name),
      String(a.senior_buddy_name ?? "None"),
      String(a.match_score ?? 0),
      String(a.match_reason ?? ""),
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ycce_mentor_allocations_explainability.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleReassign = async (studentId: string, currentMentorId: string) => {
    const targetMentorId = reassignTargets[studentId] || currentMentorId;
    if (targetMentorId === currentMentorId) {
      setAllocMsg("Select a different mentor in the dropdown to reassign.");
      return;
    }
    const res = await fetch("/api/engines", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reassign_mentor", studentId, newMentorId: targetMentorId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setAllocMsg(json.error || "Reassignment blocked");
      return;
    }
    setAllocMsg(`Reassigned ${studentId} (Score: ${json.result?.matchScore}%). Audit log recorded.`);
    onRefresh();
  };

  const injectCohort = async (mode: "sample" | "raw") => {
    setCohortLoading(true);
    setCohortBanner(null);
    try {
      const payload =
        mode === "sample"
          ? { action: "inject_cohort", students: SAMPLE_UNSEEN_COHORT }
          : { action: "inject_cohort", rawText: cohortText };
      const res = await fetch("/api/engines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setCohortBanner({
          injectedCount: 0,
          flaggedAtRiskCount: 0,
          allocatedTotal: 0,
          maxLoadViolations: 0,
          verifierPassed: false,
          error: json.error || "Cohort injection failed",
        });
        return;
      }
      setEngineOutput(JSON.stringify(json.result, null, 2));
      setCohortBanner({
        injectedCount: Number(json.result.injectedCount ?? 0),
        flaggedAtRiskCount: Number(json.result.flaggedAtRiskCount ?? 0),
        allocatedTotal: Number(json.result.allocatedTotal ?? 0),
        maxLoadViolations: Number(json.result.maxLoadViolations ?? 0),
        verifierPassed: Boolean(json.result.verifierPassed),
      });
      onRefresh();
    } finally {
      setCohortLoading(false);
    }
  };

  const handleCohortFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCohortText(text);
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

        {/* Side-by-Side: Live Disruption Simulator + Live Unseen Cohort Injector */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Live Disruption Injector */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-900">
              <Zap className="h-4 w-4 text-amber-600" /> Live Timetable Disruption Simulator &amp; Transactional Repair
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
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
                Inject &amp; Repair Live
              </button>
            </div>
          </div>

          {/* Live Unseen Student Cohort Injector */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                <UserPlus className="h-4 w-4 text-indigo-600" /> Live Unseen Cohort Injection &amp; Transactional Allocation
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setCohortText(JSON.stringify(SAMPLE_UNSEEN_COHORT, null, 2))}
                  className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Load Sample Template
                </button>
                <button
                  disabled={cohortLoading}
                  onClick={() => void injectCohort("sample")}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  One-Click Sample Unseen Cohort
                </button>
              </div>
            </div>

            <textarea
              rows={3}
              value={cohortText}
              onChange={(e) => setCohortText(e.target.value)}
              placeholder='Paste JSON array or CSV (roll_no,name,department,semester,attendance,cgpa,internal_marks,active_backlogs,weak_subjects,interests)...'
              className="w-full rounded-lg border border-indigo-200 bg-white p-2 font-mono text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5 text-indigo-600" />
                <span>Upload JSON / CSV</span>
                <input type="file" accept=".json,.csv,.txt" onChange={(e) => void handleCohortFile(e)} className="hidden" />
              </label>

              <button
                disabled={cohortLoading || !cohortText.trim()}
                onClick={() => void injectCohort("raw")}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {cohortLoading ? "Running Engines..." : "Inject & Run Engines"}
              </button>
            </div>

            {cohortBanner && (
              <div
                className={`mt-2.5 rounded-lg border px-3 py-2 text-[11px] font-bold ${
                  cohortBanner.error
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
                }`}
              >
                {cohortBanner.error
                  ? cohortBanner.error
                  : `Injected: ${cohortBanner.injectedCount} students | Flagged At-Risk: ${cohortBanner.flaggedAtRiskCount} | Allocated: ${cohortBanner.allocatedTotal} (${cohortBanner.maxLoadViolations} Hard-Cap Violations) | Verifier: ${cohortBanner.verifierPassed ? "PASS" : "FAIL"}`}
              </div>
            )}
          </div>
        </div>

        {engineOutput && (
          <pre className="mt-4 max-h-52 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-emerald-400">
            {engineOutput}
          </pre>
        )}
      </div>

      {/* Mentor-Mentee Allocation & Match Explainability */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setAllocOpen((o) => !o)}
            className="flex items-center gap-2 text-left text-base font-bold text-slate-900"
          >
            <Users className="h-5 w-5 text-indigo-600" />
            <span>Mentor-Mentee Allocation &amp; Match Explainability</span>
            {allocOpen ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              Total Matched: {allocationDetails.length}
            </span>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              Hard Cap Violations: {hardCapViolations}
            </span>
            <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
              Avg Match: {avgMatchScore}%
            </span>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
              Senior Peer Pairs: {seniorPeerPairsCount}
            </span>
            <button
              onClick={exportAllocationCsv}
              className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" /> Export Allocation CSV
            </button>
          </div>
        </div>

        {allocMsg && (
          <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-900">
            {allocMsg}
          </div>
        )}

        {allocOpen && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={allocDeptFilter}
                onChange={(e) => setAllocDeptFilter(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="ALL">All Departments</option>
                <option value="CSE">CSE</option>
                <option value="IT">IT</option>
                <option value="ECE">ECE</option>
              </select>
              <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={allocRiskOnly}
                  onChange={(e) => setAllocRiskOnly(e.target.checked)}
                />
                At-Risk Only
              </label>
              <input
                placeholder="Search student, mentor, weak subject, or reason..."
                value={allocSearch}
                onChange={(e) => setAllocSearch(e.target.value)}
                className="flex-1 min-w-[200px] rounded-lg border border-slate-200 px-3 py-1.5"
              />
            </div>

            <div className="max-h-80 overflow-auto rounded-xl border border-slate-100">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-2.5">Student &amp; Risk</th>
                    <th className="p-2.5">Weak Subject &amp; Interest</th>
                    <th className="p-2.5">Assigned Mentor (Load)</th>
                    <th className="p-2.5">Senior Peer</th>
                    <th className="p-2.5">Score</th>
                    <th className="p-2.5">Why Matched</th>
                    <th className="p-2.5">Reassign (≤20)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAllocations.map((a) => {
                    const sid = String(a.student_id);
                    const currentMentorId = String(a.mentor_id);
                    const mentorLoadObj = mentorLoads.find((m) => String(m.mentor_id) === currentMentorId);
                    const activeLoad = Number(mentorLoadObj?.active_mentees ?? 0);
                    const sameDeptMentors = mentorLoads.filter((m) => String(m.department_id) === String(a.department_id));
                    let interests: string[] = [];
                    try {
                      interests = JSON.parse(String(a.interests_json ?? "[]"));
                    } catch {
                      interests = [];
                    }

                    return (
                      <tr key={sid} className="hover:bg-slate-50/70">
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{String(a.student_name)}</div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500">{String(a.dept_code)}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                Boolean(a.is_at_risk) ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {Boolean(a.is_at_risk) ? String(a.risk_level) : "LOW"}
                            </span>
                          </div>
                        </td>
                        <td className="p-2.5">
                          <div className="font-medium text-slate-800">{String(a.weak_subject ?? "N/A")}</div>
                          <div className="text-[11px] text-slate-500">{interests.slice(0, 2).join(", ")}</div>
                        </td>
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-900">{String(a.mentor_name)}</div>
                          <div className="text-[11px] text-indigo-600">{activeLoad}/20 mentees</div>
                        </td>
                        <td className="p-2.5">
                          {a.senior_buddy_name ? (
                            <div>
                              <div className="font-medium text-slate-800">{String(a.senior_buddy_name)}</div>
                              <div className="text-[10px] text-slate-500">{String(a.senior_buddy_interest ?? "")}</div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-2.5 font-bold text-indigo-700">{String(a.match_score ?? 0)}%</td>
                        <td className="p-2.5 max-w-xs text-[11px] text-slate-600">{String(a.match_reason ?? "")}</td>
                        <td className="p-2.5">
                          <div className="flex items-center gap-1">
                            <select
                              value={reassignTargets[sid] ?? currentMentorId}
                              onChange={(e) => setReassignTargets((p) => ({ ...p, [sid]: e.target.value }))}
                              className="rounded border border-slate-200 px-1.5 py-1 text-[11px]"
                            >
                              {sameDeptMentors.map((m) => (
                                <option key={String(m.mentor_id)} value={String(m.mentor_id)}>
                                  {String(m.mentor_name)} ({String(m.active_mentees)}/20)
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={() => void handleReassign(sid, currentMentorId)}
                              className="rounded bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                            >
                              Reassign
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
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
