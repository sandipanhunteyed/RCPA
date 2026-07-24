"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { DuplicateMatch, MasterRequestComment, MasterRequestLink, MasterRequestStatus, MasterRequestSummary, MasterRequestType } from "@/types/masterRequest";

export function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export function formatShortDate(value?: string | null) {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export function requestNumber(id: string) {
  return `MR-${id.slice(0, 8).toUpperCase()}`;
}

export function masterTypeLabel(type: MasterRequestType) {
  return {
    doctor: "Doctor",
    retailer: "Retailer",
    hospital: "Hospital / Clinic",
    competitor: "Competitor",
    territory: "Territory / Area",
    retailer_location_update: "Retailer Location Update",
    beat: "Beat",
    practice_location: "Doctor Practice Location",
  }[type] ?? type;
}

export function statusTone(status: MasterRequestStatus): "green" | "amber" | "red" | "slate" {
  switch (status) {
    case "approved":
    case "merged":
      return "green";
    case "submitted":
    case "under_review":
    case "returned":
      return "amber";
    case "rejected":
    case "cancelled":
      return "red";
    default:
      return "slate";
  }
}

export function MasterRequestStatusBadge({ status }: { status: MasterRequestStatus }) {
  return <Badge tone={statusTone(status)}>{status.replaceAll("_", " ")}</Badge>;
}

export function duplicateCount(request: Pick<MasterRequestSummary, "duplicate_snapshot">) {
  return request.duplicate_snapshot?.matches?.length ?? 0;
}

export function formatRequestValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((item) => formatRequestValue(item)).join(", ");
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.display_value === "string" && record.display_value.trim()) {
      const source = typeof record.source === "string" ? record.source : null;
      const suffix = source === "master_request" ? "Pending approval" : source === "official_master" ? "Official" : "";
      return suffix ? `${record.display_value} (${suffix})` : record.display_value;
    }
    for (const key of ["label", "name", "area", "code", "value"]) {
      if (typeof record[key] === "string" && record[key]?.trim()) return String(record[key]);
    }
    return Object.entries(record)
      .map(([key, item]) => `${key.replaceAll("_", " ")}: ${formatRequestValue(item)}`)
      .join(", ");
  }
  return String(value);
}

export function DuplicateMatchList({ matches }: { matches: DuplicateMatch[] }) {
  if (!matches.length) {
    return <p className="text-sm text-slate-500">No duplicate candidates were stored for this request.</p>;
  }
  return (
    <div className="space-y-3">
      {matches.map((match, index) => (
        <div key={`${match.source}:${match.entity_id ?? match.label}:${index}`} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-black text-brand-900">{match.label}</p>
            <Badge tone={match.source === "official_master" ? "green" : "amber"}>
              {match.source === "official_master" ? "Official master" : "Pending request"}
            </Badge>
            <Badge tone="slate">Score {match.score}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">{match.reason}</p>
        </div>
      ))}
    </div>
  );
}

export function ValuesTable({ values }: { values: Array<{ field_key: string; field_label?: string | null; value_text?: string | null; value_json?: unknown }> }) {
  if (!values.length) {
    return <p className="text-sm text-slate-500">No submitted values were stored.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-[11px] font-black uppercase tracking-wide text-slate-400">
            <th className="py-2 pr-4">Field</th>
            <th className="py-2">Value</th>
          </tr>
        </thead>
        <tbody>
          {values.map((value) => {
            const rendered = value.value_json !== undefined && value.value_json !== null ? formatRequestValue(value.value_json) : value.value_text || "-";
            return (
              <tr key={value.field_key} className="border-b border-slate-100/80 align-top">
                <td className="py-3 pr-4 font-bold text-slate-700">{value.field_label || value.field_key}</td>
                <td className="py-3 text-slate-600">{rendered}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function CommentsList({ comments }: { comments: MasterRequestComment[] }) {
  if (!comments.length) {
    return <p className="text-sm text-slate-500">No reviewer or requester comments yet.</p>;
  }
  return (
    <div className="space-y-3">
      {comments.map((comment) => (
        <div key={comment.id} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-black text-brand-900">{comment.author_name}</p>
            {comment.status_marker ? <Badge tone="slate">{comment.status_marker.replaceAll("_", " ")}</Badge> : null}
            {comment.is_internal ? <Badge tone="amber">Internal</Badge> : null}
            <span className="text-xs text-slate-400">{formatDateTime(comment.created_at)}</span>
          </div>
          <p className="mt-2 text-sm text-slate-600">{comment.body}</p>
        </div>
      ))}
    </div>
  );
}

export function TimelineList({
  request,
  links,
}: {
  request: Pick<MasterRequestSummary, "created_at" | "submitted_at" | "reviewed_at" | "resolved_at" | "cancelled_at" | "status" | "requester_name" | "reviewer_name">;
  links: MasterRequestLink[];
}) {
  const items = [
    { label: "Created", value: request.created_at, actor: request.requester_name },
    { label: "Submitted", value: request.submitted_at, actor: request.requester_name },
    { label: "Reviewed", value: request.reviewed_at, actor: request.reviewer_name },
    { label: request.status === "merged" ? "Merged" : request.status === "approved" ? "Approved" : "Resolved", value: request.resolved_at, actor: request.reviewer_name },
    { label: "Cancelled", value: request.cancelled_at, actor: request.requester_name },
  ].filter((item) => item.value);

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={`${item.label}:${item.value}`} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-black text-brand-900">{item.label}</p>
            <span className="text-xs text-slate-400">{formatDateTime(item.value)}</span>
          </div>
          <p className="mt-1 text-sm text-slate-600">{item.actor || "System"}</p>
        </div>
      ))}
      {links.length ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
          <p className="font-black text-brand-900">Linked records</p>
          <div className="mt-2 space-y-2">
            {links.map((link) => (
              <div key={link.id} className="text-sm text-slate-600">
                <span className="font-bold text-slate-700">{link.link_type.replaceAll("_", " ")}</span>
                {" ? "}
                {link.target_entity_type}
                {link.target_entity_id ? (
                  <>
                    {" ? "}
                    <Link className="text-brand-700 underline" href={link.target_entity_type === "survey_entry" ? `/admin/survey-entries` : "#"}>
                      {link.target_label || link.target_entity_id.slice(0, 8)}
                    </Link>
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
