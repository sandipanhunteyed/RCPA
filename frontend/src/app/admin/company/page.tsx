"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Building2, KeyRound, Shield, Upload, Users, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";

type CompanyRecord = {
  id: string;
  name: string;
  code: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  gst: string | null;
  pan: string | null;
  website: string | null;
  logo_url: string | null;
  brand_tagline: string | null;
  primary_color: string | null;
  subscription_plan?: string;
  subscription_status?: string;
  subscription_start_date?: string | null;
  subscription_expiry_date?: string | null;
  user_limit?: number;
  storage_limit_mb?: number;
  enabled_modules?: string[];
  is_active: boolean;
};

export default function CompanyPage() {
  const qc = useQueryClient();
  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const isSuperAdmin = authUser.data?.role === "super_admin";

  const company = useQuery({
    queryKey: ["company", authUser.data?.company_id],
    queryFn: () => api<CompanyRecord>(`/companies/${authUser.data!.company_id}`),
    enabled: Boolean(authUser.data?.company_id),
  });

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [brandTagline, setBrandTagline] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#2563EB");
  const [logoUrl, setLogoUrl] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [gst, setGst] = useState("");
  const [pan, setPan] = useState("");
  const [website, setWebsite] = useState("");

  useEffect(() => {
    if (company.data) {
      setName(company.data.name);
      setCode(company.data.code ?? "");
      setBrandTagline(company.data.brand_tagline ?? "");
      setPrimaryColor(company.data.primary_color ?? "#2563EB");
      setLogoUrl(company.data.logo_url ?? "");
      setPhone(company.data.phone ?? "");
      setEmail(company.data.email ?? "");
      setAddress(company.data.address ?? "");
      setGst(company.data.gst ?? "");
      setPan(company.data.pan ?? "");
      setWebsite(company.data.website ?? "");
    }
  }, [company.data]);

  const dirty =
    Boolean(company.data) &&
    (name !== company.data!.name ||
      code !== (company.data!.code ?? "") ||
      brandTagline !== (company.data!.brand_tagline ?? "") ||
      primaryColor !== (company.data!.primary_color ?? "#2563EB") ||
      logoUrl !== (company.data!.logo_url ?? "") ||
      phone !== (company.data!.phone ?? "") ||
      email !== (company.data!.email ?? "") ||
      address !== (company.data!.address ?? "") ||
      gst !== (company.data!.gst ?? "") ||
      pan !== (company.data!.pan ?? "") ||
      website !== (company.data!.website ?? ""));

  const save = useMutation({
    mutationFn: () =>
      api<CompanyRecord>(`/companies/${authUser.data!.company_id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim() || null,
          brand_tagline: brandTagline.trim() || null,
          primary_color: primaryColor.trim() || "#2563EB",
          logo_url: logoUrl.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          gst: gst.trim() || null,
          pan: pan.trim() || null,
          website: website.trim() || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["company"] });
      toast({ title: "Company branding & settings saved", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Could not save company details",
        description: error instanceof Error ? error.message : "Please try again.",
        tone: "error",
      }),
  });

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      toast({ title: "Logo too large", description: "Please choose an image under 1 MB.", tone: "error" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setLogoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Configuration</p>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Company &amp; Branding</h2>
          <p className="text-sm text-slate-500">Customize your organization logo, brand color, tagline, and invoice details.</p>
        </div>

        <PageHelp
          purpose="Upload your company logo, customize the sidebar branding, and maintain organization details used on statements and reports."
          workflow={["Upload a logo or paste an image URL", "Set your brand color and tagline", "Save Changes to update the sidebar and print headers"]}
          nextStep="Your custom logo and company name will appear in the sidebar and printable Stock Statements."
        />

        <Card className="p-6">
          {company.isLoading || !company.data ? (
            <p className="text-sm text-slate-500">Loading company details...</p>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
                <div className="flex items-center gap-4">
                  <div
                    className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 text-white shadow-sm"
                    style={{ backgroundColor: primaryColor || "#2563EB" }}
                  >
                    {logoUrl ? (
                      <img src={logoUrl} alt={name || "Company Logo"} className="h-full w-full bg-white object-contain p-1" />
                    ) : (
                      <Building2 size={24} />
                    )}
                  </div>
                  <div>
                    <p className="text-lg font-bold text-slate-900">{name || company.data.name}</p>
                    <p className="text-xs text-slate-500">{brandTagline || "Field survey suite"}</p>
                    <div className="mt-1">
                      <Badge tone={company.data.is_active ? "green" : "slate"}>{company.data.is_active ? "Active" : "Inactive"}</Badge>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-brand-600 bg-white px-3 text-sm font-medium text-brand-600 transition hover:bg-brand-50">
                    <Upload size={16} />
                    <span>Upload Logo</span>
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  {logoUrl && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setLogoUrl("")}>
                      <X size={15} /> Remove Logo
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Company Name</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} required className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Company Code</span>
                  <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Optional short code" className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Brand Tagline</span>
                  <input value={brandTagline} onChange={(e) => setBrandTagline(e.target.value)} placeholder="e.g. Field survey suite" className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Primary Brand Color</span>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColor || "#2563EB"}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-slate-300 p-1"
                    />
                    <input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} placeholder="#2563EB" />
                  </div>
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="text-xs text-slate-500">Logo Image URL (or upload above)</span>
                  <input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://... or uploaded image" className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Phone</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Company phone" className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Email</span>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="contact@company.com" className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Website</span>
                  <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://..." className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">GSTIN</span>
                  <input value={gst} onChange={(e) => setGst(e.target.value)} placeholder="GST Number" className="mt-1" />
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">PAN</span>
                  <input value={pan} onChange={(e) => setPan(e.target.value)} placeholder="PAN Number" className="mt-1" />
                </label>
                <label className="block text-sm sm:col-span-2 lg:col-span-3">
                  <span className="text-xs text-slate-500">Address</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Registered office address" className="mt-1" />
                </label>
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                <Link href="/profile">
                  <Button type="button" variant="secondary"><KeyRound size={15} /> Change My Password</Button>
                </Link>
                <Button type="button" disabled={!dirty || !name.trim() || save.isPending} onClick={() => save.mutate()}>
                  {save.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </div>
          )}
        </Card>

        {company.data && (
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Company Administration &amp; Plan</h3>
                <p className="text-sm text-slate-500">Manage your employees, module-wise roles &amp; permissions, and view your active subscription.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge tone="blue">Plan: {company.data.subscription_plan ?? "standard"}</Badge>
                <Badge tone={company.data.subscription_status === "suspended" || company.data.subscription_status === "expired" ? "red" : "green"}>
                  {company.data.subscription_status ?? "active"}
                </Badge>
                <Badge tone="slate">User Limit: {company.data.user_limit ?? 50}</Badge>
                <Badge tone="slate">Storage: {company.data.storage_limit_mb ?? 1024} MB</Badge>
                {company.data.subscription_expiry_date && (
                  <Badge tone="amber">Expires: {company.data.subscription_expiry_date}</Badge>
                )}
              </div>
            </div>
            {company.data.enabled_modules && company.data.enabled_modules.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Subscription-Enabled Modules ({company.data.enabled_modules.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {company.data.enabled_modules.map((mod) => (
                    <Badge key={mod} tone="slate">{mod.replaceAll("_", " ")}</Badge>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Link href="/admin/users?tab=users">
                <Button type="button" variant="secondary"><Users size={15} /> Manage Employees</Button>
              </Link>
              <Link href="/admin/users?tab=matrix">
                <Button type="button" variant="secondary"><Shield size={15} /> Roles &amp; Permissions</Button>
              </Link>
              {isSuperAdmin && (
                <Link href="/admin/tenants">
                  <Button type="button"><Building2 size={15} /> Platform Tenant Management →</Button>
                </Link>
              )}
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
