"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, ExternalLink, Palette, QrCode, Search, Trash2, UserCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, getToken, pageUrl } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import type { Page } from "@/types/master";

type CampaignOption = { id: string; title: string; product_id?: string | null; status: string };

type FormConfig = {
  header_title?: string;
  program_badge?: string;
  tagline?: string;
  form_heading?: string;
  form_subheading?: string;
  theme_color?: string;
  privacy_note?: string;
  tnc_text?: string;
  footer_brand?: string;
  footer_tagline?: string;
  success_message?: string;
};

type CampaignQrRow = {
  id: string;
  campaign_id: string;
  campaign_title: string;
  product_id?: string | null;
  product_name?: string | null;
  qr_token: string;
  scan_count: number;
  leads_count: number;
  is_active: boolean;
  form_config?: FormConfig;
  created_at: string;
};

type PatientLeadRow = {
  id: string;
  campaign_id: string;
  campaign_title?: string | null;
  product_name?: string | null;
  doctor_name?: string | null;
  patient_name: string;
  phone: string;
  submitted_at: string;
};

type DoctorAssignmentRow = {
  user_id: string;
  user_name: string;
  role_code?: string | null;
  doctor_ids: string[];
  doctor_names: string[];
};

type DoctorOption = { id: string; name: string };

const DEFAULT_FORM_CONFIG: Required<FormConfig> = {
  header_title: "DOREMAX",
  program_badge: "Patient Benefit Program",
  tagline: "A Gesture of Care for Patients",
  form_heading: "Patient Registration",
  form_subheading: "Please enter the following details.",
  theme_color: "#115730",
  privacy_note: "Your informations are private and will be used only for Patient Benefit Program.",
  tnc_text: "T&C apply.",
  footer_brand: "ASSENTUS BIOGENICS",
  footer_tagline: "Care • Commitment • Compassion",
  success_message: "Thank you for registering with the Doremax Patient Benefit Program. Your details have been successfully submitted.",
};

