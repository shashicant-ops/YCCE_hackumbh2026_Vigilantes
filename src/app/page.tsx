"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  Calendar,
  Compass,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogIn,
  Sparkles,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";
import { StudentDashboard } from "@/components/StudentDashboard";
import { FacultyDashboard } from "@/components/FacultyDashboard";
import { HodDashboard } from "@/components/HodDashboard";
import { AdminDashboard } from "@/components/AdminDashboard";
import { UdaanAssistant } from "@/components/UdaanAssistant";
import type { UdaanDirective } from "@/lib/udaanActionExecutor";

interface DemoAccount {
  email: string;
  role: string;
  label: string;
}

const STUDENT_TABS = [
  { id: "overview", label: "Academic Overview", icon: LayoutDashboard },
  { id: "timetable", label: "Timetable", icon: Calendar },
  { id: "learning", label: "Learning & Braille", icon: BookOpen },
  { id: "growth", label: "Growth & Placements", icon: Sparkles },
  { id: "vault", label: "DG Vault & Library", icon: Lock },
  { id: "campuscare", label: "CampusCare & Connect", icon: Wrench },
  { id: "map", label: "Campus Map", icon: Compass },
];

export default function HomePage() {
  const [dashData, setDashData] = useState<Record<string, unknown> | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [activeTab, setActiveTab] = useState("overview");
  const [highContrast, setHighContrast] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [udaanDirective, setUdaanDirective] = useState<UdaanDirective | null>(null);
  const [health, setHealth] = useState<{ supabaseConnected: boolean; sarvamConfigured: boolean } | null>(null);
  const [showSignIn, setShowSignIn] = useState(false);
  const [loginEmail, setLoginEmail] = useState("aarav.sharma@ycce.edu");
  const [loginPassword, setLoginPassword] = useState("ycce2026");
  const [loginError, setLoginError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [authRes, dashRes, healthRes] = await Promise.all([
        fetch("/api/auth"),
        fetch("/api/dashboard"),
        fetch("/api/health"),
      ]);
      const authJson = await authRes.json();
      const dashJson = await dashRes.json();
      const healthJson = await healthRes.json();
      setDemoAccounts(authJson.demoAccounts ?? []);
      setDashData(dashJson);
      setHealth({
        supabaseConnected: Boolean(healthJson?.supabase?.connected),
        sarvamConfigured: Boolean(healthJson?.sarvam?.configured),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const switchRole = async (email: string, password?: string) => {
    setLoginError(null);
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(password !== undefined ? { email, password } : { email }),
    });
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      setLoginError(errJson.error || "Sign-in failed");
      return;
    }
    setShowSignIn(false);
    setActiveTab("overview");
    await loadAll();
  };

  const role = String(dashData?.role ?? "student");
  const user = (dashData?.user ?? {}) as Record<string, unknown>;
  const notifications = (dashData?.notifications ?? []) as Array<Record<string, unknown>>;

  return (
    <div className={`min-h-screen transition-colors ${highContrast ? "high-contrast bg-black text-white" : "bg-slate-50 text-slate-900"}`}>
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">YCCE Campus OS</h1>
              <p className="text-[11px] font-medium text-slate-500">Vigilantes ERP • Deterministic Engines • Udaan AI</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {health && (
              <div className="hidden items-center gap-1.5 md:flex">
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    health.supabaseConnected ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {health.supabaseConnected ? "Supabase Live" : "Local SQLite"}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    health.sarvamConfigured ? "bg-indigo-50 text-indigo-700" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {health.sarvamConfigured ? "Sarvam AI Live" : "Udaan Local"}
                </span>
              </div>
            )}
            {/* Role / Account Switcher */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <UserCheck className="h-4 w-4 text-indigo-600" />
              <select
                aria-label="Switch Active Role"
                value={String(user.email ?? "aarav.sharma@ycce.edu")}
                onChange={(e) => void switchRole(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
              >
                {demoAccounts.map((acc) => (
                  <option key={acc.email} value={acc.email}>
                    {acc.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={() => {
                setLoginError(null);
                setShowSignIn(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Demo Sign-In</span>
            </button>

            {/* Unified Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setShowNotifs((s) => !s)}
                aria-label="Notifications"
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100"
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                    {notifications.length}
                  </span>
                )}
              </button>

              {showNotifs && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 text-xs font-bold text-slate-900">Unified Notifications</div>
                  <div className="max-h-64 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="text-xs text-slate-500">All caught up!</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={String(n.id)} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs">
                          <div className="font-bold text-slate-900">{String(n.title)}</div>
                          <div className="mt-0.5 text-slate-600">{String(n.message)}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Role Banner */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm">
          <div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700">
              {role} Workspace
            </span>
            <h2 className="mt-1 text-lg font-bold text-slate-900">Welcome, {String(user.full_name ?? "YCCE User")}</h2>
          </div>

          {role === "student" && (
            <nav className="flex flex-wrap gap-1.5">
              {STUDENT_TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      active ? "bg-indigo-600 text-white shadow-sm" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        {loading || !dashData ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm font-medium text-slate-500">
            Loading YCCE Campus OS...
          </div>
        ) : (
          <>
            {role === "student" && (
              <StudentDashboard
                data={dashData}
                activeTab={activeTab}
                onRefresh={loadAll}
                udaanDirective={udaanDirective}
              />
            )}
            {role === "faculty" && <FacultyDashboard data={dashData} onRefresh={loadAll} />}
            {role === "hod" && <HodDashboard data={dashData} onRefresh={loadAll} />}
            {role === "admin" && <AdminDashboard data={dashData} onRefresh={loadAll} />}
          </>
        )}
      </div>

      <UdaanAssistant
        onNavigate={(tab) => setActiveTab(tab)}
        onRefresh={loadAll}
        onDirective={setUdaanDirective}
        highContrast={highContrast}
        onToggleHighContrast={() => setHighContrast((h) => !h)}
      />

      {/* Demo Role Sign-In Modal */}
      {showSignIn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">YCCE Campus OS — Demo Role Sign-In</h3>
                <p className="text-xs text-slate-500">One-click RBAC session login or sign in with demo credentials</p>
              </div>
              <button onClick={() => setShowSignIn(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  onClick={() => void switchRole(acc.email)}
                  className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50"
                >
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                    {acc.role}
                  </span>
                  <span className="mt-1.5 text-xs font-bold text-slate-900">{acc.label}</span>
                  <span className="text-[11px] text-slate-500">{acc.email}</span>
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void switchRole(loginEmail, loginPassword);
              }}
              className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
            >
              <div className="font-bold text-slate-800">Or Sign In with Demo Email &amp; Password</div>
              {loginError && <div className="rounded bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-700">{loginError}</div>}
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Demo email"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                />
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Password (ycce2026)"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-700"
              >
                Sign In &amp; Activate Role Session
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
