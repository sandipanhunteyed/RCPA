import { clsx } from "clsx";

export function Button({ className, variant = "primary", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  return (
    <button
      className={clsx(
        "relative inline-flex min-h-10 items-center justify-center gap-2 overflow-hidden rounded-xl px-4 py-2 text-sm font-bold transition-all duration-150 ease-out focus:outline-none focus:ring-4 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
        variant === "primary" &&
          "bg-brand-600 text-white shadow-soft before:absolute before:inset-0 before:bg-gradient-to-b before:from-white/15 before:to-transparent hover:-translate-y-0.5 hover:bg-brand-500 hover:shadow-glow focus:ring-brand-100",
        variant === "secondary" && "border border-slate-200 bg-white text-slate-800 shadow-sm hover:-translate-y-0.5 hover:border-brand-200 hover:bg-brand-50 focus:ring-brand-100",
        variant === "ghost" && "text-slate-600 hover:bg-slate-100 focus:ring-slate-100",
        variant === "danger" && "bg-rose-600 text-white shadow-sm hover:-translate-y-0.5 hover:bg-rose-500 focus:ring-rose-100",
        className
      )}
      {...props}
    />
  );
}
