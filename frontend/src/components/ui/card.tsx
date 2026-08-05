import { clsx } from "clsx";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        "rounded-2xl border border-white/70 bg-white/90 shadow-soft backdrop-blur dark:border-line/70 dark:bg-surface/90 dark:shadow-none",
        className
      )}
      {...props}
    />
  );
}
