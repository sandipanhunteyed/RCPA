"use client";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts";
import { ChartTooltip } from "@/components/charts/ChartTooltip";
import type { ChartPoint } from "@/types/dashboard";

export function ProductProgressChart({ data }: { data: ChartPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data}>
        <defs>
          <linearGradient id="productProgressFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18a687" stopOpacity={0.95} />
            <stop offset="100%" stopColor="#18a687" stopOpacity={0.35} />
          </linearGradient>
        </defs>
        <XAxis dataKey="name" hide />
        <YAxis />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(24,166,135,0.06)" }} />
        <Bar dataKey="value" fill="url(#productProgressFill)" radius={[6, 6, 0, 0]} isAnimationActive animationDuration={800} animationEasing="ease-out" />
      </BarChart>
    </ResponsiveContainer>
  );
}
