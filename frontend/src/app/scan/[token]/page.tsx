"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Phone, User } from "lucide-react";

type PublicQrInfo = {
  qr_token: string;
  company_name: string;
  company_logo_url?: string | null;
  campaign_title: string;
  campaign_body?: string | null;
  product_name?: string | null;
  doctor_name?: string | null;
  is_active: boolean;
};

export default function PublicCampaignScanPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token || "").toUpperCase();

  const [info, setInfo] = useState<PublicQrInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [patientName, setPatientName] = useState("");
  const [phone, setPhone] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetch(`/api/public/scan/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.detail || "Invalid or expired QR code");
        }
        return res.json();
      })
      .then((data: PublicQrInfo) => {
        setInfo(data);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load QR details");
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!patientName.trim() || !phone.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/scan/${encodeURIComponent(token)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: patientName.trim(),
          phone: phone.trim(),
          doctor_name: doctorName.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Submission failed");
      }
      setSubmittedMsg(data.message || "Thank you for registering with the Doremax Patient Benefit Program. Your details have been successfully submitted.");
      setPatientName("");
      setPhone("");
      setDoctorName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading campaign details...</p>
        ) : error && !info ? (
          <div className="py-8 text-center">
            <p className="text-base font-semibold text-red-600">{error}</p>
            <p className="mt-1 text-xs text-slate-500">Please check the QR code and try again.</p>
          </div>
        ) : info ? (
          <>
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              {info.company_logo_url ? (
                <img src={info.company_logo_url} alt={info.company_name} className="h-10 w-10 rounded-lg object-contain border border-slate-100" />
              ) : null}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{info.company_name}</p>
                <h1 className="text-lg font-semibold text-slate-900">{info.campaign_title}</h1>
              </div>
            </div>

            <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-sm">
              {info.product_name ? (
                <p className="text-xs text-slate-600">
                  Medicine / Product: <strong className="font-semibold text-slate-800">{info.product_name}</strong>
                </p>
              ) : null}
              {info.campaign_body ? <p className="text-xs text-slate-500">{info.campaign_body}</p> : null}
            </div>

            {submittedMsg ? (
              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <CheckCircle2 size={32} className="mx-auto text-emerald-600" />
                <p className="mt-2 text-sm font-semibold text-emerald-900">{submittedMsg}</p>
                <button
                  type="button"
                  onClick={() => setSubmittedMsg(null)}
                  className="mt-4 text-xs font-medium text-emerald-700 underline"
                >
                  Submit another entry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div className="mt-6 space-y-3">
                  <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                    {info.company_logo_url ? (
                      <img src={info.company_logo_url} alt={info.company_name} className="h-10 w-10 rounded-lg object-contain border border-slate-100" />
                    ) : null}
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{info.company_name}</p>
                      <h1 className="text-lg font-semibold text-slate-900">{info.campaign_title}</h1>
                      <p className="text-sm text-slate-500">{info.campaign_body || ""}</p>
                    </div>
                  </div>

                  {/* Tagline/description below header */}
                  {info.campaign_body ? (
                    <p className="text-sm text-slate-500 mb-4">{info.campaign_body}</p>
                  ) : null}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Patient Name *</label>
                    <div className="relative">
                      <User size={15} className="absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        placeholder="Enter your full name"
                        className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Phone Number *</label>
                    <div className="relative">
                      <Phone size={15} className="absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {info.doctor_name ? (
                    <p className="text-xs text-slate-600 mb-3">
                      Doctor's Name: <strong className="font-semibold text-slate-800">{info.doctor_name}</strong>
                    </p>
                  ) : null}
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Doctor's Name</label>
                    <div className="relative">
                      <User size={15} className="absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        value={doctorName}
                        onChange={(e) => setDoctorName(e.target.value)}
                        placeholder="Enter doctor's name (optional)"
                        className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  {error ? <p className="text-xs font-medium text-red-600">{error}</p> : null}
                  <button
                    type="submit"
                    disabled={submitting || !info.is_active}
                    className="w-full rounded-lg bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    {submitting ? "Submitting..." : "Submit"}
                  </button>
                </div>
              </form>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}