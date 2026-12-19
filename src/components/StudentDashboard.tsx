"use client";

import React, { useEffect, useState } from "react";
import type { UdaanDirective } from "@/lib/udaanActionExecutor";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wrench,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CampusMap } from "./CampusMap";

interface StudentDashboardProps {
  data: Record<string, unknown>;
  activeTab: string;
  onRefresh: () => void;
  udaanDirective?: UdaanDirective | null;
}

export function StudentDashboard({ data, activeTab, onRefresh, udaanDirective }: StudentDashboardProps) {
  const student = data.student as Record<string, unknown>;
  const attendance = (data.attendance ?? []) as Array<Record<string, unknown>>;
  const marks = (data.marks ?? []) as Array<Record<string, unknown>>;
  const timetable = (data.timetable ?? []) as Array<Record<string, unknown>>;
  const mentor = data.mentor as Record<string, unknown> | null;
  const riskFlag = data.riskFlag as Record<string, unknown> | null;
  const actionPlans = (data.actionPlans ?? []) as Array<Record<string, unknown>>;
  const growthPlan = data.growthPlan as Record<string, unknown> | null;
  const skills = (data.skills ?? []) as Array<Record<string, unknown>>;
  const certifications = (data.certifications ?? []) as Array<Record<string, unknown>>;
  const projects = (data.projects ?? []) as Array<Record<string, unknown>>;
  const clubCredits = (data.clubCredits ?? []) as Array<Record<string, unknown>>;
  const studyMaterials = (data.studyMaterials ?? []) as Array<Record<string, unknown>>;
  const assignments = (data.assignments ?? []) as Array<Record<string, unknown>>;
  const libraryBooks = (data.libraryBooks ?? []) as Array<Record<string, unknown>>;
  const borrowings = (data.borrowings ?? []) as Array<Record<string, unknown>>;
  const documents = (data.documents ?? []) as Array<Record<string, unknown>>;
  const grievances = (data.grievances ?? []) as Array<Record<string, unknown>>;
  const leaveRequests = (data.leaveRequests ?? []) as Array<Record<string, unknown>>;
  const peerMatches = (data.peerMatches ?? []) as Array<Record<string, unknown>>;
  const competitions = (data.competitions ?? []) as Array<Record<string, unknown>>;
  const internships = (data.internships ?? []) as Array<Record<string, unknown>>;
  const suggestions = (data.suggestions ?? []) as Array<Record<string, unknown>>;
  const announcements = (data.announcements ?? []) as Array<Record<string, unknown>>;
  const calendar = (data.calendar ?? []) as Array<Record<string, unknown>>;
  const equipment = (data.equipment ?? []) as Array<Record<string, unknown>>;
  const subjects = (data.subjects ?? []) as Array<Record<string, unknown>>;
  const placement = data.placement as Record<string, unknown> | null;

  const [toast, setToast] = useState<string | null>(null);
  const [braillePreview, setBraillePreview] = useState<{ title: string; braille: string } | null>(null);
  const [vaultToken, setVaultToken] = useState<{ title: string; token: string } | null>(null);
  const [subText, setSubText] = useState<Record<string, string>>({});
  const [grvForm, setGrvForm] = useState({ category: "wifi", title: "", location: "", description: "" });
  const [leaveForm, setLeaveForm] = useState({ requestType: "bonafide", reason: "" });
  const [fbForm, setFbForm] = useState({ subjectId: String(subjects[0]?.id ?? "sub_cs302"), rating: 5, clarityScore: 5, comment: "" });
  const [bugForm, setBugForm] = useState({ category: "bug_bounty", title: "", description: "" });

  useEffect(() => {
    if (!udaanDirective) return;
    if (udaanDirective.type === "PREFILL_BONAFIDE") {
      setLeaveForm({
        requestType: String(udaanDirective.data.requestType || "bonafide"),
        reason: String(udaanDirective.data.reason || ""),
      });
      showToast("Udaan opened Bonafide / Leave form with your profile!");
    } else if (udaanDirective.type === "PREFILL_GRIEVANCE") {
      setGrvForm({
        category: String(udaanDirective.data.category || "wifi"),
        location: String(udaanDirective.data.location || ""),
        title: String(udaanDirective.data.title || ""),
        description: String(udaanDirective.data.description || ""),
      });
      showToast("Udaan opened CampusCare complaint form!");
    } else if (udaanDirective.type === "FILL_FORM_FIELD") {
      const formType = String(udaanDirective.data.formType || "");
      const key = String(udaanDirective.data.key || "");
      const val = String(udaanDirective.data.value || "");
      if (formType === "bonafide" && key === "reason") {
        setLeaveForm((prev) => ({ ...prev, reason: val }));
        showToast("Udaan filled Purpose / Reason!");
      } else if (formType === "grievance") {
        if (key === "location") setGrvForm((prev) => ({ ...prev, location: val }));
        if (key === "title") setGrvForm((prev) => ({ ...prev, title: val }));
        showToast(`Udaan filled ${key}!`);
      }
    } else if (udaanDirective.type === "SHOW_BRAILLE") {
      setBraillePreview({
        title: String(udaanDirective.data.title || "Accessible Study Notes"),
        braille: String(udaanDirective.data.braille || ""),
      });
    } else if (udaanDirective.type === "HIGHLIGHT_LIBRARY" && udaanDirective.data.renewed) {
      showToast(`Udaan renewed "${String(udaanDirective.data.bookTitle || "your book")}" for +7 days!`);
    }
  }, [udaanDirective]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const postAction = async (payload: Record<string, unknown>, successMsg: string) => {
    const res = await fetch("/api/student/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Action failed");
      return null;
    }
    showToast(successMsg);
    onRefresh();
    return json;
  };

  const convertToBraille = async (title: string, content: string) => {
    const res = await fetch("/api/udaan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ textToConvert: content }),
    });
    const json = await res.json();
    setBraillePreview({ title, braille: json.command?.braille ?? "" });
  };

  const downloadBraille = (title: string, braille: string) => {
    const blob = new Blob([braille], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/\s+/g, "_").toLowerCase()}.brf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const triggeredSignals = riskFlag?.triggering_signals_json
    ? (JSON.parse(String(riskFlag.triggering_signals_json)) as Array<{ signal: string; observed: number; threshold: number }>)
    : [];

  const growthGoals = growthPlan?.goals_json
    ? (JSON.parse(String(growthPlan.goals_json)) as Array<{ goal: string; progress: number }>)
    : [];

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-20 right-6 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Risk Alarm Banner if at risk */}
          {Boolean(riskFlag?.is_at_risk) && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 text-rose-600" />
                  <div>
                    <h3 className="text-sm font-bold text-rose-900">
                      Early-Warning Academic Risk Alert ({String(riskFlag?.risk_level)})
                    </h3>
                    <p className="mt-0.5 text-xs text-rose-700">
                      Risk Score: {(Number(riskFlag?.risk_score ?? 0) * 100).toFixed(0)}% • Triggered Signals:
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {triggeredSignals.map((s, i) => (
                        <span key={i} className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 border border-rose-200">
                          {s.signal}: {s.observed} (Threshold {s.threshold})
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* KPI Cards */}
          <div id="student-academics-overview" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Overall Attendance</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-slate-900">{String(student.attendance_pct)}%</span>
                <span className={`text-xs font-semibold ${Number(student.attendance_pct) >= 75 ? "text-emerald-600" : "text-rose-600"}`}>
                  {Number(student.attendance_pct) >= 75 ? "On Track" : "Below 75%"}
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Current CGPA</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-slate-900">{String(student.cgpa)}</span>
                <span className="text-xs font-medium text-slate-500">Prev: {String(student.previous_cgpa)}</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Credits & Backlogs</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-slate-900">
                  {String(student.credits_earned)}/{String(student.credits_required)}
                </span>
                <span className={`text-xs font-semibold ${Number(student.active_backlogs) === 0 ? "text-emerald-600" : "text-rose-600"}`}>
                  {String(student.active_backlogs)} Backlogs
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Placement Readiness</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-indigo-600">{String(placement?.readiness_score ?? 82)}%</span>
                <span className="text-xs font-medium text-slate-500">{String(student.group_name)}</span>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Subject Marks & Attendance Chart */}
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-4 text-sm font-bold text-slate-900">Subject-wise Attendance & Internal Marks (%)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={attendance.map((a) => {
                      const m = marks.find((mk) => mk.subject_code === a.subject_code);
                      return {
                        subject: a.subject_code,
                        attendance: a.percentage,
                        marks: m ? m.total_pct : 0,
                      };
                    })}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="subject" tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="attendance" name="Attendance %" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="marks" name="Score %" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Assigned Mentor Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Assigned Faculty Mentor</h3>
              {mentor ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-indigo-50/70 p-3">
                    <div className="text-sm font-bold text-indigo-950">{String(mentor.mentor_name)}</div>
                    <div className="text-xs text-indigo-700">{String(mentor.designation)}</div>
                    <div className="mt-1 text-xs text-slate-600">{String(mentor.mentor_email)}</div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-xs font-semibold text-slate-700">Active Action Plans</div>
                    {actionPlans.length === 0 ? (
                      <p className="text-xs text-slate-500">No pending recovery action plans.</p>
                    ) : (
                      actionPlans.map((ap) => (
                        <div key={String(ap.id)} className="mb-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                          <div className="font-semibold text-slate-800">{String(ap.title)}</div>
                          <div className="text-slate-500">Target: {String(ap.target_metric)} • Due {String(ap.due_date)}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Mentor allocation pending.</p>
              )}
            </div>
          </div>

          {/* Academic Calendar & Announcements */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Calendar className="h-4 w-4 text-indigo-600" /> Academic Calendar (Live Synced)
              </h3>
              <div className="space-y-2.5">
                {calendar.map((c) => (
                  <div key={String(c.id)} className="flex items-start justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        {String(c.title)}
                        {Boolean(c.is_modified) && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">UPDATED</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">{String(c.description)}</p>
                    </div>
                    <span className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-indigo-600 border border-slate-200">
                      {String(c.event_date)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Unified Campus Announcements</h3>
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {announcements.map((a) => (
                  <div key={String(a.id)} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{String(a.title)}</span>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-700">
                        {String(a.category)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{String(a.body)}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TIMETABLE TAB */}
      {activeTab === "timetable" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Conflict-Free Weekly Timetable ({String(student.group_name)})</h3>
              <p className="text-xs text-slate-500">Auto-repaired slots are highlighted and pushed via instant notifications</p>
            </div>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              0 Hard Constraint Violations
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-5">
            {["MON", "TUE", "WED", "THU", "FRI"].map((day) => {
              const daySlots = timetable.filter((t) => t.day_of_week === day);
              return (
                <div key={day} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <div className="mb-2 text-xs font-bold text-indigo-700">{day}</div>
                  <div className="space-y-2">
                    {daySlots.length === 0 ? (
                      <div className="text-[11px] text-slate-400">No lectures</div>
                    ) : (
                      daySlots.map((slot) => (
                        <div
                          key={String(slot.id)}
                          className={`rounded-lg border p-2.5 text-xs ${
                            slot.status === "repaired"
                              ? "border-amber-300 bg-amber-50"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between font-bold text-slate-900">
                            <span>{String(slot.subject_code)}</span>
                            <span className="text-[10px] text-slate-500">Slot {String(slot.slot_index)}</span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600">Room: {String(slot.room_code)}</div>
                          <div className="text-[11px] text-slate-500">{String(slot.faculty_name)}</div>
                          {slot.status === "repaired" && (
                            <span className="mt-1 inline-block rounded bg-amber-200 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">
                              LIVE REPAIRED
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LEARNING & BRAILLE TAB */}
      {activeTab === "learning" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <BookOpen className="h-4 w-4 text-indigo-600" /> Faculty Resources & Udaan Braille Converter
              </h3>
              <div className="space-y-3">
                {studyMaterials.map((m) => (
                  <div key={String(m.id)} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        [{String(m.subject_code)}] {String(m.title)}
                      </span>
                      <button
                        onClick={() => void convertToBraille(String(m.title), String(m.content_text))}
                        className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                      >
                        Convert to Braille
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">{String(m.content_text)}</p>
                  </div>
                ))}
              </div>

              {braillePreview && (
                <div id="braille-output-panel" className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900">Braille Output: {braillePreview.title}</span>
                    <button
                      onClick={() => downloadBraille(braillePreview.title, braillePreview.braille)}
                      className="flex items-center gap-1 rounded bg-indigo-700 px-2 py-1 text-[11px] font-semibold text-white"
                    >
                      <Download className="h-3 w-3" /> Export .BRF
                    </button>
                  </div>
                  <p className="break-all font-mono text-xs text-indigo-950">{braillePreview.braille}</p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileText className="h-4 w-4 text-indigo-600" /> Homework & Assignments
              </h3>
              <div className="space-y-3">
                {assignments.map((a) => (
                  <div key={String(a.id)} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        [{String(a.subject_code)}] {String(a.title)}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">Due: {String(a.due_date)}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{String(a.description)}</p>
                    {a.my_submission ? (
                      <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" /> Submitted: {String(a.my_submission)}
                      </div>
                    ) : (
                      <div className="mt-2 flex gap-2">
                        <input
                          value={subText[String(a.id)] ?? ""}
                          onChange={(e) => setSubText((p) => ({ ...p, [String(a.id)]: e.target.value }))}
                          placeholder="Paste GitHub / solution summary..."
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          onClick={() =>
                            void postAction(
                              { action: "submit_assignment", assignmentId: a.id, submissionText: subText[String(a.id)] || "Submitted via ERP" },
                              "Assignment submitted!"
                            )
                          }
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Submit
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GROWTH & CAREER TAB */}
      {activeTab === "growth" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-indigo-600" /> Semester Growth Plan & Holistic Portfolio
              </h3>
              <div className="space-y-2.5 mb-4">
                {growthGoals.map((g, i) => (
                  <div key={i} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <div className="flex justify-between text-xs font-semibold text-slate-800">
                      <span>{g.goal}</span>
                      <span>{g.progress}%</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-indigo-600" style={{ width: `${g.progress}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {skills.map((s) => (
                  <span key={String(s.id)} className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                    {String(s.name)} ({String(s.proficiency)})
                  </span>
                ))}
                {certifications.map((c) => (
                  <span key={String(c.id)} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    <Award className="mr-1 inline h-3 w-3" /> {String(c.title)}
                  </span>
                ))}
                {clubCredits.map((cc) => (
                  <span key={String(cc.id)} className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                    {String(cc.club_name)} (+{String(cc.credits)} Cr)
                  </span>
                ))}
              </div>
              {projects.map((p) => (
                <div key={String(p.id)} className="mt-3 rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="font-bold text-slate-900">{String(p.title)}</div>
                  <div className="text-indigo-600">{String(p.tech_stack)}</div>
                  <p className="mt-1 text-slate-600">{String(p.description)}</p>
                </div>
              ))}
            </div>

            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Briefcase className="h-4 w-4 text-indigo-600" /> Internship & Placement Opportunities
                </h3>
                <div className="space-y-2.5">
                  {internships.map((int) => (
                    <div key={String(int.id)} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{String(int.company)} — {String(int.role)}</div>
                        <div className="text-slate-500">Stipend: {String(int.stipend)} • Min CGPA: {String(int.min_cgpa)}</div>
                      </div>
                      <span className="rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white">Eligible</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Trophy className="h-4 w-4 text-amber-500" /> Competition, Hackathon & Expo Calendar
                </h3>
                <div className="space-y-2.5">
                  {competitions.map((comp) => (
                    <div key={String(comp.id)} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{String(comp.title)}</div>
                        <div className="text-slate-500">{String(comp.event_date)} • {String(comp.location)}</div>
                      </div>
                      <span className="rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800">{String(comp.prize_pool)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DG VAULT & LIBRARY TAB */}
      {(activeTab === "vault" || activeTab === "library") && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Lock className="h-4 w-4 text-indigo-600" /> DG Vault & Unified Campus Pass
              </h3>
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-white">PRIVATE BY DEFAULT</span>
            </div>
            <div className="mb-4 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 p-4 text-white shadow">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-indigo-100">Digital Student Passport</div>
                  <div className="text-base font-bold">{String(student.student_id)}</div>
                  <div className="text-xs text-indigo-100">Roll: {String(student.roll_number)} • {String(student.dept_code)}</div>
                </div>
                <QrCode className="h-10 w-10 text-white/90" />
              </div>
            </div>

            <div className="space-y-2.5">
              {documents.map((doc) => (
                <div key={String(doc.id)} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{String(doc.title)}</div>
                    <div className="text-[11px] text-slate-500">Hash: {String(doc.file_hash)}</div>
                  </div>
                  <button
                    onClick={async () => {
                      const res = await postAction({ action: "create_vault_token", documentId: doc.id }, "Inter-institutional verification token generated!");
                      if (res?.token) setVaultToken({ title: String(doc.title), token: String(res.token) });
                    }}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Share Token
                  </button>
                </div>
              ))}
            </div>
            {vaultToken && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                Verification Token for <strong>{vaultToken.title}</strong>: <code className="font-mono font-bold">{vaultToken.token}</code>
              </div>
            )}
          </div>

          <div id="library-tracker-card" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Zero-Fine Library Tracker & New Arrivals</h3>
            <div className="mb-4 space-y-2">
              <div className="text-xs font-semibold text-slate-700">My Borrowed Books (Auto-Reminder Active)</div>
              {borrowings.map((b) => (
                <div key={String(b.id)} className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{String(b.title)}</div>
                    <div className="text-slate-600">Due: {String(b.due_date)} • Fine: ₹{String(b.fine_amount)}</div>
                  </div>
                  <button
                    onClick={() => void postAction({ action: "renew_book", borrowingId: b.id }, "Renewed +7 days! Zero fine.")}
                    className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white"
                  >
                    Renew (+7d)
                  </button>
                </div>
              ))}
            </div>
            <div className="text-xs font-semibold text-slate-700 mb-2">New Library Arrivals</div>
            <div className="space-y-2">
              {libraryBooks.map((bk) => (
                <div key={String(bk.id)} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {String(bk.title)} {Boolean(bk.is_new_arrival) && <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-700">NEW</span>}
                    </div>
                    <div className="text-slate-500">{String(bk.author)} • {String(bk.available_copies)}/{String(bk.total_copies)} available</div>
                  </div>
                  <button
                    onClick={() => void postAction({ action: "borrow_book", bookId: bk.id }, "Book borrowed with zero-fine reminder!")}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Borrow
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CAMPUS CARE, FEEDBACK, CONNECT, LABS TAB */}
      {(activeTab === "campuscare" || activeTab === "connect") && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* CampusCare Grievances */}
            <div id="campuscare-grievance-form" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Wrench className="h-4 w-4 text-indigo-600" /> CampusCare (Hostel, Water, Wi-Fi, Maintenance)
              </h3>
              <div className="mb-3 grid gap-2 sm:grid-cols-2">
                <select
                  id="grievance-category"
                  value={grvForm.category}
                  onChange={(e) => setGrvForm({ ...grvForm, category: e.target.value })}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                >
                  <option value="wifi">Wi-Fi</option>
                  <option value="water">Water</option>
                  <option value="hostel">Hostel</option>
                  <option value="maintenance">Maintenance</option>
                </select>
                <input
                  id="grievance-location"
                  placeholder="Location (e.g. Hostel B-304)"
                  value={grvForm.location}
                  onChange={(e) => setGrvForm({ ...grvForm, location: e.target.value })}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
                <input
                  id="grievance-title"
                  placeholder="Issue title"
                  value={grvForm.title}
                  onChange={(e) => setGrvForm({ ...grvForm, title: e.target.value })}
                  className="sm:col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
                <button
                  id="grievance-submit-btn"
                  onClick={() => {
                    void postAction({ action: "create_grievance", ...grvForm }, "Grievance logged with 24h SLA!");
                    setGrvForm({ category: "wifi", title: "", location: "", description: "" });
                  }}
                  className="sm:col-span-2 rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Submit Ticket (24h SLA)
                </button>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {grievances.map((g) => (
                  <div key={String(g.id)} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                    <span>{String(g.title)}</span>
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">{String(g.status)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Leave / Medical / Bonafide / NOC */}
            <div id="campuscare-leave-form" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Leave, Medical, Bonafide & NOC Workflows</h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {String(student.roll_number)} • {String(student.dept_code)}
                </span>
              </div>
              <div className="mb-3 flex gap-2">
                <select
                  id="bonafide-request-type"
                  value={leaveForm.requestType}
                  onChange={(e) => setLeaveForm({ ...leaveForm, requestType: e.target.value })}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                >
                  <option value="bonafide">Bonafide Certificate</option>
                  <option value="noc">Internship NOC</option>
                  <option value="medical">Medical Leave</option>
                  <option value="leave">General Leave</option>
                </select>
                <input
                  id="bonafide-reason"
                  placeholder="Reason / Purpose..."
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
                <button
                  id="bonafide-submit-btn"
                  onClick={() => {
                    void postAction({ action: "create_leave_request", ...leaveForm }, "Request submitted to HOD!");
                    setLeaveForm({ requestType: "bonafide", reason: "" });
                  }}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Apply
                </button>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {leaveRequests.map((lr) => (
                  <div key={String(lr.id)} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                    <span>
                      <strong className="uppercase">{String(lr.request_type)}:</strong> {String(lr.reason)}
                    </span>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">{String(lr.status)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Confidential Teaching Feedback */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Confidential Teaching Feedback
              </h3>
              <p className="mb-3 text-[11px] text-slate-500">Identity and feedback content are stored in separated tables with zero link.</p>
              <div className="space-y-2">
                <select
                  value={fbForm.subjectId}
                  onChange={(e) => setFbForm({ ...fbForm, subjectId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={String(s.id)} value={String(s.id)}>
                      {String(s.code)} — {String(s.name)}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  placeholder="Share constructive feedback anonymously..."
                  value={fbForm.comment}
                  onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
                <button
                  onClick={() => void postAction({ action: "submit_feedback", ...fbForm }, "Anonymous feedback submitted!")}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Submit Anonymously
                </button>
              </div>
            </div>

            {/* Campus Connect & Lab Equipment */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Users className="h-4 w-4 text-indigo-600" /> Campus Connect & Lab Equipment
              </h3>
              <div className="mb-3 space-y-2">
                {peerMatches.map((pm) => (
                  <div key={String(pm.id)} className="flex items-center justify-between rounded-lg border border-indigo-100 bg-indigo-50/50 p-2 text-xs">
                    <div>
                      <strong>{String(pm.match_name)}</strong> ({String(pm.match_role)}) • {String(pm.shared_interest)}
                    </div>
                    <span className="font-bold text-indigo-700">{String(pm.match_score)}% Match</span>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                {equipment.map((eq) => (
                  <div key={String(eq.id)} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                    <div>
                      <div className="font-bold text-slate-900"><Cpu className="mr-1 inline h-3.5 w-3.5 text-indigo-600" />{String(eq.name)}</div>
                      <div className="text-[11px] text-slate-500">{String(eq.lab_name)}</div>
                    </div>
                    <button
                      onClick={() => void postAction({ action: "book_lab", equipmentId: eq.id }, `Booked ${String(eq.name)}!`)}
                      className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Book Slot
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bug Bounty & Suggestions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-slate-900">ERP Bug Bounty & Student Innovation Polls</h3>
            <div className="mb-3 flex flex-wrap gap-2">
              <select
                value={bugForm.category}
                onChange={(e) => setBugForm({ ...bugForm, category: e.target.value })}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="bug_bounty">ERP Bug Bounty (+100 pts)</option>
                <option value="suggestion">Feature Suggestion (+25 pts)</option>
              </select>
              <input
                placeholder="Title..."
                value={bugForm.title}
                onChange={(e) => setBugForm({ ...bugForm, title: e.target.value })}
                className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              />
              <button
                onClick={() => {
                  void postAction({ action: "create_suggestion", ...bugForm }, "Submitted for reward review!");
                  setBugForm({ category: "bug_bounty", title: "", description: "" });
                }}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Submit
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {suggestions.map((s) => (
                <div key={String(s.id)} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>{String(s.title)}</span>
                    <span className="text-amber-600">+{String(s.reward_points)} pts</span>
                  </div>
                  <div className="text-[11px] text-slate-500">By {String(s.author_name)} • {String(s.category)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CAMPUS MAP TAB */}
      {activeTab === "map" && <CampusMap />}
    </div>
  );
}
