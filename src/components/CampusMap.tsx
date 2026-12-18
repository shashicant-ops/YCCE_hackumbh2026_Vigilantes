"use client";

import React, { useState } from "react";
import { Building2, MapPin, Navigation } from "lucide-react";

const BUILDINGS = [
  {
    id: "block_a",
    name: "Main Academic Block A (CSE)",
    x: 40,
    y: 45,
    w: 170,
    h: 90,
    color: "#4f46e5",
    facilities: "Classrooms A-101, A-102, AI & Deep Learning Lab (NVIDIA DGX A100), HOD CSE Office",
    accessibility: "Ramp + Elevator + Tactile Braille Floor Plates",
  },
  {
    id: "wing_b",
    name: "IT & Innovation Wing B",
    x: 250,
    y: 45,
    w: 165,
    h: 90,
    color: "#0ea5e9",
    facilities: "IT-A Classrooms B-101, Full-Stack Lab B-201, Hackathon Incubator",
    accessibility: "Step-free entry + Audio Beacon",
  },
  {
    id: "block_c",
    name: "Electronics Block C (ECE)",
    x: 455,
    y: 45,
    w: 165,
    h: 90,
    color: "#8b5cf6",
    facilities: "ECE Classrooms C-101, VLSI & Oscilloscope Lab C-201",
    accessibility: "Ramp + Reserved accessible seating",
  },
  {
    id: "library",
    name: "Central Library & DG Vault Kiosk",
    x: 110,
    y: 185,
    w: 190,
    h: 85,
    color: "#10b981",
    facilities: "New Arrivals Zone, Zero-Fine Self Check-In, Udaan Braille & Audio Reading Room",
    accessibility: "Braille embosser + Screen-reader terminals",
  },
  {
    id: "auditorium",
    name: "Main Auditorium & T&P Cell",
    x: 350,
    y: 185,
    w: 200,
    h: 85,
    color: "#f59e0b",
    facilities: "Hackumbh 2026 Arena, Placement Interview Pods, Seminar Hall",
    accessibility: "Hearing loop + Wheelchair aisles",
  },
];

export function CampusMap() {
  const [selected, setSelected] = useState(BUILDINGS[0]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <MapPin className="h-5 w-5 text-indigo-600" /> Interactive YCCE Campus Map
          </h3>
          <p className="text-xs text-slate-500">Click any campus building to inspect labs, rooms & accessibility routes</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <Navigation className="h-3.5 w-3.5" /> Accessibility Verified
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3">
          <svg viewBox="0 0 660 310" className="h-auto w-full">
            {/* Campus Pathways */}
            <path d="M 30 160 L 630 160" stroke="#cbd5e1" strokeWidth="14" strokeLinecap="round" />
            <path d="M 230 30 L 230 285" stroke="#cbd5e1" strokeWidth="10" strokeLinecap="round" />
            <path d="M 435 30 L 435 285" stroke="#cbd5e1" strokeWidth="10" strokeLinecap="round" />
            <text x="275" y="164" fontSize="10" fill="#475569" fontWeight="600">
              CENTRAL ACCESSIBLE WALKWAY
            </text>

            {BUILDINGS.map((b) => {
              const isSelected = selected.id === b.id;
              return (
                <g
                  key={b.id}
                  onClick={() => setSelected(b)}
                  className="cursor-pointer transition-opacity hover:opacity-90"
                >
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.w}
                    height={b.h}
                    rx={12}
                    fill={b.color}
                    fillOpacity={isSelected ? 0.95 : 0.78}
                    stroke={isSelected ? "#0f172a" : "#ffffff"}
                    strokeWidth={isSelected ? 3 : 2}
                  />
                  <text x={b.x + 12} y={b.y + 32} fontSize="11.5" fontWeight="700" fill="#ffffff">
                    {b.name.split("(")[0].trim()}
                  </text>
                  <text x={b.x + 12} y={b.y + 52} fontSize="10" fill="#e2e8f0">
                    Click for details
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-indigo-600" />
              <h4 className="font-bold text-slate-900">{selected.name}</h4>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-slate-600">
              <strong className="text-slate-800">Facilities:</strong> {selected.facilities}
            </p>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
              <strong>Udaan Accessibility:</strong> {selected.accessibility}
            </div>
          </div>
          <div className="mt-4 text-[11px] text-slate-500">
            Emergency Caretaker & Campus Security Desk: <strong>+91-98230-99112</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
