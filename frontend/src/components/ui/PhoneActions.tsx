"use client";

import { Copy, Phone } from "lucide-react";
import { toast } from "@/components/ui/toast";

export function normalizeIndianPhone(value?: string | null) {
  const digits = String(value ?? "").replace(/\D+/g, "");
  if (digits.startsWith("91") && digits.length === 12) return digits.slice(2);
  return digits.length === 10 ? digits : "";
}

export function phoneHref(value?: string | null) {
  const digits = normalizeIndianPhone(value);
  return digits ? `tel:+91${digits}` : undefined;
}

export function PhoneActions({
  phone,
  alternatePhone,
  entityType,
  entityName,
  compact = false,
}: {
  phone?: string | null;
  alternatePhone?: string | null;
  entityType: string;
  entityName?: string;
  compact?: boolean;
}) {
  const primary = normalizeIndianPhone(phone);
  const alternate = normalizeIndianPhone(alternatePhone);
  const primaryHref = phoneHref(phone);
  const alternateHref = alternate && alternate !== primary ? `tel:+91${alternate}` : undefined;
  const label = entityName || entityType;
  const buttonClass = compact
    ? "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-700 shadow-sm dark:bg-surface dark:shadow-none"
    : "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm dark:bg-surface dark:shadow-none";

  if (!primaryHref && !primary && !alternateHref && !alternate) return null;

  async function copyNumber(value: string) {
    await navigator.clipboard.writeText(value);
    toast({ title: "Phone copied", description: value, tone: "success" });
  }

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {primaryHref && (
        <a href={primaryHref} className={buttonClass} title={`Call ${entityType}`}>
          <Phone size={12} /> {compact ? "Call" : `Call ${label}`}
        </a>
      )}
      {primary && (
        <button type="button" onClick={() => copyNumber(primary)} className={buttonClass} title="Copy Phone">
          <Copy size={12} /> {compact ? "Copy" : "Copy Phone"}
        </button>
      )}
      {alternateHref && (
        <a href={alternateHref} className={buttonClass} title={`Call alternate ${entityType}`}>
          <Phone size={12} /> Alt Call
        </a>
      )}
      {alternate && alternate !== primary && (
        <button type="button" onClick={() => copyNumber(alternate)} className={buttonClass} title="Copy alternate phone">
          <Copy size={12} /> Alt Copy
        </button>
      )}
    </div>
  );
}
