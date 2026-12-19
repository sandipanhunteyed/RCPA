"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowRight, Crop, Eye, Megaphone, Pause, Play, Plus, Sparkles, Trash2, Upload, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { CampaignQrPanel } from "@/components/campaigns/CampaignQrPanel";
import { SlideOverDrawer } from "@/components/shared/SlideOverDrawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, getToken, pageUrl } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import type { Page } from "@/types/master";

type Campaign = {
  id: string;
  owner_type: "PLATFORM" | "TENANT";
  title: string;
  body: string | null;
  product_id?: string | null;
  product_ids?: string[];
  placement: string;
  image_url: string | null;
  focal_x: number;
  focal_y: number;
  action_type: string;
  action_destination: string | null;
  audience_type: string;
  audience_details: Record<string, unknown> | null;
  start_at: string;
  end_at: string;
  timezone: string;
  status: "draft" | "active" | "paused" | "archived";
  priority: number;
  frequency_cap: string;
  impressions_count: number;
  clicks_count: number;
  dismissals_count: number;
};

const PLACEMENTS = [
  "WEB_POPUP",
  "ADMIN_PORTAL_BANNER",
  "MOBILE_HOME_CAROUSEL",
  "MOBILE_AFTER_LOGIN",
  "MOBILE_ALERT_INTERSTITIAL",
  "MOBILE_POPUP",
] as const;

const ACTION_TYPES = ["NONE", "EXTERNAL_URL", "INTERNAL_ROUTE", "DEEP_LINK", "WHATSAPP", "PHONE"] as const;
const AUDIENCE_TYPES = ["ALL_MY_TENANT_USERS", "ROLE", "SELECTED_USERS", "ALL_TENANTS", "SELECTED_TENANTS"] as const;
const FREQUENCY_CAPS = ["EVERY_LAUNCH", "ONCE_PER_SESSION", "ONCE_PER_DAY", "ONCE_PER_APP_VERSION", "ONCE_EVER"] as const;
const ROLES = ["admin", "manager", "field_staff"] as const;

const STATUS_TONE: Record<string, "slate" | "green" | "amber" | "red"> = {
  draft: "slate",
  active: "green",
  paused: "amber",
  archived: "red",
};

const POPUP_SIZE_CLASSES: Record<string, { modal: string; img: string; label: string }> = {
  sm: { modal: "max-w-sm", img: "max-h-60", label: "Small (384px)" },
  md: { modal: "max-w-lg", img: "max-h-[340px]", label: "Medium (512px)" },
  lg: { modal: "max-w-2xl", img: "max-h-[460px]", label: "Large (672px)" },
  xl: { modal: "max-w-4xl", img: "max-h-[560px]", label: "Extra Large (896px)" },
  full: { modal: "max-w-[90vw]", img: "max-h-[70vh]", label: "Full Screen (90vw)" },
};

