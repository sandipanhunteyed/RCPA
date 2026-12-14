import { clsx } from "clsx";

export function Badge({
  children,
  tone = "slate",
}: {
  children: React.ReactNode;
  tone?: "slate" | "green" | "amber" | "red" | "blue";
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        tone === "green" && "bg-[#DCFCE7] text-[#15803D]",
        tone === "amber" && "bg-[#FEF3C7] text-[#B45309]",
        tone === "red" && "bg-[#FEE2E2] text-[#B91C1C]",
        tone === "blue" && "bg-[#DBEAFE] text-[#1D4ED8]",
        tone === "slate" && "bg-[#E5E7EB] text-[#374151]",
      )}
    >
      {children}
    </span>
  );
}
