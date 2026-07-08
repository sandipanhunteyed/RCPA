"use client";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts";
import type { ChartPoint } from "@/types/dashboard";

export function ProductProgressChart({ data }: { data: ChartPoint[] }) {
  return <ResponsiveContainer width="100%" height={260}><BarChart data={data}><XAxis dataKey="name" hide /><YAxis /><Tooltip /><Bar dataKey="value" fill="#18a687" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>;
}
