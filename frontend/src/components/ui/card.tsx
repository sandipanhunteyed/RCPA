import { clsx } from "clsx";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        "rounded-xl border border-slate-200 bg-white shadow-md transition-all duration-200 ease-in-out hover:-translate-y-0.5 hover:shadow-lg dark:border-slate-300 dark:bg-slate-100 dark:shadow-none",
        className,
      )}
      {...props}
    />
  );
}