function toLocalInput(iso?: string) {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdvertisementsPage() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isSuperAdmin = user?.role === "super_admin";

  const [mainTab, setMainTab] = useState<"campaigns" | "qr_leads">("campaigns");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [testPreview, setTestPreview] = useState<{
    title: string;
    body: string | null;
    placement: string;
    image_url: string | null;
    focal_x: number;
    focal_y: number;
    action_type: string;
    action_destination: string | null;
    popup_size: string;
  } | null>(null);

  // Form fields
  const [ownerType, setOwnerType] = useState<"PLATFORM" | "TENANT">("TENANT");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [placement, setPlacement] = useState<string>("WEB_POPUP");
  const [imageUrl, setImageUrl] = useState("");
  const [focalX, setFocalX] = useState(0.5);
  const [focalY, setFocalY] = useState(0.5);
  const [actionType, setActionType] = useState<string>("NONE");
  const [actionDestination, setActionDestination] = useState("");
  const [audienceType, setAudienceType] = useState<string>("ALL_MY_TENANT_USERS");
  const [selectedRoles, setSelectedRoles] = useState<string[]>(["field_staff"]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [startAt, setStartAt] = useState(toLocalInput());
  const [endAt, setEndAt] = useState(toLocalInput(new Date(Date.now() + 7 * 86400_000).toISOString()));
  const [priority, setPriority] = useState("0");
  const [frequencyCap, setFrequencyCap] = useState<string>("ONCE_PER_DAY");
  const [popupSize, setPopupSize] = useState<string>("lg");

  // Interactive crop state
  const [cropOpen, setCropOpen] = useState(false);
  const [cropAspect, setCropAspect] = useState<"16:9" | "4:3" | "1:1" | "9:16">("16:9");
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(50);
  const [cropOffsetY, setCropOffsetY] = useState(50);
  const [cropping, setCropping] = useState(false);

  const list = useQuery({
    queryKey: ["campaigns", statusFilter],
    queryFn: () => api<Page<Campaign>>(pageUrl("/campaigns", { status: statusFilter || undefined, size: 100 })),
  });
  const usersQuery = useQuery({
    queryKey: ["campaigns-users"],
    queryFn: () => api<Page<{ id: string; name: string }>>(pageUrl("/users", { size: 100 })),
  });
  const productsQuery = useQuery({
    queryKey: ["campaigns-products"],
    queryFn: () => api<Page<{ id: string; name: string }>>(pageUrl("/products", { size: 200 })),
  });

  function openCreate() {
    setEditing(null);
    setOwnerType(isSuperAdmin ? "PLATFORM" : "TENANT");
    setTitle("");
    setBody("");
    setSelectedProductIds([]);
    setPlacement("WEB_POPUP");
    setImageUrl("");
    setFocalX(0.5);
    setFocalY(0.5);
    setActionType("NONE");
    setActionDestination("");
    setAudienceType(isSuperAdmin ? "ALL_TENANTS" : "ALL_MY_TENANT_USERS");
    setSelectedRoles(["field_staff"]);
    setSelectedUserIds([]);
    setStartAt(toLocalInput());
    setEndAt(toLocalInput(new Date(Date.now() + 7 * 86400_000).toISOString()));
    setPriority("0");
    setFrequencyCap("ONCE_PER_DAY");
    setPopupSize("lg");
    setDrawerOpen(true);
  }

  function openEdit(c: Campaign) {
    setEditing(c);
    setOwnerType(c.owner_type);
    setTitle(c.title);
    setBody(c.body ?? "");
    const existingIds = c.product_ids?.length ? c.product_ids : c.product_id ? [c.product_id] : [];
    setSelectedProductIds(existingIds);
    setPlacement(c.placement);
    setImageUrl(c.image_url ?? "");
    setFocalX(c.focal_x ?? 0.5);
    setFocalY(c.focal_y ?? 0.5);
    setActionType(c.action_type);
    setActionDestination(c.action_destination ?? "");
    setAudienceType(c.audience_type);
    const details = c.audience_details || {};
    setSelectedRoles(Array.isArray(details.roles) ? (details.roles as string[]) : ["field_staff"]);
    setSelectedUserIds(Array.isArray(details.user_ids) ? (details.user_ids as string[]) : []);
    setStartAt(toLocalInput(c.start_at));
    setEndAt(toLocalInput(c.end_at));
    setPriority(String(c.priority));
    setFrequencyCap(c.frequency_cap);
    setPopupSize(typeof details.popup_size === "string" ? details.popup_size : "lg");
    setDrawerOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "/api";
    const token = getToken();
    const res = await fetch(`${apiBase}/campaigns/upload`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
    if (!res.ok) {
      toast({ title: "Image upload failed", tone: "error" });
      return;
    }
    const data = (await res.json()) as { image_url: string };
    setImageUrl(data.image_url);
    toast({ title: "Image uploaded", tone: "success" });
  }

  async function applyCropAndUpload() {
    if (!imageUrl) return;
    setCropping(true);
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not load image for cropping"));
        img.src = imageUrl;
      });
      const ratios: Record<string, number> = { "16:9": 16 / 9, "4:3": 4 / 3, "1:1": 1, "9:16": 9 / 16 };
      const targetRatio = ratios[cropAspect] ?? 16 / 9;
      const srcW = img.naturalWidth;
      const srcH = img.naturalHeight;
      let baseW = srcW;
      let baseH = srcW / targetRatio;
      if (baseH > srcH) {
        baseH = srcH;
        baseW = srcH * targetRatio;
      }
      const cropW = baseW / cropZoom;
      const cropH = baseH / cropZoom;
      const maxLeft = Math.max(0, srcW - cropW);
      const maxTop = Math.max(0, srcH - cropH);
      const sx = (cropOffsetX / 100) * maxLeft;
      const sy = (cropOffsetY / 100) * maxTop;

      const outW = Math.min(1200, Math.round(cropW));
      const outH = Math.max(1, Math.round(outW / targetRatio));
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unsupported");
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);

      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error("Failed to export cropped image");

      const formData = new FormData();
      formData.append("file", blob, "cropped-campaign.png");
      const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "/api";
      const token = getToken();
      const res = await fetch(`${apiBase}/campaigns/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = (await res.json()) as { image_url: string };
      setImageUrl(data.image_url);
      setCropOpen(false);
      toast({ title: "Cropped image saved", tone: "success" });
    } catch (err) {
      toast({ title: "Crop failed", description: err instanceof Error ? err.message : "Error", tone: "error" });
    } finally {
      setCropping(false);
    }
  }

  const save = useMutation({
    mutationFn: () => {
      const audience_details: Record<string, unknown> = { popup_size: popupSize };
      if (audienceType === "ROLE") audience_details.roles = selectedRoles;
      if (audienceType === "SELECTED_USERS") audience_details.user_ids = selectedUserIds;

      const payload = {
        owner_type: ownerType,
        title: title.trim(),
        body: body.trim() || null,
        product_id: selectedProductIds[0] || null,
        product_ids: selectedProductIds,
        placement,
        image_url: imageUrl.trim() || null,
        focal_x: focalX,
        focal_y: focalY,
        action_type: actionType,
        action_destination: actionType === "NONE" ? null : actionDestination.trim() || null,
        audience_type: audienceType,
        audience_details,
        start_at: new Date(startAt).toISOString(),
        end_at: new Date(endAt).toISOString(),
        priority: Number(priority || 0),
        frequency_cap: frequencyCap,
      };
      if (editing) {
        return api(`/campaigns/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      }
      return api("/campaigns", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["campaigns"] });
      qc.invalidateQueries({ queryKey: ["campaigns-delivery-web"] });
      setDrawerOpen(false);
      toast({ title: editing ? "Campaign updated" : "Campaign created", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const lifecycle = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "publish" | "pause" | "archive" }) =>
      api(`/campaigns/${id}/${action}`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["campaigns"] });
      qc.invalidateQueries({ queryKey: ["campaigns-delivery-web"] });
      toast({ title: "Campaign status updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/campaigns/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["campaigns"] });
      qc.invalidateQueries({ queryKey: ["campaigns-delivery-web"] });
      toast({ title: "Campaign deleted", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Marketing &amp; Announcements</p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Campaign &amp; Alerts</h1>
            <p className="text-sm text-slate-500">Manage campaigns, alerts, web popups, mobile banners, and patient QR leads.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus size={16} /> New Campaign
          </Button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <Button size="sm" variant={mainTab === "campaigns" ? "primary" : "secondary"} onClick={() => setMainTab("campaigns")}>
            Campaigns &amp; Alerts
          </Button>
          <Button size="sm" variant={mainTab === "qr_leads" ? "primary" : "secondary"} onClick={() => setMainTab("qr_leads")}>
            Campaign QR &amp; Patient Leads
          </Button>
        </div>

        {mainTab === "qr_leads" ? <CampaignQrPanel /> : (
          <>
        <div className="flex flex-wrap gap-2">
          {[
            { value: "", label: "All" },
            { value: "active", label: "Active" },
            { value: "draft", label: "Draft" },
            { value: "paused", label: "Paused" },
            { value: "archived", label: "Archived" },
          ].map((f) => (
            <Button
              key={f.label}
              size="sm"
              variant={statusFilter === f.value ? "primary" : "secondary"}
              onClick={() => setStatusFilter(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>

        <Card className="p-4">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pr-3">Preview</th>
                  <th className="py-2 pr-3">Title &amp; Placement</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Priority</th>
                  <th className="py-2 pr-3">Schedule</th>
                  <th className="py-2 pr-3 text-right">Impressions</th>
                  <th className="py-2 pr-3 text-right">Clicks</th>
                  <th className="py-2 pr-3 text-right">Dismissals</th>
                  <th className="py-2 pr-3 text-right">CTR</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(list.data?.items ?? []).map((c) => {
                  const ctr = c.impressions_count > 0 ? ((c.clicks_count / c.impressions_count) * 100).toFixed(1) : "0.0";
                  return (
                    <tr key={c.id} className="border-b">
                      <td className="py-2 pr-3">
                        {c.image_url ? (
                          <img
                            src={c.image_url}
                            alt={c.title}
                            className="h-11 w-16 rounded border bg-slate-50 object-contain p-0.5"
                            style={{ objectPosition: `${c.focal_x * 100}% ${c.focal_y * 100}%` }}
                          />
                        ) : (
                          <div className="grid h-11 w-16 place-items-center rounded border bg-slate-50 text-slate-400">
                            <Megaphone size={16} />
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-slate-900">{c.title}</div>
                        <div className="text-xs text-slate-500">{c.placement} · {c.audience_type}</div>
                      </td>
                      <td className="py-2 pr-3">
                        <Badge tone={STATUS_TONE[c.status] ?? "slate"}>{c.status}</Badge>
                      </td>
                      <td className="py-2 pr-3">{c.priority}</td>
                      <td className="py-2 pr-3 text-xs text-slate-600">
                        {new Date(c.start_at).toLocaleDateString()} – {new Date(c.end_at).toLocaleDateString()}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">{c.impressions_count}</td>
                      <td className="py-2 pr-3 text-right font-mono">{c.clicks_count}</td>
                      <td className="py-2 pr-3 text-right font-mono">{c.dismissals_count}</td>
                      <td className="py-2 pr-3 text-right font-mono">{ctr}%</td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1">
                          {c.status !== "active" && (
                            <Button size="sm" onClick={() => lifecycle.mutate({ id: c.id, action: "publish" })}>
                              <Play size={13} /> Publish
                            </Button>
                          )}
                          {c.status === "active" && (
                            <Button size="sm" variant="secondary" onClick={() => lifecycle.mutate({ id: c.id, action: "pause" })}>
                              <Pause size={13} /> Pause
                            </Button>
                          )}
                          {c.status !== "archived" && (
                            <Button size="sm" variant="ghost" onClick={() => lifecycle.mutate({ id: c.id, action: "archive" })}>
                              <Archive size={13} />
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => setTestPreview({
                            title: c.title,
                            body: c.body,
                            placement: c.placement,
                            image_url: c.image_url,
                            focal_x: c.focal_x,
                            focal_y: c.focal_y,
                            action_type: c.action_type,
                            action_destination: c.action_destination,
                            popup_size: typeof c.audience_details?.popup_size === "string" ? c.audience_details.popup_size : "lg",
                          })}>
                            <Eye size={13} /> Test
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => openEdit(c)}>Edit</Button>
                          <Button size="sm" variant="danger" onClick={() => remove.mutate(c.id)}>
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {(list.data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-500">No campaigns found. Click &quot;New Campaign&quot; to create one.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
          </>
        )}

        <SlideOverDrawer
          open={drawerOpen}
          title={editing ? "Edit Campaign" : "Create Campaign"}
          description="Configure creative, focal point, targeting, schedule, and frequency capping."
          onClose={() => setDrawerOpen(false)}
          width="lg"
          footer={
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setTestPreview({
                    title: title || "Campaign Title",
                    body: body || null,
                    placement,
                    image_url: imageUrl || null,
                    focal_x: focalX,
                    focal_y: focalY,
                    action_type: actionType,
                    action_destination: actionDestination || null,
                    popup_size: popupSize,
                  })
                }
              >
                <Eye size={15} /> Test Full-Size Preview
              </Button>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setDrawerOpen(false)}>Cancel</Button>
                <Button onClick={() => save.mutate()} disabled={!title.trim() || save.isPending}>
                  {save.isPending ? "Saving..." : editing ? "Save Changes" : "Create Campaign"}
                </Button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Title<input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Placement
                <select value={placement} onChange={(e) => setPlacement(e.target.value)} className="mt-1">
                  {PLACEMENTS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
              <label className="text-sm">Popup Size
                <select value={popupSize} onChange={(e) => setPopupSize(e.target.value)} className="mt-1">
                  <option value="sm">Small (Compact)</option>
                  <option value="md">Medium (Standard)</option>
                  <option value="lg">Large (Recommended)</option>
                  <option value="xl">Extra Large</option>
                  <option value="full">Full Screen</option>
                </select>
              </label>
              {isSuperAdmin && !editing && (
                <label className="text-sm">Owner Scope
                  <select value={ownerType} onChange={(e) => setOwnerType(e.target.value as "PLATFORM" | "TENANT")} className="mt-1">
                    <option value="PLATFORM">PLATFORM (Global)</option>
                    <option value="TENANT">TENANT (Company)</option>
                  </select>
                </label>
              )}
              <div className="text-sm sm:col-span-2">
                <span className="block font-medium text-slate-700">Medicines / Products (Select one or multiple)</span>
                <div className="mt-1.5 flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
                  {(productsQuery.data?.items ?? []).map((p) => {
                    const checked = selectedProductIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                          checked ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedProductIds((prev) =>
                              prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                            )
                          }
                          className="h-3.5 w-3.5 accent-brand-600"
                        />
                        {p.name}
                      </label>
                    );
                  })}
                  {(productsQuery.data?.items ?? []).length === 0 ? (
                    <span className="text-xs text-slate-400">No products found.</span>
                  ) : null}
                </div>
              </div>
              <label className="text-sm">Priority (higher = first)<input type="number" value={priority} onChange={(e) => setPriority(e.target.value)} className="mt-1" /></label>
              <label className="text-sm sm:col-span-2">Body / Message<textarea value={body} onChange={(e) => setBody(e.target.value)} className="mt-1 min-h-20" /></label>
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase text-slate-500">Campaign Image, Crop &amp; Focal Point</span>
                <div className="flex items-center gap-2">
                  {imageUrl && (
                    <Button type="button" size="sm" variant={cropOpen ? "primary" : "secondary"} onClick={() => setCropOpen((v) => !v)}>
                      <Crop size={14} /> {cropOpen ? "Close Crop" : "Crop Image"}
                    </Button>
                  )}
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-brand-600 px-3 text-xs font-medium text-brand-600 hover:bg-brand-50">
                    <Upload size={14} /> Upload Image
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                </div>
              </div>
              <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Or paste image URL..." />
              {cropOpen && imageUrl && (
                <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase text-brand-700">Crop Tool</span>
                    <div className="flex gap-1">
                      {(["16:9", "4:3", "1:1", "9:16"] as const).map((ratio) => (
                        <Button key={ratio} type="button" size="sm" variant={cropAspect === ratio ? "primary" : "secondary"} onClick={() => setCropAspect(ratio)}>
                          {ratio}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div
                    className="mx-auto overflow-hidden rounded-lg border bg-slate-900/5"
                    style={{
                      width: cropAspect === "9:16" ? "160px" : cropAspect === "1:1" ? "220px" : "100%",
                      maxWidth: "340px",
                      aspectRatio: cropAspect.replace(":", "/"),
                    }}
                  >
                    <img
                      src={imageUrl}
                      alt="Crop preview"
                      className="h-full w-full object-cover"
                      style={{
                        objectPosition: `${cropOffsetX}% ${cropOffsetY}%`,
                        transform: `scale(${cropZoom})`,
                        transformOrigin: `${cropOffsetX}% ${cropOffsetY}%`,
                      }}
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="text-xs">Zoom ({cropZoom.toFixed(1)}x)
                      <input type="range" min="1" max="3" step="0.1" value={cropZoom} onChange={(e) => setCropZoom(Number(e.target.value))} className="mt-1 h-auto p-0" />
                    </label>
                    <label className="text-xs">Horizontal ({cropOffsetX}%)
                      <input type="range" min="0" max="100" value={cropOffsetX} onChange={(e) => setCropOffsetX(Number(e.target.value))} className="mt-1 h-auto p-0" />
                    </label>
                    <label className="text-xs">Vertical ({cropOffsetY}%)
                      <input type="range" min="0" max="100" value={cropOffsetY} onChange={(e) => setCropOffsetY(Number(e.target.value))} className="mt-1 h-auto p-0" />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setCropOpen(false)}>Cancel</Button>
                    <Button type="button" size="sm" onClick={applyCropAndUpload} disabled={cropping}>
                      {cropping ? "Cropping..." : "Apply Crop & Save"}
                    </Button>
                  </div>
                </div>
              )}
              {imageUrl && (
                <div className="space-y-3">
                  <div
                    className="relative flex h-44 w-full cursor-crosshair items-center justify-center overflow-hidden rounded-lg border bg-slate-50 p-3"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setFocalX(Number(((e.clientX - rect.left) / rect.width).toFixed(2)));
                      setFocalY(Number(((e.clientY - rect.top) / rect.height).toFixed(2)));
                    }}
                  >
                    <img
                      src={imageUrl}
                      alt="Focal preview"
                      className="max-h-full max-w-full object-contain"
                      style={{ objectPosition: `${focalX * 100}% ${focalY * 100}%` }}
                    />
                    <div
                      className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-600 shadow"
                      style={{ left: `${focalX * 100}%`, top: `${focalY * 100}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500">Click image to set focal point: ({focalX}, {focalY})</p>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700">
                        Live Ad Preview · {placement} · {POPUP_SIZE_CLASSES[popupSize]?.label ?? popupSize}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTestPreview({
                            title: title || "Campaign Title",
                            body: body || null,
                            placement,
                            image_url: imageUrl || null,
                            focal_x: focalX,
                            focal_y: focalY,
                            action_type: actionType,
                            action_destination: actionDestination || null,
                            popup_size: popupSize,
                          })
                        }
                        className="text-xs font-semibold text-brand-600 hover:underline"
                      >
                        Open Actual Size →
                      </button>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                      <img
                        src={imageUrl}
                        alt="Live preview"
                        className={`mx-auto w-full object-contain ${
                          popupSize === "sm" ? "max-h-24" : popupSize === "md" ? "max-h-32" : popupSize === "lg" ? "max-h-40" : "max-h-52"
                        }`}
                        style={{ objectPosition: `${focalX * 100}% ${focalY * 100}%` }}
                      />
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-slate-900">{title || "Campaign Title"}</div>
                          <div className="truncate text-xs text-slate-600">{body || "Your campaign message appears here."}</div>
                        </div>
                        {actionType !== "NONE" && (
                          <span className="shrink-0 rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white">Learn More</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">CTA Action Type
                <select value={actionType} onChange={(e) => setActionType(e.target.value)} className="mt-1">
                  {ACTION_TYPES.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="text-sm">Action Destination
                <input value={actionDestination} onChange={(e) => setActionDestination(e.target.value)} placeholder="https://... or /doctors" className="mt-1" disabled={actionType === "NONE"} />
              </label>
              <label className="text-sm">Audience Type
                <select value={audienceType} onChange={(e) => setAudienceType(e.target.value)} className="mt-1">
                  {AUDIENCE_TYPES.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="text-sm">Frequency Cap
                <select value={frequencyCap} onChange={(e) => setFrequencyCap(e.target.value)} className="mt-1">
                  {FREQUENCY_CAPS.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
              {audienceType === "ROLE" && (
                <div className="sm:col-span-2">
                  <span className="text-xs font-semibold uppercase text-slate-500">Target Roles</span>
                  <div className="mt-1 flex gap-3">
                    {ROLES.map((r) => (
                      <label key={r} className="flex items-center gap-1.5 text-sm normal-case">
                        <input
                          type="checkbox"
                          className="w-auto"
                          checked={selectedRoles.includes(r)}
                          onChange={(e) =>
                            setSelectedRoles((prev) => (e.target.checked ? [...prev, r] : prev.filter((x) => x !== r)))
                          }
                        />
                        {r}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {audienceType === "SELECTED_USERS" && (
                <div className="sm:col-span-2">
                  <span className="text-xs font-semibold uppercase text-slate-500">Target Users</span>
                  <select
                    multiple
                    value={selectedUserIds}
                    onChange={(e) => setSelectedUserIds(Array.from(e.target.selectedOptions, (o) => o.value))}
                    className="mt-1 h-28"
                  >
                    {(usersQuery.data?.items ?? []).map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <label className="text-sm">Start At<input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">End At<input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} className="mt-1" /></label>
            </div>
          </div>
        </SlideOverDrawer>

        {testPreview && (() => {
          const sizeCfg = POPUP_SIZE_CLASSES[testPreview.popup_size] || POPUP_SIZE_CLASSES.lg;
          return (
            <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm">
              <div className={`relative w-full ${sizeCfg.modal} max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl`}>
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-brand-700">
                    <Sparkles size={12} /> Test Preview · {testPreview.placement} · {sizeCfg.label}
                  </span>
                  <button
                    type="button"
                    aria-label="Close preview"
                    onClick={() => setTestPreview(null)}
                    className="grid size-8 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X size={18} />
                  </button>
                </div>
                {testPreview.image_url && (
                  <div className="flex w-full items-center justify-center bg-gradient-to-b from-slate-50 to-white p-3">
                    <img
                      src={testPreview.image_url}
                      alt={testPreview.title}
                      className={`${sizeCfg.img} w-full object-contain`}
                      style={{ objectPosition: `${testPreview.focal_x * 100}% ${testPreview.focal_y * 100}%` }}
                    />
                  </div>
                )}
                <div className="space-y-3 border-t border-slate-100 px-6 py-4">
                  <h3 className="text-xl font-bold tracking-tight text-slate-900">{testPreview.title}</h3>
                  {testPreview.body && <p className="text-sm leading-relaxed text-slate-600">{testPreview.body}</p>}
                  <div className="flex items-center justify-end gap-3 pt-2">
                    <Button variant="ghost" size="sm" onClick={() => setTestPreview(null)}>Close Preview</Button>
                    <Button onClick={() => setTestPreview(null)}>
                      {testPreview.action_type !== "NONE" ? <>Learn More <ArrowRight size={15} /></> : "Got It"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </AppShell>
  );
}