export function CampaignQrPanel() {
  const qc = useQueryClient();
  const userRole = (useAuthStore((s) => s.user)?.role || "").toLowerCase();
  const canAssignDoctors = userRole === "admin" || userRole === "super_admin" || userRole === "manager";
  const [campaignId, setCampaignId] = useState("");
  const [activeQr, setActiveQr] = useState<CampaignQrRow | null>(null);
  const [customizingQr, setCustomizingQr] = useState<CampaignQrRow | null>(null);
  const [formDraft, setFormDraft] = useState<Required<FormConfig>>(DEFAULT_FORM_CONFIG);
  const [leadSearch, setLeadSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [assignedDocIds, setAssignedDocIds] = useState<string[]>([]);

  const campaignsQ = useQuery({
    queryKey: ["campaigns", "qr-panel"],
    queryFn: () => api<CampaignOption[]>("/campaigns/available"),
  });
  const qrsQ = useQuery({
    queryKey: ["campaign-doctor-qrs"],
    queryFn: () => api<CampaignQrRow[]>("/campaigns/doctor-qrs"),
  });
  const leadsQ = useQuery({
    queryKey: ["campaign-patient-leads", leadSearch],
    queryFn: () => api<PatientLeadRow[]>(pageUrl("/campaigns/patient-leads", { search: leadSearch || undefined })),
  });
  const doctorsQ = useQuery({
    queryKey: ["doctors", "qr-assign"],
    queryFn: () => api<Page<DoctorOption>>(pageUrl("/doctors", { size: 300 })),
    enabled: canAssignDoctors,
  });
  const assignmentsQ = useQuery({
    queryKey: ["campaign-doctor-assignments"],
    queryFn: () => api<DoctorAssignmentRow[]>("/campaigns/doctor-assignments"),
    enabled: canAssignDoctors,
  });

  const saveDoctorAssignments = useMutation({
    mutationFn: () =>
      api<DoctorAssignmentRow>(`/campaigns/doctor-assignments/${selectedUserId}`, {
        method: "PUT",
        body: JSON.stringify({ doctor_ids: assignedDocIds }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["campaign-doctor-assignments"] });
      qc.invalidateQueries({ queryKey: ["campaign-patient-leads"] });
      toast({ title: `Assigned ${res.doctor_ids.length} doctor(s) to ${res.user_name}`, tone: "success" });
    },
    onError: (e) => toast({ title: "Assignment failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const generateQr = useMutation({
    mutationFn: () =>
      api<CampaignQrRow>(`/campaigns/${campaignId}/doctor-qr`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: (res) => {
      setActiveQr(res);
      qc.invalidateQueries({ queryKey: ["campaign-doctor-qrs"] });
      toast({ title: "Campaign QR ready", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const saveFormDesign = useMutation({
    mutationFn: () =>
      api<CampaignQrRow>(`/campaigns/doctor-qrs/${customizingQr!.id}/form-config`, {
        method: "PATCH",
        body: JSON.stringify({ form_config: formDraft }),
      }),
    onSuccess: (res) => {
      setCustomizingQr(res);
      if (activeQr?.id === res.id) setActiveQr(res);
      qc.invalidateQueries({ queryKey: ["campaign-doctor-qrs"] });
      toast({ title: "Patient Form design saved", tone: "success" });
    },
    onError: (e) => toast({ title: "Save failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const deleteQr = useMutation({
    mutationFn: (qrId: string) => api(`/campaigns/doctor-qrs/${qrId}`, { method: "DELETE" }),
    onSuccess: (_res, qrId) => {
      if (activeQr?.id === qrId) setActiveQr(null);
      if (customizingQr?.id === qrId) setCustomizingQr(null);
      qc.invalidateQueries({ queryKey: ["campaign-doctor-qrs"] });
      qc.invalidateQueries({ queryKey: ["campaign-patient-leads"] });
      toast({ title: "QR deleted", tone: "success" });
    },
    onError: (e) => toast({ title: "Delete failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const deleteLead = useMutation({
    mutationFn: (leadId: string) => api(`/campaigns/patient-leads/${leadId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["campaign-patient-leads"] });
      qc.invalidateQueries({ queryKey: ["campaign-doctor-qrs"] });
      toast({ title: "Patient record deleted", tone: "success" });
    },
    onError: (e) => toast({ title: "Delete failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  function openCustomizer(qr: CampaignQrRow) {
    const existing = qr.form_config || {};
    const defaultTitle = (qr.product_name || qr.campaign_title || "DOREMAX").toUpperCase();
    setFormDraft({
      ...DEFAULT_FORM_CONFIG,
      header_title: existing.header_title || defaultTitle,
      program_badge: existing.program_badge || DEFAULT_FORM_CONFIG.program_badge,
      tagline: existing.tagline || DEFAULT_FORM_CONFIG.tagline,
      form_heading: existing.form_heading || DEFAULT_FORM_CONFIG.form_heading,
      form_subheading: existing.form_subheading || DEFAULT_FORM_CONFIG.form_subheading,
      theme_color: existing.theme_color || DEFAULT_FORM_CONFIG.theme_color,
      privacy_note: existing.privacy_note || DEFAULT_FORM_CONFIG.privacy_note,
      tnc_text: existing.tnc_text || DEFAULT_FORM_CONFIG.tnc_text,
      footer_brand: existing.footer_brand || DEFAULT_FORM_CONFIG.footer_brand,
      footer_tagline: existing.footer_tagline || DEFAULT_FORM_CONFIG.footer_tagline,
      success_message:
        existing.success_message ||
        `Thank you for registering with the ${qr.product_name || qr.campaign_title || "Doremax"} Patient Benefit Program. Your details have been successfully submitted.`,
    });
    setCustomizingQr(qr);
  }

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
      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
            <QrCode size={17} className="text-brand-600" /> Generate Campaign QR
          </h2>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Select Campaign *</label>
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Choose campaign...</option>
                {(campaignsQ.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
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
              <p className="text-sm font-semibold text-slate-900">{activeQr.campaign_title}</p>
              <div className="my-3 inline-block rounded-xl bg-white p-3 shadow-sm">
                <QRCodeSVG value={scanUrl} size={170} />
              </div>
              <p className="break-all font-mono text-[11px] text-slate-500">{scanUrl}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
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
                <Button size="sm" variant="secondary" onClick={() => openCustomizer(activeQr)}>
                  <Palette size={14} /> Customize Form
                </Button>
                <a href={`${scanUrl}?test=true`} target="_blank" rel="noreferrer">
                  <Button size="sm">
                    <ExternalLink size={14} /> Test Patient Form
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
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(qrsQ.data ?? []).map((qr) => (
                  <tr key={qr.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{qr.campaign_title}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{qr.qr_token}</td>
                    <td className="py-2 pr-3 font-semibold">{qr.leads_count}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setActiveQr(qr)}>View QR</Button>
                        <Button size="sm" variant="secondary" onClick={() => openCustomizer(qr)}>
                          <Palette size={13} /> Customize Form
                        </Button>
                        <a href={`${origin}/scan/${qr.qr_token}?test=true`} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="secondary">
                            <ExternalLink size={13} /> Test Form
                          </Button>
                        </a>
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
                  <tr><td colSpan={4} className="py-6 text-center text-slate-500">No Campaign QRs generated yet.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {customizingQr ? (
        <Card className="border-brand-200 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Palette size={17} className="text-brand-600" /> Customize Patient Form — {customizingQr.campaign_title}
              </h2>
              <p className="text-xs text-slate-500">Configure header, program badge, tagline, theme color, footer &amp; confirmation message shown when patients scan this QR.</p>
            </div>
            <div className="flex items-center gap-2">
              <a href={`${origin}/scan/${customizingQr.qr_token}?test=true`} target="_blank" rel="noreferrer">
                <Button size="sm" variant="secondary">
                  <ExternalLink size={14} /> Test Patient Form
                </Button>
              </a>
              <Button size="sm" variant="secondary" onClick={() => setCustomizingQr(null)}>Close</Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600">
              Header Title
              <input value={formDraft.header_title} onChange={(e) => setFormDraft({ ...formDraft, header_title: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Program Badge
              <input value={formDraft.program_badge} onChange={(e) => setFormDraft({ ...formDraft, program_badge: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Tagline
              <input value={formDraft.tagline} onChange={(e) => setFormDraft({ ...formDraft, tagline: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Form Heading
              <input value={formDraft.form_heading} onChange={(e) => setFormDraft({ ...formDraft, form_heading: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Form Subheading
              <input value={formDraft.form_subheading} onChange={(e) => setFormDraft({ ...formDraft, form_subheading: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Theme Color
              <div className="mt-1 flex items-center gap-2">
                <input type="color" value={formDraft.theme_color} onChange={(e) => setFormDraft({ ...formDraft, theme_color: e.target.value })} className="h-9 w-12 rounded border p-0.5" />
                <input value={formDraft.theme_color} onChange={(e) => setFormDraft({ ...formDraft, theme_color: e.target.value })} className="w-full rounded-lg border px-3 py-1.5 font-mono text-sm font-normal" />
              </div>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Footer Brand
              <input value={formDraft.footer_brand} onChange={(e) => setFormDraft({ ...formDraft, footer_brand: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Footer Tagline
              <input value={formDraft.footer_tagline} onChange={(e) => setFormDraft({ ...formDraft, footer_tagline: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              T&amp;C Badge
              <input value={formDraft.tnc_text} onChange={(e) => setFormDraft({ ...formDraft, tnc_text: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">
              Privacy Note
              <input value={formDraft.privacy_note} onChange={(e) => setFormDraft({ ...formDraft, privacy_note: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">
              Submission Success Message
              <input value={formDraft.success_message} onChange={(e) => setFormDraft({ ...formDraft, success_message: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm font-normal" />
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button disabled={saveFormDesign.isPending} onClick={() => saveFormDesign.mutate()}>
              {saveFormDesign.isPending ? "Saving..." : "Save Patient Form Design"}
            </Button>
          </div>
        </Card>
      ) : null}

      {canAssignDoctors ? (
        <Card className="p-5">
          <div className="mb-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <UserCheck size={17} className="text-brand-600" /> Assign Doctors to MR / ABM / Manager (Patient Lead Access)
            </h2>
            <p className="text-xs text-slate-500">
              Each MR, ABM, or Manager will only see patient leads for their assigned doctors (managers also see their team&apos;s assigned doctors). Admins see all leads.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
            <div>
              <label className="text-xs font-semibold text-slate-600">Select Employee (MR / ABM / Manager)</label>
              <select
                value={selectedUserId}
                onChange={(e) => {
                  const uid = e.target.value;
                  setSelectedUserId(uid);
                  const existing = (assignmentsQ.data ?? []).find((a) => a.user_id === uid);
                  setAssignedDocIds(existing?.doctor_ids ?? []);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Choose employee...</option>
                {(assignmentsQ.data ?? []).map((a) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.user_name} ({a.doctor_ids.length} doctors)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-600">Select Doctors ({assignedDocIds.length} selected)</span>
              <div className="mt-1.5 flex max-h-36 flex-wrap gap-2 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
                {(doctorsQ.data?.items ?? []).map((d) => {
                  const checked = assignedDocIds.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                        checked ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!selectedUserId}
                        onChange={() =>
                          setAssignedDocIds((prev) =>
                            prev.includes(d.id) ? prev.filter((id) => id !== d.id) : [...prev, d.id]
                          )
                        }
                        className="h-3.5 w-3.5 accent-brand-600"
                      />
                      {d.name}
                    </label>
                  );
                })}
                {(doctorsQ.data?.items ?? []).length === 0 ? (
                  <span className="text-xs text-slate-400">No doctors found.</span>
                ) : null}
              </div>
              <div className="mt-3 flex justify-end">
                <Button
                  size="sm"
                  disabled={!selectedUserId || saveDoctorAssignments.isPending}
                  onClick={() => saveDoctorAssignments.mutate()}
                >
                  {saveDoctorAssignments.isPending ? "Saving..." : "Save Doctor Assignment"}
                </Button>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Users size={17} className="text-brand-600" /> Patient Details ({leadsQ.data?.length ?? 0})
            </h2>
            {!canAssignDoctors ? (
              <p className="text-xs text-slate-500">Showing patient leads for your assigned doctors only.</p>
            ) : null}
          </div>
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
                <th className="py-2 pr-3">Doctor&apos;s Name</th>
                <th className="py-2 pr-3">Campaign</th>
                <th className="py-2 pr-3">Submitted At</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {(leadsQ.data ?? []).map((lead) => (
                <tr key={lead.id} className="border-b last:border-0">
                  <td className="py-2 pr-3 font-medium">{lead.patient_name}</td>
                  <td className="py-2 pr-3 font-mono">{lead.phone}</td>
                  <td className="py-2 pr-3">{lead.doctor_name || "-"}</td>
                  <td className="py-2 pr-3">{lead.campaign_title || "-"}</td>
                  <td className="py-2 pr-3 text-xs text-slate-500">{new Date(lead.submitted_at).toLocaleString("en-IN")}</td>
                  <td className="py-2">
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={deleteLead.isPending}
                      onClick={() => deleteLead.mutate(lead.id)}
                      aria-label="Delete Patient Lead"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </td>
                </tr>
              ))}
              {(leadsQ.data ?? []).length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-slate-500">No patient submissions yet.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
