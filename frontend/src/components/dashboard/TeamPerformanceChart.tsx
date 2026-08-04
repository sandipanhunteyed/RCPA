"use client";
import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "@/components/charts/ChartTooltip";
import type { ChartPoint } from "@/types/dashboard";

export function TeamPerformanceChart({ data }: { data: ChartPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={data}>
        <defs>
          <linearGradient id="teamPerformanceFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis dataKey="name" hide />
        <YAxis />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#6366f1", strokeWidth: 1, strokeOpacity: 0.2 }} />
        <Area type="monotone" dataKey="value" stroke="none" fill="url(#teamPerformanceFill)" isAnimationActive animationDuration={900} animationEasing="ease-out" />
        <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={3} dot={{ r: 3, fill: "#6366f1" }} isAnimationActive animationDuration={900} animationEasing="ease-out" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
