"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";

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

type PublicQrInfo = {
  qr_token: string;
  company_name: string;
  company_logo_url?: string | null;
  campaign_title: string;
  campaign_body?: string | null;
  product_name?: string | null;
  product_names?: string[];
  doctor_name?: string | null;
  is_active: boolean;
  form_config?: FormConfig;
};

export default function PublicCampaignScanPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token || "").toUpperCase();

  const [info, setInfo] = useState<PublicQrInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [doctorName, setDoctorName] = useState("");
  const [patientName, setPatientName] = useState("");
  const [phone, setPhone] = useState("");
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
        if (data.doctor_name) setDoctorName(data.doctor_name);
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
      setSubmittedMsg(
        data.message ||
          `Thank you for registering with the ${info?.product_name || info?.campaign_title || "Doremax"} Patient Benefit Program. Your details have been successfully submitted.`
      );
      setPatientName("");
      setPhone("");
      if (!info?.doctor_name) setDoctorName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  const cfg = info?.form_config || {};
  const themeColor = cfg.theme_color || "#115730";
  const headerTitle = (cfg.header_title || info?.product_names?.join(" • ") || info?.product_name || info?.campaign_title || "DOREMAX").toUpperCase();
  const programBadge = cfg.program_badge || "Patient Benefit Program";
  const tagline = cfg.tagline || info?.campaign_body || "A Gesture of Care for Patients";
  const formHeading = cfg.form_heading || "Patient Registration";
  const formSubheading = cfg.form_subheading || "Please enter the following details.";
  const privacyNote = cfg.privacy_note || "Your informations are private and will be used only for Patient Benefit Program.";
  const tncText = cfg.tnc_text || "T&C apply.";
  const footerBrand = (cfg.footer_brand || `${info?.company_name || "ASSENTUS"} BIOGENICS`).toUpperCase();
  const footerTagline = cfg.footer_tagline || "Care • Commitment • Compassion";

  return (
    <div className="min-h-screen bg-[#f4f7f4] px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-[420px] rounded-2xl border border-slate-200 bg-[#fbfdfb] px-6 py-7 shadow-md">
        {loading ? (
          <p className="py-12 text-center text-sm text-slate-500">Loading registration form...</p>
        ) : error && !info ? (
          <div className="py-8 text-center">
            <p className="text-base font-semibold text-red-600">{error}</p>
            <p className="mt-1 text-xs text-slate-500">Please check the QR code and try again.</p>
          </div>
        ) : info ? (
          <>
            {/* Top Brand Header */}
            <div className="text-center">
              <h1 className="text-4xl font-black tracking-tight" style={{ color: themeColor }}>
                {headerTitle}
              </h1>
              <div
                className="mx-auto mt-2 inline-block rounded-full px-6 py-1.5 text-base font-bold text-white shadow-sm"
                style={{ backgroundColor: themeColor }}
              >
                {programBadge}
              </div>
              <p className="mt-2.5 text-base italic font-medium text-slate-700">{tagline}</p>
            </div>

            <hr className="my-4 border-t" style={{ borderColor: "#9cc4a7" }} />

            {submittedMsg ? (
              <div className="my-6 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-6 text-center">
                <CheckCircle2 size={36} className="mx-auto" style={{ color: themeColor }} />
                <p className="mt-3 text-sm font-semibold leading-relaxed text-emerald-950">{submittedMsg}</p>
                <button
                  type="button"
                  onClick={() => setSubmittedMsg(null)}
                  className="mt-4 text-xs font-semibold underline"
                  style={{ color: themeColor }}
                >
                  Register another patient
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="text-center mb-3">
                  <h2 className="text-2xl font-extrabold" style={{ color: themeColor }}>
                    {formHeading}
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-700">{formSubheading}</p>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-bold text-slate-900">Doctor&apos;s Name</label>
                  <input
                    type="text"
                    required
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    placeholder="Enter doctor's name"
                    className="w-full rounded-lg border border-slate-400 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2"
                    style={{ outlineColor: themeColor }}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-bold text-slate-900">Patient&apos;s Name</label>
                  <input
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="Enter patient's name"
                    className="w-full rounded-lg border border-slate-400 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-bold text-slate-900">Mobile Number</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Enter 10-digit mobile number"
                    className="w-full rounded-lg border border-slate-400 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2"
                  />
                </div>

                {error ? <p className="text-xs font-medium text-red-600">{error}</p> : null}

                <button
                  type="submit"
                  disabled={submitting || !info.is_active}
                  className="mt-2 w-full rounded-xl py-3 text-base font-extrabold tracking-wide text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
                  style={{ backgroundColor: themeColor }}
                >
                  {submitting ? "SUBMITTING..." : "SUBMIT"}
                </button>

                <div className="pt-1 text-center">
                  <p className="text-xs italic leading-snug text-slate-700">{privacyNote}</p>
                  <span
                    className="mt-2 inline-block rounded-full px-4 py-1 text-xs font-bold italic"
                    style={{ backgroundColor: "#e1eedc", color: themeColor }}
                  >
                    {tncText}
                  </span>
                </div>
              </form>
            )}

            <hr className="my-4 border-t" style={{ borderColor: "#9cc4a7" }} />

            {/* Footer Branding */}
            <div className="text-center">
              <p className="text-lg font-black tracking-wide" style={{ color: themeColor }}>
                {footerBrand}
              </p>
              <p className="mt-0.5 text-xs italic text-slate-700">{footerTagline}</p>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
