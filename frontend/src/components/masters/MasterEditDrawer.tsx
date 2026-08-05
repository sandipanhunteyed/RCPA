"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { LoaderCircle, LocateFixed, MapPin, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { SlideOverDrawer } from "@/components/shared/SlideOverDrawer";
import { api } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import { captureLocation, GeoCaptureError, geoErrorMessage } from "@/lib/geo";
import { getMasterConfig, type MasterFormField, type MasterKey, type RelationSource } from "@/lib/masterRegistry";
import { getMasterRelationConfig } from "@/lib/masterRelationRegistry";
import { buildMasterOption, dedupeMasterOptions } from "@/lib/masterSourceRegistry";
import type { MasterRecord } from "@/types/master";

type TerritoryLookupOption = { pincode: string; area: string; city?: string; district?: string; state?: string; region?: string; zone?: string };
type TerritoryLookup = TerritoryLookupOption & { options: TerritoryLookupOption[] };

const RELATION_SOURCE_TO_OPTIONS_SOURCE: Record<RelationSource, Parameters<typeof buildMasterOption>[0]> = {
  products: "product_master",
  companies: "company_master",
  territories: "territory_master",
  specialities: "speciality_master",
  degrees: "degree_master",
  hospitals: "hospital_master",
  zones: "zone_master",
  regions: "region_master",
  doctors: "doctor_master",
  retailers: "retailer_master",
  beats: "beat_master",
  practice_locations: "practice_location_master",
};

function createInitialValues(fields: MasterFormField[], record?: MasterRecord) {
  return fields.reduce<Record<string, string>>((acc, field) => {
    acc[field.name] = String(record?.[field.name] ?? "");
    return acc;
  }, {});
}

function toLookupMap(items: MasterRecord[]) {
  return Object.fromEntries(items.map((item) => [item.id, item])) as Record<string, MasterRecord>;
}

function applyTerritorySnapshot(values: Record<string, string>, territory?: MasterRecord, lookup?: TerritoryLookupOption) {
  if (territory) {
    return {
      ...values,
      pincode: String(territory.pincode ?? values.pincode ?? ""),
      area: String(territory.area ?? values.area ?? ""),
      city: String(territory.city ?? values.city ?? ""),
      district: String(territory.district ?? values.district ?? ""),
      state: String(territory.state ?? values.state ?? ""),
      zone_name: String(territory.zone_name ?? territory.zone ?? values.zone_name ?? ""),
      region_name: String(territory.region_name ?? territory.region ?? values.region_name ?? ""),
    };
  }
  if (lookup) {
    return {
      ...values,
      pincode: lookup.pincode ?? values.pincode,
      area: lookup.area ?? values.area,
      city: lookup.city ?? values.city,
      district: lookup.district ?? values.district,
      state: lookup.state ?? values.state,
    };
  }
  return values;
}

function hasTerritorySnapshotChanges(current: Record<string, string>, next: Record<string, string>) {
  const keys: Array<keyof Record<string, string>> = [
    "pincode",
    "area",
    "city",
    "district",
    "state",
    "zone_name",
    "region_name",
  ];

  return keys.some((key) => (current[key] ?? "") !== (next[key] ?? ""));
}

function sectionGroups(fields: MasterFormField[]) {
  return fields.reduce<Record<string, MasterFormField[]>>((acc, field) => {
    acc[field.section] = [...(acc[field.section] ?? []), field];
    return acc;
  }, {});
}

