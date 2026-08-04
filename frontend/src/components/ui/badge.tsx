import { clsx } from "clsx";

export function Badge({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "amber" | "red" | "blue" }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        tone === "green" && "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
        tone === "amber" && "bg-amber-50 text-amber-700 ring-amber-600/15",
        tone === "red" && "bg-rose-50 text-rose-700 ring-rose-600/15",
        tone === "blue" && "bg-sky-50 text-sky-700 ring-sky-600/15",
        tone === "slate" && "bg-slate-100 text-slate-700 ring-slate-600/10"
      )}
    >
      {children}
    </span>
  );
}
