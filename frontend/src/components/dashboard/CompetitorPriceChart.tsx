"use client";
import { ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from "recharts";
import type { ChartPoint } from "@/types/dashboard";

export function CompetitorPriceChart({ data }: { data: ChartPoint[] }) {
  return <ResponsiveContainer width="100%" height={260}><BarChart data={data}><XAxis dataKey="name" /><YAxis /><Tooltip /><Bar dataKey="value" fill="#f59e0b" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>;
}
