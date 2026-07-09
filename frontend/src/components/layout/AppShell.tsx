"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight, FileCheck2, LayoutDashboard, LayoutTemplate, LogOut, Menu, Search, Settings2, ShieldCheck, Users, Database } from "lucide-react";
import { logout, me } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";

const nav = [
  { href: "/survey", label: "Field Survey", icon: FileCheck2, group: "Field force" },
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Management" },
  { href: "/admin/masters", label: "Masters", icon: Database, group: "Management" },
  { href: "/admin/templates", label: "Templates", icon: LayoutTemplate, group: "Configuration" },
  { href: "/admin/survey-entries", label: "Approvals", icon: ShieldCheck, group: "Management" },
  { href: "/admin/users", label: "Users", icon: Users, group: "Configuration" }
];

function ShellSkeleton() {
  return (
    <div className="grid min-h-screen place-items-center bg-[#f4f8f7] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/70 bg-white/90 p-6 shadow-soft">
        <div className="skeleton h-11 w-11" />
        <div className="mt-5 skeleton h-4 w-44" />
        <div className="mt-3 skeleton h-3 w-64" />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const setUser = useAuthStore((state) => state.setUser);
  const auth = useQuery({ queryKey: ["me"], queryFn: me, retry: false });
  const user = auth.data;
  const breadcrumb = useMemo(() => {
    const current = nav.find((item) => item.href === path);
    return current ? [current.group, current.label] : ["Workspace"];
  }, [path]);

  useEffect(() => {
    if (auth.data) setUser(auth.data);
    if (auth.isError) router.replace("/login");
  }, [auth.data, auth.isError, router, setUser]);

  if (auth.isLoading) return <ShellSkeleton />;

  return (
    <div className="min-h-screen bg-transparent text-slate-950">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-white/70 bg-white/85 p-4 shadow-soft backdrop-blur-xl lg:block">
        <Link href="/survey" className="flex items-center gap-3 rounded-2xl bg-brand-900 p-3 text-white shadow-soft">
          <div className="grid size-11 place-items-center rounded-xl bg-white/15 text-lg font-black">R</div>
          <div>
            <p className="text-sm font-black tracking-wide">RCPA CRM</p>
            <p className="text-xs text-brand-100">Medical field force suite</p>
          </div>
        </Link>
        <div className="mt-6 space-y-6">
          {["Field force", "Management", "Configuration"].map((group) => (
            <div key={group}>
              <p className="mb-2 px-3 text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">{group}</p>
              <div className="space-y-1">
                {nav.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = path === item.href;
                  return (
                    <Link key={item.href} href={item.href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition ${active ? "bg-brand-50 text-brand-700 shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}>
                      <Icon size={18} /> {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-brand-100 bg-brand-50 p-4">
          <div className="flex items-center gap-2 text-sm font-black text-brand-900"><Settings2 size={16} /> Enterprise ready</div>
          <p className="mt-2 text-xs leading-5 text-brand-800">Templates, masters, approvals and exports stay connected to live backend APIs.</p>
        </div>
      </aside>

      <header className="sticky top-0 z-20 border-b border-white/70 bg-white/80 backdrop-blur-xl lg:ml-72">
        <div className="flex items-center gap-3 px-4 py-3 lg:px-7">
          <Button variant="ghost" className="px-3 lg:hidden"><Menu size={18} /></Button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-400">
              {breadcrumb.map((item, index) => <span key={item} className="inline-flex items-center gap-1">{index > 0 && <ChevronRight size={13} />}{item}</span>)}
            </div>
            <h1 className="truncate text-lg font-black tracking-tight text-brand-900 md:text-2xl">{breadcrumb.at(-1)}</h1>
          </div>
          <label className="relative hidden w-full max-w-sm normal-case tracking-normal md:block">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={17} />
            <input className="h-10 pl-10" placeholder="Search retailers, doctors, entries..." />
          </label>
          <Button variant="secondary" className="hidden px-3 md:inline-flex"><Bell size={17} /></Button>
          <div className="hidden items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm sm:flex">
            <div className="grid size-9 place-items-center rounded-xl bg-brand-100 text-sm font-black text-brand-800">{user?.name?.slice(0, 1) ?? "A"}</div>
            <div className="leading-tight">
              <p className="text-sm font-black text-slate-900">{user?.name ?? "Admin"}</p>
              <p className="text-xs text-slate-500">{user?.role ?? "Workspace"}</p>
            </div>
          </div>
          <Button variant="ghost" onClick={logout} title="Logout"><LogOut size={17} /><span className="hidden md:inline">Logout</span></Button>
        </div>
        <nav className="flex gap-2 overflow-x-auto px-4 pb-3 lg:hidden">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = path === item.href;
            return <Link key={item.href} href={item.href} className={`inline-flex min-w-max items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold ${active ? "bg-brand-600 text-white" : "bg-white text-slate-600"}`}><Icon size={16} /> {item.label}</Link>;
          })}
        </nav>
      </header>
      <main className="px-4 py-5 pb-28 lg:ml-72 lg:px-7 lg:py-7">{children}</main>
    </div>
  );
}
