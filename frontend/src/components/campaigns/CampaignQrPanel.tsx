"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, ExternalLink, QrCode, Search, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, getToken, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";

type CampaignOption = { id: string; title: string; product_id?: string | null; status: string };
type DoctorOption = { id: string; name: string };
type ProductOption = { id: string; name: string };

type DoctorQrRow = {
  id: string;
  campaign_id: string;
  campaign_title: string;
  product_id?: string | null;
  product_name?: string | null;
  doctor_id?: string | null;
  doctor_name?: string | null;
  mr_name?: string | null;
  qr_token: string;
  scan_count: number;
  leads_count: number;
  is_active: boolean;
  created_at: string;
};

type PatientLeadRow = {
  id: string;
  campaign_id: string;
  campaign_title?: string | null;
  product_name?: string | null;
  doctor_name?: string | null;
  mr_name?: string | null;
  patient_name: string;
  phone: string;
  submitted_at: string;
};

export function CampaignQrPanel() {
  const qc = useQueryClient();
  const [campaignId, setCampaignId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [productId, setProductId] = useState("");
  const [activeQr, setActiveQr] = useState<DoctorQrRow | null>(null);
  const [leadSearch, setLeadSearch] = useState("");

  const campaignsQ = useQuery({
    queryKey: ["campaigns", "qr-panel"],
    queryFn: () => api<CampaignOption[]>("/campaigns/available"),
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const dId = new URLSearchParams(window.location.search).get("doctor_id");
    if (dId) setDoctorId(dId);
  }, []);

  const doctorsQ = useQuery({
    queryKey: ["doctors", "qr-panel"],
    queryFn: () => api<Page<DoctorOption>>(pageUrl("/doctors", { size: 200 })),
  });
  const productsQ = useQuery({
    queryKey: ["products", "qr-panel"],
    queryFn: () => api<Page<ProductOption>>(pageUrl("/products", { size: 200 })),
  });
  const qrsQ = useQuery({
    queryKey: ["campaign-doctor-qrs"],
    queryFn: () => api<DoctorQrRow[]>("/campaigns/doctor-qrs"),
  });
  const leadsQ = useQuery({
    queryKey: ["campaign-patient-leads", leadSearch],
    queryFn: () => api<PatientLeadRow[]>(pageUrl("/campaigns/patient-leads", { search: leadSearch || undefined })),
  });

  const generateQr = useMutation({
    mutationFn: () =>
      api<DoctorQrRow>(`/campaigns/${campaignId}/doctor-qr`, {
        method: "POST",
        body: JSON.stringify({
          doctor_id: doctorId || null,
          product_id: productId || null,
        }),
      }),
    onSuccess: (res) => {
      setActiveQr(res);
      qc.invalidateQueries({ queryKey: ["campaign-doctor-qrs"] });
      toast({ title: "Campaign QR ready", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const deleteQr = useMutation({
    mutationFn: (qrId: string) => api(`/campaigns/doctor-qrs/${qrId}`, { method: "DELETE" }),
    onSuccess: (_res, qrId) => {
      if (activeQr?.id === qrId) setActiveQr(null);
      qc.invalidateQueries({ queryKey: ["campaign-doctor-qrs"] });
      qc.invalidateQueries({ queryKey: ["campaign-patient-leads"] });
      toast({ title: "QR deleted", tone: "success" });
    },
    onError: (e) => toast({ title: "Delete failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const origin = typeof window !== "undefined" ? window.location.origin : "https://rcpa-navy.vercel.app";
  const scanUrl = activeQr ? `${origin}/scan/${activeQr.qr_token}` : "";

  async function downloadCsv() {
    const token = getToken();
    const res = await fetch(`/api/campaigns/patient-leads/export.csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      toast({ title: "Export failed", tone: "error" });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "campaign-patient-leads.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
            <QrCode size={17} className="text-brand-600" /> Generate Campaign QR
          </h2>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Select Medicine Campaign *</label>
              <select
                value={campaignId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setCampaignId(cid);
                  const found = (campaignsQ.data ?? []).find((c) => c.id === cid);
                  if (found?.product_id) setProductId(found.product_id);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Choose campaign...</option>
                {(campaignsQ.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Medicine / Product (Optional Override)</label>
              <select value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="">Use campaign medicine...</option>
                {(productsQ.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Select Doctor (Optional)</label>
              <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="">All / Campaign-level QR...</option>
                {(doctorsQ.data?.items ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <Button
              className="w-full"
              disabled={!campaignId || generateQr.isPending}
              onClick={() => generateQr.mutate()}
            >
              {generateQr.isPending ? "Generating..." : "Generate / Show QR Code"}
            </Button>
          </div>

          {activeQr ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
              <p className="text-sm font-semibold text-slate-900">{activeQr.doctor_name || activeQr.campaign_title}</p>
              <p className="text-xs text-slate-600">
                {activeQr.campaign_title} {activeQr.product_name ? `• ${activeQr.product_name}` : ""}
              </p>
              <div className="my-3 inline-block rounded-xl bg-white p-3 shadow-sm">
                <QRCodeSVG value={scanUrl} size={170} />
              </div>
              <p className="break-all font-mono text-[11px] text-slate-500">{scanUrl}</p>
              <div className="mt-3 flex justify-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(scanUrl);
                    toast({ title: "QR link copied", tone: "success" });
                  }}
                >
                  <Copy size={14} /> Copy Link
                </Button>
                <a href={scanUrl} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="secondary">
                    <ExternalLink size={14} /> Open Patient Form
                  </Button>
                </a>
              </div>
            </div>
          ) : null}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Generated Campaign QRs ({qrsQ.data?.length ?? 0})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Doctor</th>
                  <th className="py-2 pr-3">Campaign / Medicine</th>
                  <th className="py-2 pr-3">MR</th>
                  <th className="py-2 pr-3">Patients</th>
                  <th className="py-2">QR</th>
                </tr>
              </thead>
              <tbody>
                {(qrsQ.data ?? []).map((qr) => (
                  <tr key={qr.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{qr.doctor_name || "Campaign-level"}</td>
                    <td className="py-2 pr-3">
                      <div>{qr.campaign_title}</div>
                      {qr.product_name ? <div className="text-xs text-slate-500">{qr.product_name}</div> : null}
                    </td>
                    <td className="py-2 pr-3 text-xs text-slate-600">{qr.mr_name || "-"}</td>
                    <td className="py-2 pr-3 font-semibold">{qr.leads_count}</td>
                    <td className="py-2">
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setActiveQr(qr)}>View QR</Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={deleteQr.isPending}
                          onClick={() => deleteQr.mutate(qr.id)}
                          aria-label="Delete QR"
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(qrsQ.data ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-500">No Campaign QRs generated yet.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Users size={17} className="text-brand-600" /> Patient Details ({leadsQ.data?.length ?? 0})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                value={leadSearch}
                onChange={(e) => setLeadSearch(e.target.value)}
                placeholder="Search patient, phone, doctor..."
                className="w-64 rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-sm"
              />
            </div>
            <Button variant="secondary" size="sm" onClick={() => void downloadCsv()}>
              <Download size={14} /> Export CSV
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Patient Name</th>
                <th className="py-2 pr-3">Phone</th>
                <th className="py-2 pr-3">Medicine</th>
                <th className="py-2 pr-3">Campaign</th>
                <th className="py-2 pr-3">Doctor</th>
                <th className="py-2 pr-3">MR</th>
                <th className="py-2">Submitted At</th>
              </tr>
            </thead>
            <tbody>
              {(leadsQ.data ?? []).map((lead) => (
                <tr key={lead.id} className="border-b last:border-0">
                  <td className="py-2 pr-3 font-medium">{lead.patient_name}</td>
                  <td className="py-2 pr-3 font-mono">{lead.phone}</td>
                  <td className="py-2 pr-3">{lead.product_name || "-"}</td>
                  <td className="py-2 pr-3">{lead.campaign_title || "-"}</td>
                  <td className="py-2 pr-3">{lead.doctor_name || "-"}</td>
                  <td className="py-2 pr-3 text-xs text-slate-600">{lead.mr_name || "-"}</td>
                  <td className="py-2 text-xs text-slate-500">{new Date(lead.submitted_at).toLocaleString("en-IN")}</td>
                </tr>
              ))}
              {(leadsQ.data ?? []).length === 0 ? (
                <tr><td colSpan={7} className="py-6 text-center text-slate-500">No patient submissions yet.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
