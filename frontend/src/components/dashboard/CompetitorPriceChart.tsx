"use client";
import { ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from "recharts";
import { ChartTooltip } from "@/components/charts/ChartTooltip";
import type { ChartPoint } from "@/types/dashboard";

export function CompetitorPriceChart({ data }: { data: ChartPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data}>
        <defs>
          <linearGradient id="competitorPriceFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.95} />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.35} />
          </linearGradient>
        </defs>
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(245,158,11,0.06)" }} />
        <Bar dataKey="value" fill="url(#competitorPriceFill)" radius={[6, 6, 0, 0]} isAnimationActive animationDuration={800} animationEasing="ease-out" />
      </BarChart>
    </ResponsiveContainer>
  );
}