export function MasterEditDrawer({
  open,
  master,
  record,
  onClose,
  onSave,
}: {
  open: boolean;
  master?: MasterKey;
  record?: MasterRecord;
  onClose: () => void;
  onSave: (values: Partial<MasterRecord>) => void;
}) {
  const config = getMasterConfig(master ?? "products");
  const fields = config.formFields;
  const grouped = useMemo(() => sectionGroups(fields), [fields]);
  const [values, setValues] = useState<Record<string, string>>(() => createInitialValues(fields, record));
  const [isActive, setIsActive] = useState(record?.is_active ?? true);
  const [lookupOptions, setLookupOptions] = useState<TerritoryLookupOption[]>([]);
  const [lookupWarning, setLookupWarning] = useState<string>();
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [capturingLocation, setCapturingLocation] = useState(false);
  const [captureError, setCaptureError] = useState<string>();

  const relationSources = useMemo(
    () => Array.from(new Set(fields.map((field) => field.relationSource).filter(Boolean))) as RelationSource[],
    [fields],
  );

  const relationQueries = useQueries({
    queries: relationSources.map((source) => ({
      queryKey: ["master-edit-relations", master, source, open ? "open" : "closed"],
      queryFn: () => {
        const relation = getMasterRelationConfig(source);
        return api(`${relation.endpoint}?size=200&is_active=true`);
      },
      enabled: open && relationSources.length > 0,
      refetchOnMount: "always",
      retry: 1,
    })),
  });

  const relationRecordsBySource = useMemo(
    () =>
      Object.fromEntries(
        relationSources.map((source, index) => [source, normalizeApiList<MasterRecord>(relationQueries[index]?.data)]),
      ) as Partial<Record<RelationSource, MasterRecord[]>>,
    [relationQueries, relationSources],
  );

  const relationMaps = useMemo(
    () =>
      Object.fromEntries(
        relationSources.map((source) => [source, toLookupMap(relationRecordsBySource[source] ?? [])]),
      ) as Partial<Record<RelationSource, Record<string, MasterRecord>>>,
    [relationRecordsBySource, relationSources],
  );

  useEffect(() => {
    setValues(createInitialValues(fields, record));
    setIsActive(record?.is_active ?? true);
    setLookupOptions([]);
    setLookupWarning(undefined);
    setIsLookingUp(false);
  }, [fields, record, open]);

  useEffect(() => {
    if (!open) return;
    const territoryId = values.territory_id?.trim();
    if (!territoryId) return;
    const territory = relationMaps.territories?.[territoryId];
    if (territory) {
      setValues((current) => {
        const next = applyTerritorySnapshot(current, territory);
        return hasTerritorySnapshotChanges(current, next) ? next : current;
      });
    }
  }, [open, values.territory_id, relationMaps.territories]);

  useEffect(() => {
    if (!open || master !== "territories") return;
    const pincode = values.pincode?.trim() ?? "";
    if (!pincode) {
      setLookupOptions([]);
      setLookupWarning(undefined);
      return;
    }
    if (!/^\d{0,6}$/.test(pincode)) {
      setLookupWarning("Pincode must contain digits only.");
      setLookupOptions([]);
      return;
    }
    if (pincode.length < 6) {
      setLookupWarning(undefined);
      setLookupOptions([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      setIsLookingUp(true);
      setLookupWarning(undefined);
      try {
        const result = await api<TerritoryLookup>(`/territories/pincode/${pincode}`);
        const options = result.options ?? [];
        setLookupOptions(options);
        if (options.length > 0) {
          setValues((current) => {
            const next = applyTerritorySnapshot(current, undefined, options[0]);
            return hasTerritorySnapshotChanges(current, next) ? next : current;
          });
        }
      } catch (error) {
        setLookupOptions([]);
        setLookupWarning(error instanceof Error ? error.message : "Pincode lookup failed. You can still enter the area manually.");
      } finally {
        setIsLookingUp(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [master, open, values.pincode]);

  async function handleCaptureLocation() {
    setCapturingLocation(true);
    setCaptureError(undefined);
    try {
      const result = await captureLocation();
      setValues((current) => ({
        ...current,
        latitude: String(result.latitude),
        longitude: String(result.longitude),
        location_accuracy_meters: String(Math.round(result.accuracy)),
        location_source: "gps",
      }));
    } catch (error) {
      setCaptureError(error instanceof GeoCaptureError ? geoErrorMessage(error.kind) : "Could not capture your current location.");
    } finally {
      setCapturingLocation(false);
    }
  }

  return (
    <SlideOverDrawer
      open={open}
      title={`${record ? "Edit" : "Add"} ${config.singularLabel}`}
      description="Maintain connected, searchable master data for field workflows."
      onClose={onClose}
      width="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="master-edit-form">Save Master</Button>
        </div>
      }
    >
        <form
          id="master-edit-form"
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            const payload: Partial<MasterRecord> = { is_active: isActive };
            for (const field of fields) {
              if (field.type === "readonly") continue;
              const raw = values[field.name];
              if (field.type === "boolean") {
                payload[field.name] = raw === "true";
                continue;
              }
              if (raw === undefined || raw === "") continue;
              payload[field.name] = raw.trim();
            }
            onSave(payload);
          }}
        >
          {Object.entries(grouped).map(([section, sectionFields]) => (
            <section key={section} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <h3 className="mb-3 font-black text-brand-900">{section}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {sectionFields.map((field) => {
                  const wide = field.type === "textarea" || field.name === "departments" || field.name === "address" || field.name === "description";
                  const relationQueryIndex = field.relationSource ? relationSources.indexOf(field.relationSource) : -1;
                  const relationQuery = relationQueryIndex >= 0 ? relationQueries[relationQueryIndex] : undefined;
                  const relationConfig = field.relationSource ? getMasterRelationConfig(field.relationSource) : undefined;
                  const relationOptions = field.relationSource
                    ? dedupeMasterOptions(
                        (relationRecordsBySource[field.relationSource] ?? []).map((item) =>
                          buildMasterOption(RELATION_SOURCE_TO_OPTIONS_SOURCE[field.relationSource!], item),
                        ),
                        RELATION_SOURCE_TO_OPTIONS_SOURCE[field.relationSource],
                      )
                    : [];

                  return (
                    <div key={field.name} className={wide ? "md:col-span-2" : ""}>
                      <label>{field.label}</label>
                      {field.type === "select" ? (
                        <select
                          value={values[field.name] ?? ""}
                          onChange={(event) => {
                            const next = event.target.value;
                            setValues((current) => {
                              let updated = { ...current, [field.name]: next };
                              if (field.name === "territory_id" && next) {
                                const territory = relationMaps.territories?.[next];
                                updated = applyTerritorySnapshot(updated, territory);
                              }
                              return updated;
                            });
                          }}
                          required={field.required}
                        >
                          <option value="">Select {field.label}</option>
                          {relationOptions.map((option, index) => (
                            <option key={`${field.name}:${option.value}:${index}`} value={option.value}>
                              {option.label}{option.secondaryLabel ? ` - ${option.secondaryLabel}` : ""}
                            </option>
                          ))}
                        </select>
                      ) : field.type === "select-static" ? (
                        <select
                          value={values[field.name] ?? ""}
                          onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                          required={field.required}
                        >
                          <option value="">Select {field.label}</option>
                          {(field.staticOptions ?? []).map((option) => (
                            <option key={`${field.name}:${option.value}`} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      ) : field.type === "boolean" ? (
                        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold normal-case tracking-normal text-slate-700">
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={values[field.name] === "true"}
                            onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.checked ? "true" : "false" }))}
                          />
                          {field.label}
                        </label>
                      ) : field.type === "textarea" ? (
                        <textarea
                          name={field.name}
                          rows={4}
                          value={values[field.name] ?? ""}
                          onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                          placeholder={field.placeholder}
                          required={field.required}
                        />
                      ) : (
                        <input
                          name={field.name}
                          type={field.type === "email" ? "email" : field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "time" ? "time" : "text"}
                          inputMode={field.inputMode}
                          value={values[field.name] ?? ""}
                          onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                          placeholder={field.placeholder}
                          required={field.required}
                          readOnly={field.type === "readonly"}
                          className={field.type === "readonly" ? "bg-slate-100 text-slate-600 dark:bg-surface-muted dark:text-ink-muted" : undefined}
                        />
                      )}
                      {field.helperText ? <p className="mt-1 text-xs text-slate-500">{field.helperText}</p> : null}
                      {field.relationSource && relationQuery?.isLoading ? <p className="mt-1 text-xs text-slate-500">Loading {relationConfig?.label.toLowerCase()} options...</p> : null}
                      {field.relationSource && relationQuery?.isError ? <p className="mt-1 text-xs font-semibold text-rose-600">Could not load {relationConfig?.label.toLowerCase()} options. Please retry after refreshing the page.</p> : null}
                      {field.relationSource && !relationQuery?.isLoading && !relationQuery?.isError && relationOptions.length === 0 ? <p className="mt-1 text-xs text-amber-700">{relationConfig?.emptyMessage}</p> : null}
                      {(field.name === "phone" || field.name === "alternate_phone") && values[field.name] ? (
                        <div className="mt-2">
                          <PhoneActions phone={field.name === "phone" ? values[field.name] : values.phone} alternatePhone={field.name === "alternate_phone" ? values[field.name] : values.alternate_phone} entityType={config.singularLabel} entityName={values.name} compact />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {master === "territories" ? (
                <div className="mt-4 space-y-3 rounded-2xl border border-dashed border-slate-200 bg-white/80 p-4 dark:bg-surface/80">
                  <div className="flex items-center gap-2 text-sm font-bold text-brand-900"><MapPin size={16} /> Pincode lookup {isLookingUp ? <LoaderCircle size={15} className="animate-spin text-slate-500" /> : null}</div>
                  <p className="text-xs font-semibold text-slate-500">Enter a 6-digit Indian pincode to auto-fill area, city, district and state. Zone and Region should be selected from their own masters.</p>
                  {lookupOptions.length > 1 ? (
                    <div>
                      <label>Post office match</label>
                      <select
                        onChange={(event) =>
                          setValues((current) => {
                            const next = applyTerritorySnapshot(
                              current,
                              undefined,
                              lookupOptions[Number(event.target.value)],
                            );
                            return hasTerritorySnapshotChanges(current, next) ? next : current;
                          })
                        }
                        defaultValue="0"
                      >
                        {lookupOptions.map((option, index) => <option key={`${option.area}-${option.pincode}-${index}`} value={index}>{[option.area, option.city].filter(Boolean).join(", ")} - {option.pincode}</option>)}
                      </select>
                    </div>
                  ) : null}
                  {lookupWarning ? <p className="inline-flex items-center gap-2 text-xs font-bold text-amber-700"><TriangleAlert size={14} /> {lookupWarning}</p> : null}
                </div>
              ) : null}

              {master === "practice_locations" && section === "GPS & Geofence" ? (
                <div className="mt-4 space-y-3 rounded-2xl border border-dashed border-slate-200 bg-white/80 p-4 dark:border-line dark:bg-surface/80">
                  <div className="flex items-center gap-2 text-sm font-bold text-brand-900 dark:text-brand-200"><LocateFixed size={16} /> Capture current location</div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-ink-muted">
                    Stand at the practice location and capture your device's GPS position -- fills in Latitude, Longitude and Accuracy below. No map is configured for this deployment, so coordinates can also be entered directly (e.g. pasted from a maps app).
                  </p>
                  <Button type="button" variant="secondary" onClick={handleCaptureLocation} disabled={capturingLocation}>
                    {capturingLocation ? <LoaderCircle size={15} className="animate-spin" /> : <LocateFixed size={15} />}
                    {capturingLocation ? "Capturing..." : "Capture Current Location"}
                  </Button>
                  {captureError ? <p className="inline-flex items-center gap-2 text-xs font-bold text-amber-700"><TriangleAlert size={14} /> {captureError}</p> : null}
                </div>
              ) : null}
            </section>
          ))}

          {master === "products" && record ? (
            <section className="rounded-2xl border border-brand-100 bg-brand-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-black text-brand-900">Current Product Price</h3>
                  {record.current_mrp ? (
                    <p className="mt-1 text-sm text-slate-600">
                      MRP ₹{String(record.current_mrp)} · PTR ₹{String(record.current_ptr ?? "-")} · PTS ₹{String(record.current_pts ?? "-")}
                      {record.current_price_effective_from ? ` (effective from ${String(record.current_price_effective_from)})` : ""}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-slate-500">No active price set for this product yet.</p>
                  )}
                </div>
                <Link href={`/admin/product-prices?product=${record.id}`}>
                  <Button type="button" variant="secondary">Manage Prices</Button>
                </Link>
              </div>
            </section>
          ) : null}

          <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal text-slate-700 dark:border-line dark:bg-surface dark:text-ink-secondary"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} className="size-5" /> Active record</label>
        </form>
    </SlideOverDrawer>
  );
}