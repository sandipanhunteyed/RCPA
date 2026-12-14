"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Building2, CheckCircle2, ClipboardList, ExternalLink, FileText, MapPin, Package, Pill, Stethoscope, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type { RetailerVisitDetail } from "@/types/retailerVisit";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

type MasterRequestSummary = {
  id: string;
  master_type?: string | null;
  requested_name?: string | null;
  status?: string | null;
  requester_user_id?: string | null;
  requester_name?: string | null;
  source_retailer_visit_id?: string | null;
  created_at: string;
};

type SubmittedVisitReportProps = {
  visit: RetailerVisitDetail;
  template: VisitTemplateDetail;
  retailerName: string;
  territoryName: string;
  beatName: string;
  mrName: string;
  isAdminOrManager: boolean;
};

const TYPE_LABELS: Record<string, string> = {
  doctor: "New Doctor",
  retailer: "New Retailer",
  doctor_location: "New Doctor Location",
  retailer_location_update: "Retailer Location Update",
  beat: "New Beat",
  hospital: "New Hospital",
  competitor: "New Competitor",
};

function statusTone(status: string): "green" | "amber" | "red" | "blue" {
  if (status === "approved" || status === "merged") return "green";
  if (status === "rejected" || status === "cancelled") return "red";
  if (status === "under_review" || status === "returned") return "amber";
  return "blue";
}

