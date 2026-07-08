import { Card } from "@/components/ui/card";

export function StatCard({ label, value }: { label: string; value: number | string }) {
  return <Card className="p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-3xl font-bold text-brand-900">{value}</p></Card>;
}
