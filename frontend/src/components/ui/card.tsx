import { clsx } from "clsx";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("rounded-2xl border border-white/70 bg-white/90 shadow-soft backdrop-blur", className)} {...props} />;
}
