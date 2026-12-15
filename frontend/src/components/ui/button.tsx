import { clsx } from "clsx";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "link";
  size?: "sm" | "md" | "lg";
};

export function Button({ className, variant = "primary", size = "md", ...props }: ButtonProps) {
  return (
    <button
      className={clsx(
        "inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-lg font-medium transition-all duration-100 ease-out focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:focus:ring-offset-slate-900",
        size === "sm" && "h-8 px-3 text-sm",
        size === "md" && "h-10 px-4 text-[15px]",
        size === "lg" && "h-12 px-6 text-base",
        variant === "primary" &&
          "bg-brand-600 text-white shadow-sm hover:bg-brand-700 active:bg-brand-800 dark:bg-brand-500 dark:hover:bg-brand-600",
        variant === "secondary" &&
          "border border-brand-600 bg-white text-brand-600 shadow-sm hover:bg-brand-50 active:bg-brand-100 dark:bg-transparent dark:text-brand-400 dark:border-brand-400 dark:hover:bg-brand-950/40",
        variant === "ghost" &&
          "bg-transparent text-slate-700 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800",
        variant === "danger" &&
          "bg-rose-500 text-white shadow-sm hover:bg-rose-600 active:bg-rose-700 focus:ring-rose-500",
        variant === "link" &&
          "h-auto bg-transparent px-1 py-0 text-brand-600 underline-offset-4 hover:underline dark:text-brand-400",
        className,
      )}
      {...props}
    />
  );
}
