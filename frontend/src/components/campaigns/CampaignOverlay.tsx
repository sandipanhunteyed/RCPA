"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ExternalLink, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export type CampaignItem = {
  id: string;
  title: string;
  body: string | null;
  placement: string;
  image_url: string | null;
  image_url_web_popup: string | null;
  focal_x: number;
  focal_y: number;
  action_type: string;
  action_destination: string | null;
  audience_details?: { popup_size?: "sm" | "md" | "lg" | "xl" | "full" } | null;
  frequency_cap: string;
};

const POPUP_SIZE_CLASSES: Record<string, { modal: string; img: string }> = {
  sm: { modal: "max-w-sm", img: "max-h-60" },
  md: { modal: "max-w-lg", img: "max-h-[340px]" },
  lg: { modal: "max-w-2xl", img: "max-h-[460px]" },
  xl: { modal: "max-w-4xl", img: "max-h-[560px]" },
  full: { modal: "max-w-[90vw]", img: "max-h-[70vh]" },
};

// Persists across Next.js AppShell page navigations within the same app launch/reload
const launchDismissedIds = new Set<string>();

function isAllowedByCap(c: CampaignItem): boolean {
  if (typeof window === "undefined") return false;
  if (launchDismissedIds.has(c.id)) return false;
  const today = new Date().toLocaleDateString("en-CA");
  switch (c.frequency_cap) {
    case "ONCE_EVER":
      return localStorage.getItem(`camp_seen_ever_${c.id}`) !== "1";
    case "ONCE_PER_DAY":
      return localStorage.getItem(`camp_seen_day_${c.id}`) !== today;
    case "ONCE_PER_SESSION":
      return sessionStorage.getItem(`camp_seen_sess_${c.id}`) !== "1";
    case "ONCE_PER_APP_VERSION":
      return localStorage.getItem(`camp_seen_ver_${c.id}`) !== "1.0.0";
    case "EVERY_LAUNCH":
      return !launchDismissedIds.has(c.id);
    default:
      return true;
  }
}

function markSeenByCap(c: CampaignItem) {
  launchDismissedIds.add(c.id);
  if (typeof window === "undefined") return;
  const today = new Date().toLocaleDateString("en-CA");
  if (c.frequency_cap === "ONCE_EVER") localStorage.setItem(`camp_seen_ever_${c.id}`, "1");
  else if (c.frequency_cap === "ONCE_PER_DAY") localStorage.setItem(`camp_seen_day_${c.id}`, today);
  else if (c.frequency_cap === "ONCE_PER_SESSION") sessionStorage.setItem(`camp_seen_sess_${c.id}`, "1");
  else if (c.frequency_cap === "ONCE_PER_APP_VERSION") localStorage.setItem(`camp_seen_ver_${c.id}`, "1.0.0");
}

function isSafeExternalUrl(url: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith("http://") || trimmed.startsWith("https://");
}

