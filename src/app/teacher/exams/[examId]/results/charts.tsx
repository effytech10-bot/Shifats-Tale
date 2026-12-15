"use client";

import React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { bnNum } from "@/lib/results/insights";

/**
 * Charts of the results sheet, in the UI kit's colours (CSS variables, so a
 * dark theme follows by itself). Colour always comes with words: the donut has
 * its own legend with counts.
 */

const AXIS_TICK = { fontSize: 13, fill: "var(--color-muted)" };
const TOOLTIP_STYLE: React.CSSProperties = {
  borderRadius: 12,
  border: "1px solid var(--color-line)",
  background: "var(--color-card)",
  color: "var(--color-text)",
  boxShadow: "var(--shadow-card)",
  fontSize: 14,
};

export function MarksDistributionChart({ data }: { data: { range: string; count: number }[] }) {
  return (
    <div className="h-[240px] w-full" role="img" aria-label={data.map((d) => `${d.range}: ${d.count} জন`).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="range" axisLine={false} tickLine={false} tick={AXIS_TICK} />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={AXIS_TICK} tickFormatter={(v) => bnNum(v)} />
          <Tooltip
            cursor={{ fill: "var(--color-sunken)" }}
            contentStyle={TOOLTIP_STYLE}
            formatter={(v) => [`${bnNum(Number(v))} জন`, "ছাত্র"]}
          />
          <Bar dataKey="count" fill="var(--color-primary)" radius={[6, 6, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StudentScoresChart({ data }: { data: { name: string; marks: number }[] }) {
  const sortedData = [...data].sort((a, b) => (b.marks || 0) - (a.marks || 0));
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={sortedData} layout="vertical" margin={{ top: 8, right: 16, left: 16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-line)" />
          <XAxis type="number" axisLine={false} tickLine={false} tick={AXIS_TICK} />
          <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={AXIS_TICK} width={100} />
          <Tooltip cursor={{ fill: "var(--color-sunken)" }} contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="marks" fill="var(--color-primary)" radius={[0, 6, 6, 0]} barSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export type StatusSlice = { name: string; value: number; tone: "success" | "danger" | "neutral" };

const SLICE_FILL: Record<StatusSlice["tone"], string> = {
  success: "var(--color-success)",
  danger: "var(--color-danger)",
  neutral: "var(--color-line-strong)",
};

export function StatusDonutChart({ data }: { data: StatusSlice[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="h-[180px] w-[180px] shrink-0" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} cx="50%" cy="50%" innerRadius={56} outerRadius={80} paddingAngle={total ? 3 : 0} dataKey="value" stroke="none">
              {data.map((entry) => (
                <Cell key={entry.name} fill={SLICE_FILL[entry.tone]} />
              ))}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => `${bnNum(Number(v))} জন`} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-2">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-3 text-[15px]">
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: SLICE_FILL[d.tone] }} />
            <span className="flex-1 text-text">{d.name}</span>
            <span className="font-semibold text-text">{bnNum(d.value)} জন</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