function formatFieldLabel(key?: string | null): string {
  return String(key || "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function SubmittedVisitReport({
  visit,
  template,
  retailerName,
  territoryName,
  beatName,
  mrName,
  isAdminOrManager,
}: SubmittedVisitReportProps) {
  const masterRequestsQ = useQuery({
    queryKey: ["visit-master-requests", visit.id, visit.mr_user_id, isAdminOrManager],
    queryFn: async () => {
      const endpoint = isAdminOrManager ? "/admin/master-requests" : "/master-requests/my";
      const res = await api<Page<MasterRequestSummary>>(pageUrl(endpoint, { page: 1, size: 50 }));
      return res.items ?? [];
    },
  });

  const relatedRequests = (masterRequestsQ.data ?? []).filter((r) => {
    if (r.source_retailer_visit_id && r.source_retailer_visit_id === visit.id) return true;
    if (r.requester_user_id && r.requester_user_id === visit.mr_user_id) return true;
    return false;
  });

  const customValues = (visit.custom_values ?? {}) as Record<string, unknown>;
  const prodNameById = new Map((template.active_products ?? []).map((ap) => [ap.product_id, ap.product_name ?? ap.product_id]));

  const contextSection = template.sections.find((s) => s.section_key === "visit_context");
  const rxSection = template.sections.find((s) => s.section_key === "prescription_observation");
  const outcomeSection = template.sections.find((s) => s.section_key === "visit_outcome");

  const contextFields = contextSection?.fields ?? [];
  const rxFields = rxSection?.fields ?? [];
  const outcomeFields = outcomeSection?.fields ?? [];

  return (
    <div className="space-y-4">
      {/* Location & Submission Metadata */}
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-500">
          <MapPin size={14} className="text-brand-600" />
          Location &amp; Submission Summary
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Visit Date</div>
            <div className="mt-0.5 font-semibold text-slate-900">{visit.visit_date || "-"}</div>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Check-In</div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {visit.check_in_at ? new Date(visit.check_in_at).toLocaleString() : "Not captured"}
            </div>
            {visit.check_in_latitude != null && (
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                {visit.check_in_latitude}, {visit.check_in_longitude}
              </div>
            )}
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Check-Out</div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {visit.check_out_at ? new Date(visit.check_out_at).toLocaleString() : "Not captured"}
            </div>
            {visit.check_out_latitude != null && (
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                {visit.check_out_latitude}, {visit.check_out_longitude}
              </div>
            )}
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Completed / Submitted At</div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {visit.completed_at ? new Date(visit.completed_at).toLocaleString() : "-"}
            </div>
          </div>
        </div>
      </Card>

      {/* Visit Context */}
      <Card id="visit-section-visit_context" className="p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <Building2 size={16} className="text-brand-600" />
          Visit Context
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-[11px] font-semibold uppercase text-slate-400">Retailer / Chemist</div>
            <div className="font-semibold text-slate-900">{retailerName}</div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase text-slate-400">Territory</div>
            <div className="font-semibold text-slate-900">{territoryName}</div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase text-slate-400">Beat</div>
            <div className="font-semibold text-slate-900">{beatName}</div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase text-slate-400">MR / Representative</div>
            <div className="font-semibold text-slate-900">{mrName}</div>
          </div>
          {contextFields.map((f) => (
            <div key={f.id}>
              <div className="text-[11px] font-semibold uppercase text-slate-400">{f.label}</div>
              <div className="font-medium text-slate-800">{String(customValues[f.field_key] ?? "-")}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Product Observation */}
      <Card id="visit-section-product_observation" className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Package size={16} className="text-brand-600" />
            Product Observation ({visit.products.length})
          </div>
        </div>
        {visit.products.length === 0 ? (
          <p className="text-xs text-slate-500">No product observations recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b bg-slate-50 text-slate-600">
                  <th className="px-2.5 py-2">Product</th>
                  <th className="px-2.5 py-2">Availability</th>
                  <th className="px-2.5 py-2 text-right">Stock Qty</th>
                  <th className="px-2.5 py-2 text-right">Monthly Sale</th>
                  <th className="px-2.5 py-2 text-right">Purchase Qty</th>
                  <th className="px-2.5 py-2 text-right">Order Qty</th>
                  <th className="px-2.5 py-2 text-right">MRP / PTR / PTS</th>
                  <th className="px-2.5 py-2">Scheme</th>
                  <th className="px-2.5 py-2">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {visit.products.map((p, idx) => (
                  <tr key={p.id ?? idx} className="border-b last:border-0">
                    <td className="px-2.5 py-2 font-semibold text-slate-900">
                      {String(prodNameById.get(p.product_id) ?? p.product_id ?? `Product ${idx + 1}`)}
                    </td>
                    <td className="px-2.5 py-2">{p.availability_status || "-"}</td>
                    <td className="px-2.5 py-2 text-right">{p.stock_available ?? "-"}</td>
                    <td className="px-2.5 py-2 text-right">{p.monthly_sale_qty ?? "-"}</td>
                    <td className="px-2.5 py-2 text-right">{p.purchase_qty ?? "-"}</td>
                    <td className="px-2.5 py-2 text-right font-semibold text-brand-700">{p.retailer_order_qty ?? "-"}</td>
                    <td className="px-2.5 py-2 text-right whitespace-nowrap">
                      {p.mrp ?? "-"} / {p.ptr ?? "-"} / {p.pts ?? "-"}
                    </td>
                    <td className="px-2.5 py-2">{p.scheme || "-"}</td>
                    <td className="px-2.5 py-2 text-slate-600">{p.observation || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Competitor Observation */}
      <Card id="visit-section-competitor_observation" className="p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <Users size={16} className="text-brand-600" />
          Competitor Observation ({visit.competitors.length})
        </div>
        {visit.competitors.length === 0 ? (
          <p className="text-xs text-slate-500">No competitor observations recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b bg-slate-50 text-slate-600">
                  <th className="px-2.5 py-2">Brand Name</th>
                  <th className="px-2.5 py-2">Pack</th>
                  <th className="px-2.5 py-2">Strength</th>
                  <th className="px-2.5 py-2 text-right">Stock Qty</th>
                  <th className="px-2.5 py-2 text-right">Monthly Sale</th>
                  <th className="px-2.5 py-2 text-right">MRP</th>
                  <th className="px-2.5 py-2">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {visit.competitors.map((c, idx) => (
                  <tr key={c.id ?? idx} className="border-b last:border-0">
                    <td className="px-2.5 py-2 font-semibold text-slate-900">{c.brand_name || "-"}</td>
                    <td className="px-2.5 py-2">{c.pack || "-"}</td>
                    <td className="px-2.5 py-2">{c.strength || "-"}</td>
                    <td className="px-2.5 py-2 text-right">{c.stock_qty ?? "-"}</td>
                    <td className="px-2.5 py-2 text-right">{c.monthly_sale_qty ?? "-"}</td>
                    <td className="px-2.5 py-2 text-right">{c.mrp ?? "-"}</td>
                    <td className="px-2.5 py-2 text-slate-600">{c.remarks || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Doctor References */}
      <Card id="visit-section-doctor_references" className="p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <Stethoscope size={16} className="text-brand-600" />
          Doctor References ({visit.doctor_references.length})
        </div>
        {visit.doctor_references.length === 0 ? (
          <p className="text-xs text-slate-500">No doctor references recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b bg-slate-50 text-slate-600">
                  <th className="px-2.5 py-2">Doctor</th>
                  <th className="px-2.5 py-2">Relationship</th>
                  <th className="px-2.5 py-2">Retailer Feedback</th>
                  <th className="px-2.5 py-2">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {visit.doctor_references.map((d, idx) => (
                  <tr key={d.id ?? idx} className="border-b last:border-0">
                    <td className="px-2.5 py-2 font-semibold text-slate-900">{d.doctor_id || "-"}</td>
                    <td className="px-2.5 py-2">{d.relationship_type || "-"}</td>
                    <td className="px-2.5 py-2">{d.retailer_feedback || "-"}</td>
                    <td className="px-2.5 py-2 text-slate-600">{d.remarks || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Prescription Observation */}
      <Card id="visit-section-prescription_observation" className="p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <Pill size={16} className="text-brand-600" />
          Prescription Observation ({visit.prescriptions.length})
        </div>
        {rxFields.length > 0 && (
          <div className="mb-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {rxFields.map((f) => (
              <div key={f.id}>
                <div className="text-[11px] font-semibold uppercase text-slate-400">{f.label}</div>
                <div className="font-medium text-slate-800">{String(customValues[f.field_key] ?? "-")}</div>
              </div>
            ))}
          </div>
        )}
        {visit.prescriptions.length === 0 ? (
          <p className="text-xs text-slate-500">No prescription observation rows recorded.</p>
        ) : (
          <div className="space-y-2">
            {visit.prescriptions.map((rx, idx) => (
              <div key={rx.id ?? idx} className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs">
                <div className="font-semibold text-slate-800">Rx Entry #{idx + 1}</div>
                {rx.custom_values && (
                  <div className="mt-1 flex flex-wrap gap-3 text-slate-600">
                    {Object.entries(rx.custom_values).map(([k, v]) => (
                      <span key={k}><strong>{formatFieldLabel(k)}:</strong> {String(v ?? "-")}</span>
                    ))}
                  </div>
                )}
                {rx.remarks && <div className="mt-1 text-slate-600">Notes: {rx.remarks}</div>}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Master Requests (New Doctor / New Retailer / Doctor Location / Retailer Location) */}
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ClipboardList size={16} className="text-brand-600" />
            Master Requests by {mrName} ({relatedRequests.length})
          </div>
          <Link
            href={isAdminOrManager ? "/admin/master-requests" : "/master-requests"}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline print:hidden"
          >
            Open Master {isAdminOrManager ? "Approvals" : "Requests"} <ExternalLink size={12} />
          </Link>
        </div>
        {masterRequestsQ.isLoading ? (
          <p className="text-xs text-slate-500">Loading master requests...</p>
        ) : relatedRequests.length === 0 ? (
          <p className="text-xs text-slate-500">No new doctor, retailer, or location master requests submitted by this MR.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b bg-slate-50 text-slate-600">
                  <th className="px-2.5 py-2">Request No</th>
                  <th className="px-2.5 py-2">Type</th>
                  <th className="px-2.5 py-2">Requested Name / Details</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-2.5 py-2">Created</th>
                </tr>
              </thead>
              <tbody>
                {relatedRequests.map((req) => {
                  const reqNo = `MR-${req.id.slice(0, 8).toUpperCase()}`;
                  const mType = req.master_type ?? "";
                  const mStatus = req.status ?? "submitted";
                  const displayName = req.requested_name || reqNo;
                  return (
                    <tr key={req.id} className="border-b last:border-0">
                      <td className="px-2.5 py-2 font-mono font-semibold text-slate-900">{reqNo}</td>
                      <td className="px-2.5 py-2">{TYPE_LABELS[mType] ?? formatFieldLabel(mType)}</td>
                      <td className="px-2.5 py-2 font-medium text-slate-800">{displayName}</td>
                      <td className="px-2.5 py-2">
                        <Badge tone={statusTone(mStatus)}>{mStatus.replaceAll("_", " ")}</Badge>
                      </td>
                      <td className="px-2.5 py-2 text-slate-500">{new Date(req.created_at).toLocaleDateString("en-GB")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Visit Outcome */}
      <Card id="visit-section-visit_outcome" className="p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <CheckCircle2 size={16} className="text-emerald-600" />
          Visit Outcome
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {outcomeFields
            .filter((f) => f.field_key !== "remarks")
            .map((f) => (
              <div key={f.id}>
                <div className="text-[11px] font-semibold uppercase text-slate-400">{f.label}</div>
                <div className="font-medium text-slate-800">{String(customValues[f.field_key] ?? "-")}</div>
              </div>
            ))}
          <div className="sm:col-span-2 lg:col-span-3">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Remarks / Summary</div>
            <div className="mt-0.5 font-medium text-slate-800">{visit.remarks || "-"}</div>
          </div>
        </div>
      </Card>

      {/* Attachments */}
      {template.attachments_enabled && (
        <Card id="visit-section-attachments" className="p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText size={16} className="text-brand-600" />
            Attachments
          </div>
          <p className="text-xs text-slate-500">Attachments are managed via visit files when enabled.</p>
        </Card>
      )}
    </div>
  );
}