export function CampaignOverlay({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set(launchDismissedIds));
  const impressedRef = useRef<Set<string>>(new Set());

  const { data: campaigns = [] } = useQuery({
    queryKey: ["campaigns-delivery-web"],
    queryFn: () => api<CampaignItem[]>("/campaigns/delivery/web"),
    enabled,
    staleTime: 60_000,
  });

  const visible = campaigns.filter((c) => !dismissedIds.has(c.id) && isAllowedByCap(c));
  const banner = visible.find((c) => c.placement === "ADMIN_PORTAL_BANNER");
  const popup = visible.find((c) => c.placement === "WEB_POPUP");

  useEffect(() => {
    for (const c of [banner, popup]) {
      if (c && !impressedRef.current.has(c.id)) {
        impressedRef.current.add(c.id);
        api(`/campaigns/${c.id}/impression`, { method: "POST" }).catch(() => {});
      }
    }
  }, [banner, popup]);

  function handleDismiss(c: CampaignItem) {
    markSeenByCap(c);
    setDismissedIds((prev) => new Set(prev).add(c.id));
    api(`/campaigns/${c.id}/dismiss`, { method: "POST" }).catch(() => {});
  }

  function handleAction(c: CampaignItem) {
    markSeenByCap(c);
    setDismissedIds((prev) => new Set(prev).add(c.id));
    api(`/campaigns/${c.id}/click`, { method: "POST" }).catch(() => {});
    const dest = (c.action_destination || "").trim();
    if (c.action_type === "EXTERNAL_URL" && isSafeExternalUrl(dest)) {
      window.open(dest, "_blank", "noopener,noreferrer");
    } else if (c.action_type === "INTERNAL_ROUTE" && dest.startsWith("/")) {
      router.push(dest);
    } else if (c.action_type === "WHATSAPP" && dest) {
      const digits = dest.replace(/[^0-9]/g, "");
      if (digits) window.open(`https://wa.me/${digits}`, "_blank", "noopener,noreferrer");
    } else if (c.action_type === "PHONE" && dest) {
      window.location.href = `tel:${dest}`;
    } else if (c.action_type === "DEEP_LINK" && dest) {
      window.location.href = dest;
    }
  }

  return (
    <>
      {banner && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-brand-200 bg-gradient-to-r from-brand-50 via-white to-brand-50/50 px-5 py-3.5 text-slate-900 shadow-sm print:hidden">
          <div className="flex min-w-0 items-center gap-4">
            {banner.image_url && (
              <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
                <img
                  src={banner.image_url}
                  alt={banner.title}
                  className="h-full w-full object-contain"
                  style={{ objectPosition: `${banner.focal_x * 100}% ${banner.focal_y * 100}%` }}
                />
              </div>
            )}
            <div className="min-w-0">
              <div className="mb-0.5 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-700">
                  <Sparkles size={10} /> Featured
                </span>
                <p className="truncate text-sm font-bold text-slate-900">{banner.title}</p>
              </div>
              {banner.body && <p className="truncate text-xs text-slate-600">{banner.body}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {banner.action_type !== "NONE" && banner.action_destination && (
              <Button size="sm" onClick={() => handleAction(banner)}>
                Explore <ExternalLink size={14} />
              </Button>
            )}
            <button
              type="button"
              aria-label="Dismiss banner"
              onClick={() => handleDismiss(banner)}
              className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {popup && (() => {
        const sizeKey = popup.audience_details?.popup_size || "lg";
        const sizeCfg = POPUP_SIZE_CLASSES[sizeKey] || POPUP_SIZE_CLASSES.lg;
        return (
          <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm print:hidden">
            <div className={`relative w-full ${sizeCfg.modal} max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl`}>
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-brand-700">
                  <Sparkles size={12} /> Sponsored Announcement
                </span>
                <button
                  type="button"
                  aria-label="Close popup"
                  onClick={() => handleDismiss(popup)}
                  className="grid size-8 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <X size={18} />
                </button>
              </div>

              {(popup.image_url_web_popup || popup.image_url) && (
                <div className="flex w-full items-center justify-center bg-gradient-to-b from-slate-50 to-white p-3">
                  <img
                    src={popup.image_url_web_popup || popup.image_url || ""}
                    alt={popup.title}
                    className={`${sizeCfg.img} w-full object-contain`}
                    style={{ objectPosition: `${popup.focal_x * 100}% ${popup.focal_y * 100}%` }}
                  />
                </div>
              )}

              <div className="space-y-3 border-t border-slate-100 px-6 py-4">
                <h3 className="text-xl font-bold tracking-tight text-slate-900">{popup.title}</h3>
                {popup.body && <p className="text-sm leading-relaxed text-slate-600">{popup.body}</p>}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <Button variant="ghost" size="sm" onClick={() => handleDismiss(popup)}>
                    Close
                  </Button>
                  {popup.action_type !== "NONE" && popup.action_destination ? (
                    <Button onClick={() => handleAction(popup)}>
                      Learn More <ArrowRight size={15} />
                    </Button>
                  ) : (
                    <Button onClick={() => handleDismiss(popup)}>
                      Got It
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
