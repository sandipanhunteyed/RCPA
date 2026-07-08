"use client";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartPoint } from "@/types/dashboard";

export function TeamPerformanceChart({ data }: { data: ChartPoint[] }) {
  return <ResponsiveContainer width="100%" height={260}><LineChart data={data}><XAxis dataKey="name" hide /><YAxis /><Tooltip /><Line dataKey="value" stroke="#11876e" strokeWidth={3} /></LineChart></ResponsiveContainer>;
}
