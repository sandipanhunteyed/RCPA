"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Database, FileCheck2, LayoutTemplate, LogOut, Users } from "lucide-react";
import { logout, me } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";

const nav = [
  { href: "/survey", label: "Survey", icon: FileCheck2 },
  { href: "/admin/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/admin/masters", label: "Masters", icon: Database },
  { href: "/admin/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/admin/users", label: "Users", icon: Users }
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const setUser = useAuthStore((state) => state.setUser);
  const auth = useQuery({ queryKey: ["me"], queryFn: me, retry: false });

  useEffect(() => {
    if (auth.data) setUser(auth.data);
    if (auth.isError) router.replace("/login");
  }, [auth.data, auth.isError, router, setUser]);

  if (auth.isLoading) {
    return <div className="grid min-h-screen place-items-center bg-[#f7fbfa]"><div className="rounded-lg border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-600 shadow-soft">Loading secure workspace...</div></div>;
  }

  return (
    <div className="min-h-screen bg-[#f7fbfa]">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <Link href="/survey" className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-lg bg-brand-600 font-bold text-white">R</div>
            <div>
              <p className="font-bold text-brand-900">Medical RCPA</p>
              <p className="text-xs text-slate-500">Field Survey SaaS</p>
            </div>
          </Link>
          <Button variant="ghost" onClick={logout}><LogOut size={16} /> Logout</Button>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = path === item.href;
            return (
              <Link key={item.href} href={item.href} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${active ? "bg-brand-50 text-brand-700" : "text-slate-600"}`}>
                <Icon size={16} /> {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5 pb-28">{children}</main>
    </div>
  );
}