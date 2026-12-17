"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, RefreshCw, Upload } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { MasterImportDialog } from "@/components/masters/MasterImportDialog";
import { MasterDataTable, type StatusFilter } from "@/components/masters/MasterDataTable";
import { MasterEditDrawer } from "@/components/masters/MasterEditDrawer";
import { MasterSwitcher } from "@/components/masters/MasterSwitcher";
import { PageHeader } from "@/components/shared/PageHeader";
import { SummaryCards, type SummaryCardItem } from "@/components/shared/SummaryCards";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api, ApiError, downloadMasterFile, pageUrl } from "@/lib/api";
import { normalizeApiList, normalizeApiTotal } from "@/lib/apiListNormalizer";
import { getMasterConfig, MASTER_KEYS, type MasterKey, type RelationSource } from "@/lib/masterRegistry";
import { getMasterRelationConfig } from "@/lib/masterRelationRegistry";
import type { LookupMaps } from "@/lib/masterTableRegistry";
import type { MasterImportResult, MasterRecord } from "@/types/master";

const PAGE_SIZE = 50;
const LABELS = Object.fromEntries(MASTER_KEYS.map((key) => [key, getMasterConfig(key).singularLabel])) as Record<MasterKey, string>;
const RELATION_MASTER_MAP: Partial<Record<RelationSource, MasterKey>> = {
  products: "products",
  companies: "companies",
  territories: "territories",
  specialities: "specialities",
  degrees: "degrees",
  hospitals: "hospitals",
  zones: "zones",
  regions: "regions",
  beats: "beats",
  practice_locations: "practice_locations",
};

function toLookup(items: MasterRecord[]) {
  return Object.fromEntries(items.map((item) => [item.id, item])) as Record<string, MasterRecord>;
}

function parseError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session expired. Please sign in again.";
    if (error.status === 403) return "You do not have permission to perform this action.";
    if (error.status === 404) return "The record no longer exists.";
    if (error.status === 409) return error.message || "A duplicate or relationship conflict was detected.";
    if (error.status === 422) return error.message || "Please correct the highlighted fields and try again.";
    if (error.status >= 500) return "The server could not complete the request. Please try again.";
    return error.message;
  }
  if (error instanceof TypeError && /fetch/i.test(error.message)) {
    return "Could not reach the backend service. Please confirm the API is running on http://127.0.0.1:8000.";
  }
  if (error instanceof Error) return error.message;
  return "Could not complete the request.";
}

