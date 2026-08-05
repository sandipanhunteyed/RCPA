"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ErrorState({
  title = "Something went wrong",
  description = "Please try again in a moment.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-100 bg-rose-50/60 px-6 py-14 text-center dark:border-rose-900/40 dark:bg-rose-950/20">
      <div className="grid size-12 place-items-center rounded-full bg-white text-rose-500 shadow-sm dark:bg-surface dark:text-rose-400">
        <TriangleAlert size={22} />
      </div>
      <div>
        <p className="text-sm font-black text-rose-700 dark:text-rose-300">{title}</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-rose-600/80 dark:text-rose-300/70">{description}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          <RefreshCw size={15} /> Retry
        </Button>
      )}
    </div>
  );
}
