"use client";

/** Row-shaped skeleton block for list/table content, reusing the existing `.skeleton` shimmer
 * utility instead of every page hand-rolling its own loading markup. */
export function LoadingState({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`} role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton h-12 w-full rounded-xl" />
      ))}
    </div>
  );
}
