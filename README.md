# YCCE Campus OS — Team Vigilantes (Hackumbh 2026)

A next-generation **Academic ERP, Deterministic Governance & Udaan Accessibility AI Platform** built with Next.js 15, TypeScript, Tailwind CSS, Recharts, `node:sqlite`, and Supabase PostgreSQL migrations.

## Core Architecture & Deterministic Engines

1. **Mentor Allocator (`src/lib/engines/mentorAllocator.ts`)**
   - Enforces hard maximum load `<= 20` mentees per mentor.
   - Balances allocations across department mentors and preserves historical allocation records (`is_active`, `ended_at`).
   - Never silently leaves students unassigned.

2. **Early-Warning Risk Engine (`src/lib/engines/riskEngine.ts`)**
   - Transparent, rule-based scoring across attendance (`< 75%`), internal marks decline (`MSE1 -> MSE2`), CGPA downward trend, and active backlogs.
   - Evaluated against an independent seeded `ground_truth_labels` cohort (Precision, Recall, F1, Accuracy).

3. **Deterministic Timetable Scheduler & Live Disruption Repair (`src/lib/engines/timetableScheduler.ts`)**
   - Enforces 5 hard constraints: no room overlap, no faculty overlap, no student-group overlap, valid room type/capacity, and outage awareness.
   - Repairs live room or faculty outages transactionally with zero new hard violations and pushes immediate student notifications.

4. **RBAC Enforcer & Audit Trail (`src/lib/engines/rbac.ts`)**
   - Strict role-based and resource-level authorization across `student`, `faculty`, `hod`, and `admin`, backed by `audit_logs`.

5. **Udaan Accessibility & Sarvam Voice AI (`src/app/api/udaan/route.ts`, `src/lib/braille.ts`)**
   - Voice-controlled ERP navigation, note reading, Grade-1 Braille Unicode `.brf` export, high-contrast mode, and instant emergency caretaker SOS.

## Quick Start & Verification

```bash
npm install
npm run verify   # Runs all 7 deterministic verification checks
npm run seed     # Seeds local erp.db
npm run dev      # Starts Next.js on http://localhost:3000
```
