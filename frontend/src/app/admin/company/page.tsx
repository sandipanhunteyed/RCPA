"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";

type CompanyRecord = { id: string; name: string; code: string | null; is_active: boolean };

export default function CompanyPage() {
  const qc = useQueryClient();
  const authUser = useQuery({ queryKey: ["me"], queryFn: me });

  const company = useQuery({
    queryKey: ["company", authUser.data?.company_id],
    queryFn: () => api<CompanyRecord>(`/companies/${authUser.data!.company_id}`),
    enabled: Boolean(authUser.data?.company_id),
  });

  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  useEffect(() => {
    if (company.data) {
      setName(company.data.name);
      setCode(company.data.code ?? "");
    }
  }, [company.data]);

  const dirty = Boolean(company.data) && (name !== company.data!.name || code !== (company.data!.code ?? ""));

  const save = useMutation({
    mutationFn: () => api<CompanyRecord>(`/companies/${authUser.data!.company_id}`, { method: "PATCH", body: JSON.stringify({ name: name.trim(), code: code.trim() || null }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["company"] });
      toast({ title: "Company details saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save company details", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Company</h2>
          <p className="text-sm text-slate-500">Your organization's account details.</p>
        </div>

        <PageHelp
          purpose="The name and code your company is identified by across the system."
          workflow={["Update the name or code below", "Save to apply immediately"]}
          nextStep="This is the first step of setup -- once it looks right, move on to Masters."
        />

        <Card className="max-w-xl p-5">
          {company.isLoading || !company.data ? (
            <p className="text-sm text-slate-500">Loading company details...</p>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                  <Building2 size={20} />
                </div>
                <div>
                  <p className="font-black text-brand-900">{company.data.name}</p>
                  <Badge tone={company.data.is_active ? "green" : "slate"}>{company.data.is_active ? "Active" : "Inactive"}</Badge>
                </div>
              </div>

              <label className="block text-sm" htmlFor="company-name">
                <span className="text-xs text-slate-500">Company Name</span>
                <input id="company-name" value={name} onChange={(event) => setName(event.target.value)} required />
              </label>
              <label className="block text-sm" htmlFor="company-code">
                <span className="text-xs text-slate-500">Company Code</span>
                <input id="company-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Optional short code" />
              </label>

              <div className="flex justify-end">
                <Button type="button" disabled={!dirty || !name.trim() || save.isPending} onClick={() => save.mutate()}>
                  {save.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
