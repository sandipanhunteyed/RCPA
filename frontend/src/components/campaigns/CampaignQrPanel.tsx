"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, ExternalLink, QrCode, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, getToken, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";

type CampaignOption = { id: string; title: string; product_id?: string | null; status: string };
type ProductOption = { id: string; name: string };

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
  const [productId, setProductId] = useState("");
  const [activeQr, setActiveQr] = useState<string | null>(null);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [leadSearch, setLeadSearch] = useState("");

  const campaignsQ = useQuery({
    queryKey: ["campaigns", "qr-panel"],
    queryFn: () => api<CampaignOption[]>("/campaigns/available"),
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
  }, []);
  const productsQ = useQuery({
    queryKey: ["products", "qr-panel"],
    queryFn: () => api<Page<ProductOption>>(pageUrl("/products", { size: 200 })),
  });
  const qrsQ = useQuery({
    queryKey: ["campaign-qrs"],
    queryFn: () => api<{qr_token: string; campaign_title: string; product_name?: string | null}[]>("/campaigns/qrs"),
  });
  const leadsQ = useQuery({
    queryKey: ["campaign-patient-leads", leadSearch],
    queryFn: () => api<PatientLeadRow[]>(pageUrl("/campaigns/patient-leads", { search: leadSearch || undefined })),
  });

  const generateQr = useMutation({
    mutationFn: async () => {
      setIsGeneratingQr(true);
      const res = await api<{qr_token: string}>(`/campaigns/${campaignId}/qr`, {
        method: "POST",
      });
      setIsGeneratingQr(false);
      return res;
    },
    onSuccess: (res) => {
      setActiveQr(res.qr_token);
      qc.invalidateQueries({ queryKey: ["campaign-qrs"] });
      toast({ title: "Campaign QR ready", tone: "success" });
    },
    onError: (e) => {
      setIsGeneratingQr(false);
      toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" });
    },
  });

  const origin = typeof window !== "undefined" ? window.location.origin : "https://rcpa-navy.vercel.app";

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
              <p className="text-xs font-semibold text-slate-600">Campaign QR Code</p>
              <Button
                className="w-full"
                disabled={!campaignId || isGeneratingQr || generateQr.isPending}
                onClick={() => generateQr.mutate()}
              >
                {generateQr.isPending ? "Generating..." : "Generate / Show QR Code"}
              </Button>
            </div>
          </div>

          {activeQr ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
              <p className="text-sm font-semibold text-slate-900">Campaign QR Code</p>
              <p className="text-xs text-slate-600 mb-3">Scan this code to collect patient leads</p>
              <div className="my-3 inline-block rounded-xl bg-white p-3 shadow-sm">
                <QRCodeSVG value={`${origin}/scan/${activeQr}`} size={170} />
              </div>
              <p className="break-all font-mono text-[11px] text-slate-500">{`${origin}/scan/${activeQr}`}</p>
              <div className="mt-3 flex justify-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${origin}/scan/${activeQr}`);
                    toast({ title: "QR link copied", tone: "success" });
                  }}
                >
                  <Copy size={14} /> Copy Link
                </Button>
                <a href={`${origin}/scan/${activeQr}`} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="secondary">
                    <ExternalLink size={14} /> Open Patient Form
                  </Button>
                </a>
              </div>
            </div>
          ) : null}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Campaign QRs ({qrsQ.data?.length ?? 0})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Campaign</th>
                  <th className="py-2 pr-3">QR Token</th>
                  <th className="py-2 pr-3">Patients</th>
                  <th className="py-2">QR</th>
                </tr>
              </thead>
              <tbody>
                {(qrsQ.data ?? []).map((qr) => (
                  <tr key={qr.qr_token} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{qr.campaign_title}</td>
                    <td className="py-2 pr-3 text-xs font-mono">{qr.qr_token}</td>
                    <td className="py-2 pr-3 font-semibold">0</td>
                    <td className="py-2">
                      <Button size="sm" variant="secondary" onClick={() => setActiveQr(qr.qr_token)}>View QR</Button>
                    </td>
                  </tr>
                ))}
                {(qrsQ.data ?? []).length === 0 ? (
                  <tr><td colSpan={4} className="py-6 text-center text-slate-500">No campaign QRs generated yet.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}