function MastersPageContent() {
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedMaster = searchParams.get("master") as MasterKey | null;
  const [master, setMaster] = useState<MasterKey>(requestedMaster && (MASTER_KEYS as readonly string[]).includes(requestedMaster) ? requestedMaster : "products");
  const [search, setSearch] = useState("");

  // The page doesn't remount when the sidebar links to a different ?master= value (same
  // route, just a new query string), so the active master has to stay in sync with the URL
  // explicitly instead of only reading it once via useState's initializer.
  useEffect(() => {
    if (requestedMaster && (MASTER_KEYS as readonly string[]).includes(requestedMaster) && requestedMaster !== master) {
      setMaster(requestedMaster);
    }
  }, [requestedMaster, master]);

  function selectMaster(key: MasterKey) {
    setMaster(key);
    router.replace(`${pathname}?master=${key}`, { scroll: false });
  }
  const [editing, setEditing] = useState<MasterRecord | undefined>();
  const [drawer, setDrawer] = useState(false);
  const [deleteRow, setDeleteRow] = useState<MasterRecord>();
  const [mergeRow, setMergeRow] = useState<MasterRecord>();
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [partyFilter, setPartyFilter] = useState<"all" | "chemist" | "stockist">(() => {
    const p = searchParams.get("party");
    return p === "stockist" ? "stockist" : p === "chemist" ? "chemist" : "all";
  });
  useEffect(() => {
    const p = searchParams.get("party");
    if (p === "stockist" || p === "chemist" || p === "all") setPartyFilter(p);
  }, [searchParams]);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const config = getMasterConfig(master);

  const data = useQuery({
    queryKey: ["master", master, search, page, statusFilter, includeDeleted],
    queryFn: () =>
      api(
        pageUrl(config.endpoint, {
          search,
          size: PAGE_SIZE,
          page,
          is_active: statusFilter === "all" ? undefined : statusFilter === "active",
          is_deleted: includeDeleted ? true : undefined,
        }),
      ),
  });

  const rows = useMemo(() => normalizeApiList<MasterRecord>(data.data), [data.data]);
  const totalRecords = useMemo(() => normalizeApiTotal<MasterRecord>(data.data), [data.data]);

  const relationSources = useMemo(
    () => Array.from(new Set(config.formFields.map((field) => field.relationSource).filter(Boolean))) as RelationSource[],
    [config.formFields],
  );

  const relationQueries = useQueries({
    queries: relationSources.map((source) => ({
      queryKey: ["master-lookups", master, source],
      queryFn: () => {
        const relation = getMasterRelationConfig(source);
        return api(`${relation.endpoint}?size=200&is_active=true`);
      },
      enabled: relationSources.length > 0,
    })),
  });

  const lookups = useMemo(() => {
    const value: LookupMaps = {};
    relationSources.forEach((source, index) => {
      const masterKey = RELATION_MASTER_MAP[source];
      if (!masterKey) return;
      value[masterKey] = toLookup(normalizeApiList<MasterRecord>(relationQueries[index]?.data));
    });
    return value;
  }, [relationQueries, relationSources]);

  useEffect(() => {
    setSelectedIds([]);
    setPage(1);
  }, [master, search, statusFilter, includeDeleted]);

  const save = useMutation({
    mutationFn: (values: Partial<MasterRecord>) => editing ? api(`${config.endpoint}/${editing.id}`, { method: "PATCH", body: JSON.stringify(values) }) : api(config.endpoint, { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => {
      setDrawer(false);
      setEditing(undefined);
      qc.invalidateQueries({ queryKey: ["master"] });
      qc.invalidateQueries({ queryKey: ["master-lookups"] });
      toast({ title: `${config.singularLabel} saved`, tone: "success" });
    },
    onError: (error) => toast({ title: `Could not save ${config.singularLabel.toLowerCase()}`, description: parseError(error), tone: "error" }),
  });

  const remove = useMutation({
    mutationFn: (row: MasterRecord) => api(`${config.endpoint}/${row.id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["master"] });
      qc.invalidateQueries({ queryKey: ["master-lookups"] });
      toast({ title: `${config.singularLabel} deleted`, tone: "success" });
    },
    onError: (error) => toast({ title: `Could not delete ${config.singularLabel.toLowerCase()}`, description: parseError(error), tone: "error" }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ row, isActive }: { row: MasterRecord; isActive: boolean }) => api(`${config.endpoint}/${row.id}`, { method: "PATCH", body: JSON.stringify({ is_active: isActive }) }),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["master"] });
      qc.invalidateQueries({ queryKey: ["master-lookups"] });
      toast({ title: `${config.singularLabel} ${variables.isActive ? "activated" : "deactivated"}`, tone: "success" });
    },
    onError: (error) => toast({ title: `Could not update ${config.singularLabel.toLowerCase()} status`, description: parseError(error), tone: "error" }),
  });

  const bulkStatus = useMutation({
    mutationFn: async ({ ids, isActive }: { ids: string[]; isActive: boolean }) => {
      await Promise.all(ids.map((id) => api(`${config.endpoint}/${id}`, { method: "PATCH", body: JSON.stringify({ is_active: isActive }) })));
    },
    onSuccess: () => {
      setSelectedIds([]);
      qc.invalidateQueries({ queryKey: ["master"] });
      qc.invalidateQueries({ queryKey: ["master-lookups"] });
      toast({ title: "Bulk update complete", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not complete the bulk update", description: parseError(error), tone: "error" }),
  });

  const restore = useMutation({
    mutationFn: (row: MasterRecord) => api(`${config.endpoint}/${row.id}/restore`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["master"] });
      qc.invalidateQueries({ queryKey: ["master-lookups"] });
      toast({ title: `${config.singularLabel} restored`, tone: "success" });
    },
    onError: (error) => toast({ title: `Could not restore ${config.singularLabel.toLowerCase()}`, description: parseError(error), tone: "error" }),
  });

  const merge = useMutation({
    mutationFn: ({ sourceId, targetId }: { sourceId: string; targetId: string }) => api(`${config.endpoint}/${sourceId}/merge/${targetId}`, { method: "POST" }),
    onSuccess: () => {
      setMergeRow(undefined);
      setMergeTargetId("");
      qc.invalidateQueries({ queryKey: ["master"] });
      qc.invalidateQueries({ queryKey: ["master-lookups"] });
      toast({ title: `Marked as duplicate`, description: "The duplicate record has been deactivated. Its history is not moved to the target.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not mark as duplicate", description: parseError(error), tone: "error" }),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      await Promise.all(ids.map((id) => api(`${config.endpoint}/${id}`, { method: "DELETE" })));
    },
    onSuccess: () => {
      setSelectedIds([]);
      qc.invalidateQueries({ queryKey: ["master"] });
      qc.invalidateQueries({ queryKey: ["master-lookups"] });
      toast({ title: "Selected records deleted", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not delete selected records", description: parseError(error), tone: "error" }),
  });

  const visibleIds = rows.map((row) => row.id);
  const summaryItems: SummaryCardItem[] = [
    { key: "active-master", label: "Active master", value: LABELS[master] },
    { key: "records", label: "Records", value: totalRecords },
    { key: "duplicate-identity", label: "Duplicate identity", value: config.duplicateIdentityRules?.[0] ?? "Registry driven duplicate detection", tone: "success" },
  ];

  return (
    <AppShell>
      <PageHeader
        title="Masters"
        description="Maintain products, retailers, competitors, doctors, hospitals, territories, workforce masters and company controls in one connected workspace."
        actions={
          <>
            {master === "products" && (
              <Link href="/admin/product-prices">
                <Button variant="secondary">Manage Product Prices →</Button>
              </Link>
            )}
            <Button variant="secondary" onClick={() => setImportDialogOpen(true)}><Upload size={16} /> Import CSV / Excel</Button>
            <Button variant="secondary" onClick={() => downloadMasterFile(master, "export").then(() => toast({ title: "CSV export started", tone: "success" })).catch((error) => toast({ title: "Export failed", description: parseError(error), tone: "error" }))}><Download size={16} /> Export CSV</Button>
            <Button variant="secondary" onClick={() => downloadMasterFile(master, "export_xlsx").then(() => toast({ title: "Excel export started", tone: "success" })).catch((error) => toast({ title: "Export failed", description: parseError(error), tone: "error" }))}><Download size={16} /> Export Excel</Button>
            <Button onClick={() => { setEditing(undefined); setDrawer(true); }}><Plus size={16} /> Add {master === "retailers" && partyFilter === "stockist" ? "Stockist" : LABELS[master]}</Button>
          </>
        }
      />
      <MasterSwitcher active={master} onSelect={selectMaster} partyFilter={partyFilter} onSelectPartyFilter={setPartyFilter} />
      <SummaryCards items={summaryItems} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        {master === "retailers" ? (
          <div className="flex flex-wrap gap-2">
            {(["all", "chemist", "stockist"] as const).map((kind) => (
              <Button key={kind} variant={partyFilter === kind ? "primary" : "secondary"} onClick={() => setPartyFilter(kind)}>
                {kind === "all" ? "All Parties" : kind === "chemist" ? "Chemists / Retailers" : "Stockists / Distributors"}
              </Button>
            ))}
          </div>
        ) : (
          <div />
        )}
        <Button variant="secondary" onClick={() => qc.invalidateQueries({ queryKey: ["master"] })}><RefreshCw size={16} /> Refresh</Button>
      </div>
      <MasterDataTable
        masterKey={master}
        title={`${LABELS[master]} Master`}
        rows={
          master === "retailers" && partyFilter !== "all"
            ? rows.filter((r) => {
                const t = String(r.retailer_type ?? "").toLowerCase();
                const isStockist = t.includes("stockist") || t.includes("distributor");
                return partyFilter === "stockist" ? isStockist : !isStockist;
              })
            : rows
        }
        search={search}
        selectedIds={selectedIds}
        lookups={lookups}
        statusFilter={statusFilter}
        includeDeleted={includeDeleted}
        page={page}
        size={PAGE_SIZE}
        total={totalRecords}
        onSearch={setSearch}
        onStatusFilterChange={setStatusFilter}
        onIncludeDeletedChange={setIncludeDeleted}
        onPageChange={setPage}
        onEdit={(row) => { setEditing(row); setDrawer(true); }}
        onDelete={(row) => setDeleteRow(row)}
        onToggleStatus={(row) => statusMutation.mutate({ row, isActive: !row.is_active })}
        onAudit={(row) => window.location.assign(`/admin/users?tab=audit-logs&entity_id=${row.id}`)}
        onRestore={(row) => restore.mutate(row)}
        onMerge={(row) => { setMergeRow(row); setMergeTargetId(""); }}
        onToggleRow={(rowId) => setSelectedIds((current) => current.includes(rowId) ? current.filter((id) => id !== rowId) : [...current, rowId])}
        onToggleAll={() => setSelectedIds((current) => current.length === visibleIds.length ? [] : visibleIds)}
        onBulkAction={(action) => {
          if (!selectedIds.length) return;
          if (action === "activate") return bulkStatus.mutate({ ids: selectedIds, isActive: true });
          if (action === "deactivate") return bulkStatus.mutate({ ids: selectedIds, isActive: false });
          bulkDeleteMutation.mutate(selectedIds);
        }}
      />
      <MasterEditDrawer master={master} open={drawer} record={editing} onClose={() => setDrawer(false)} onSave={(values) => save.mutate(values)} />
      <MasterImportDialog
        master={master}
        open={importDialogOpen}
        onClose={() => setImportDialogOpen(false)}
        onImportSuccess={(result: MasterImportResult) => {
          qc.invalidateQueries({ queryKey: ["master"] });
          qc.invalidateQueries({ queryKey: ["master-lookups"] });
          toast({ title: "Import complete", description: `${result.created ?? 0} created, ${result.updated ?? 0} updated`, tone: "success" });
        }}
      />
      <ConfirmDialog open={Boolean(deleteRow)} title="Soft delete record?" description={`The ${config.singularLabel.toLowerCase()} can be restored later, and historical survey data remains intact.`} confirmLabel="Delete" tone="danger" onCancel={() => setDeleteRow(undefined)} onConfirm={() => { if (deleteRow) remove.mutate(deleteRow); setDeleteRow(undefined); setSelectedIds((current) => current.filter((id) => id !== deleteRow?.id)); }} />
      {mergeRow && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-5 shadow-soft">
            <h2 className="text-lg font-black text-brand-900">Mark "{String(mergeRow.name ?? "record")}" as a duplicate</h2>
            <p className="mt-1 text-sm text-slate-500">
              This deactivates the duplicate record and audit-logs a pointer to the record you keep. It does not move visits, orders or other history from the duplicate to the kept record.
            </p>
            <label className="mt-4 block text-sm">
              <span className="text-xs text-slate-500">Keep this {config.singularLabel.toLowerCase()} instead</span>
              <select value={mergeTargetId} onChange={(event) => setMergeTargetId(event.target.value)}>
                <option value="">Select the record to keep...</option>
                {rows.filter((row) => row.id !== mergeRow.id).map((row) => (
                  <option key={row.id} value={row.id}>{String(row.name ?? row.id)}</option>
                ))}
              </select>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setMergeRow(undefined)}>Cancel</Button>
              <Button
                type="button"
                disabled={!mergeTargetId || merge.isPending}
                onClick={() => merge.mutate({ sourceId: mergeRow.id, targetId: mergeTargetId })}
              >
                {merge.isPending ? "Saving..." : "Mark as Duplicate"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function MastersPage() {
  return (
    <Suspense fallback={<AppShell><Card className="p-6 text-sm text-slate-500">Loading masters workspace...</Card></AppShell>}>
      <MastersPageContent />
    </Suspense>
  );
}