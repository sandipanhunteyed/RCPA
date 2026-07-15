"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { LoaderCircle, MapPin, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { api } from "@/lib/api";
import type { MasterRecord, Page } from "@/types/master";

type Field = { name: string; label: string; type?: string; section: string; required?: boolean; optionsSource?: "degrees" | "specialities" | "hospitals" | "territories" };
type TerritoryLookupOption = { pincode: string; area: string; city?: string; district?: string; state?: string; region?: string; zone?: string };
type TerritoryLookup = TerritoryLookupOption & { options: TerritoryLookupOption[] };

const labels: Record<string, string> = {
  products: "Product",
  retailers: "Retailer",
  competitors: "Competitor",
  doctors: "Doctor",
  hospitals: "Hospital / Clinic",
  territories: "Area / Territory",
  specialities: "Speciality",
  degrees: "Degree",
  companies: "Company",
  divisions: "Division",
  designations: "Designation",
  zones: "Zone",
  regions: "Region",
  roles: "Role",
};

const catalog: Record<string, Field[]> = {
  products: [
    { name: "name", label: "Product Name", section: "Product", required: true },
    { name: "sku", label: "Brand / SKU", section: "Product" },
    { name: "division", label: "Division", section: "Product" },
    { name: "category", label: "Category", section: "Product" },
    { name: "pack", label: "Pack", section: "Product" },
    { name: "strength", label: "Strength", section: "Product" },
    { name: "launch_date", label: "Launch Date", type: "date", section: "Product" },
    { name: "description", label: "Description", section: "Summary" },
  ],
  retailers: [
    { name: "name", label: "Retailer Name", section: "Identity", required: true },
    { name: "retailer_code", label: "Retailer Code", section: "Identity" },
    { name: "contact_person", label: "Contact Person", section: "Contact" },
    { name: "phone", label: "Phone", section: "Contact" },
    { name: "email", label: "Email", type: "email", section: "Contact" },
    { name: "gst", label: "GST", section: "Compliance" },
    { name: "drug_license", label: "Drug License", section: "Compliance" },
    { name: "address", label: "Address", section: "Location" },
    { name: "area", label: "Area", section: "Location" },
    { name: "city", label: "City", section: "Location" },
    { name: "state", label: "State", section: "Location" },
    { name: "pin", label: "PIN", section: "Location" },
    { name: "beat", label: "Beat", section: "Location" },
    { name: "remarks", label: "Remarks", section: "Summary" },
  ],
  doctors: [
    { name: "name", label: "Doctor Name", section: "Identity", required: true },
    { name: "doctor_code", label: "Doctor Code", section: "Identity" },
    { name: "degree_id", label: "Degree", section: "Clinical", type: "select", optionsSource: "degrees" },
    { name: "speciality_id", label: "Speciality", section: "Clinical", type: "select", optionsSource: "specialities" },
    { name: "registration_number", label: "Registration Number", section: "Clinical" },
    { name: "hospital_id", label: "Hospital / Clinic", section: "Practice", type: "select", optionsSource: "hospitals" },
    { name: "clinic", label: "Clinic", section: "Practice" },
    { name: "territory_id", label: "Area / Territory", section: "Practice", type: "select", optionsSource: "territories" },
    { name: "phone", label: "Phone", section: "Contact" },
    { name: "alternate_phone", label: "Alternate Phone", section: "Contact" },
    { name: "email", label: "Email", type: "email", section: "Contact" },
    { name: "address", label: "Address", section: "Location" },
    { name: "city", label: "City", section: "Location" },
    { name: "district", label: "District", section: "Location" },
    { name: "state", label: "State", section: "Location" },
    { name: "pincode", label: "Pincode", section: "Location" },
  ],
  hospitals: [
    { name: "name", label: "Hospital Name", section: "Identity", required: true },
    { name: "hospital_type", label: "Hospital Type", section: "Identity" },
    { name: "ownership", label: "Ownership", section: "Identity" },
    { name: "address", label: "Address", section: "Location" },
    { name: "area", label: "Area", section: "Location" },
    { name: "city", label: "City", section: "Location" },
    { name: "state", label: "State", section: "Location" },
    { name: "phone", label: "Phone", section: "Contact" },
    { name: "email", label: "Email", type: "email", section: "Contact" },
    { name: "departments", label: "Departments", section: "Clinical" },
  ],
  competitors: [
    { name: "name", label: "Competitor Name", section: "Product", required: true },
    { name: "company", label: "Company", section: "Product" },
    { name: "brand", label: "Brand", section: "Product" },
    { name: "product", label: "Product", section: "Product" },
    { name: "pack", label: "Pack", section: "Product" },
    { name: "strength", label: "Strength", section: "Product" },
    { name: "mrp", label: "MRP", type: "number", section: "Pricing" },
    { name: "ptr", label: "PTR", type: "number", section: "Pricing" },
    { name: "pts", label: "PTS", type: "number", section: "Pricing" },
    { name: "category", label: "Category", section: "Pricing" },
  ],
  territories: [
    { name: "pincode", label: "Pincode", section: "Hierarchy" },
    { name: "area", label: "Area", section: "Hierarchy" },
    { name: "city", label: "City", section: "Hierarchy" },
    { name: "district", label: "District", section: "Hierarchy" },
    { name: "state", label: "State", section: "Hierarchy" },
    { name: "region", label: "Region", section: "Hierarchy" },
    { name: "zone", label: "Zone", section: "Hierarchy" },
    { name: "name", label: "Territory", section: "Hierarchy", required: true },
    { name: "beat", label: "Beat", section: "Hierarchy" },
  ],
  companies: [
    { name: "name", label: "Company Name", section: "Company", required: true },
    { name: "code", label: "Company Code", section: "Company" },
    { name: "gst", label: "GST", section: "Compliance" },
    { name: "pan", label: "PAN", section: "Compliance" },
    { name: "address", label: "Address", section: "Contact" },
    { name: "phone", label: "Phone", section: "Contact" },
    { name: "email", label: "Email", type: "email", section: "Contact" },
    { name: "website", label: "Website", section: "Contact" },
  ],
  divisions: [
    { name: "name", label: "Division Name", section: "Division", required: true },
    { name: "code", label: "Division Code", section: "Division" },
    { name: "description", label: "Description", section: "Summary" },
  ],
  designations: [
    { name: "name", label: "Designation Name", section: "Designation", required: true },
    { name: "code", label: "Designation Code", section: "Designation" },
    { name: "description", label: "Description", section: "Summary" },
  ],
  zones: [
    { name: "name", label: "Zone Name", section: "Zone", required: true },
    { name: "code", label: "Zone Code", section: "Zone" },
    { name: "description", label: "Description", section: "Summary" },
  ],
  regions: [
    { name: "name", label: "Region Name", section: "Region", required: true },
    { name: "code", label: "Region Code", section: "Region" },
    { name: "description", label: "Description", section: "Summary" },
  ],
};

const fallback: Field[] = [
  { name: "name", label: "Name", section: "Basic", required: true },
  { name: "code", label: "Code", section: "Basic" },
  { name: "description", label: "Description", section: "Summary" },
];

function createInitialValues(fields: Field[], record?: MasterRecord) {
  return fields.reduce<Record<string, string>>((acc, field) => {
    acc[field.name] = String(record?.[field.name] ?? "");
    return acc;
  }, {});
}

function applyLookup(values: Record<string, string>, lookup?: TerritoryLookupOption) {
  if (!lookup) return values;
  return {
    ...values,
    area: lookup.area ?? values.area,
    city: lookup.city ?? values.city,
    district: lookup.district ?? values.district,
    state: lookup.state ?? values.state,
    region: lookup.region ?? values.region,
    zone: lookup.zone ?? values.zone,
    pincode: lookup.pincode ?? values.pincode,
  };
}

export function MasterEditDrawer({ open, master = "master", record, onClose, onSave }: { open: boolean; master?: string; record?: MasterRecord; onClose: () => void; onSave: (values: Partial<MasterRecord>) => void }) {
  const fields = useMemo(() => catalog[master] ?? fallback, [master]);
  const grouped = useMemo(() => fields.reduce<Record<string, Field[]>>((acc, field) => ({ ...acc, [field.section]: [...(acc[field.section] ?? []), field] }), {}), [fields]);
  const [values, setValues] = useState<Record<string, string>>(() => createInitialValues(fields, record));
  const [isActive, setIsActive] = useState(record?.is_active ?? true);
  const [lookupOptions, setLookupOptions] = useState<TerritoryLookupOption[]>([]);
  const [lookupWarning, setLookupWarning] = useState<string>();
  const [isLookingUp, setIsLookingUp] = useState(false);

  const selectSources = useMemo(() => Array.from(new Set(fields.map((field) => field.optionsSource).filter(Boolean))) as Field["optionsSource"][], [fields]);
  const lookupQueries = useQueries({
    queries: selectSources.map((source) => ({
      queryKey: ["master-drawer-options", master, source],
      queryFn: () => api<Page<MasterRecord>>(`/${source}?size=200`),
      enabled: open,
    })),
  });
  const lookupMap = Object.fromEntries(selectSources.map((source, index) => [source, lookupQueries[index]?.data?.items ?? []])) as Record<string, MasterRecord[]>;

  useEffect(() => {
    setValues(createInitialValues(fields, record));
    setIsActive(record?.is_active ?? true);
    setLookupOptions([]);
    setLookupWarning(undefined);
    setIsLookingUp(false);
  }, [fields, record, open]);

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
          setValues((current) => applyLookup(current, options[0]));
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

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-2xl overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div>
            <h2 className="text-xl font-black text-brand-900">{record ? "Edit" : "Add"} {labels[master] ?? master.replaceAll("-", " ")}</h2>
            <p className="muted-copy">Maintain clean, searchable master data for field workflows.</p>
          </div>
          <Button variant="ghost" onClick={onClose}><X size={18} /></Button>
        </div>
        <form className="space-y-5 p-5" onSubmit={(event) => {
          event.preventDefault();
          const payload: Partial<MasterRecord> = { is_active: isActive };
          fields.forEach((field) => {
            const raw = values[field.name]?.trim();
            if (raw) payload[field.name] = raw;
          });
          onSave(payload);
        }}>
          {Object.entries(grouped).map(([section, sectionFields]) => (
            <section key={section} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <h3 className="mb-3 font-black text-brand-900">{section}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {sectionFields.map((field) => {
                  const options = field.optionsSource ? lookupMap[field.optionsSource] ?? [] : [];
                  const isWide = field.name.includes("address") || field.name.includes("description") || field.name.includes("remarks");
                  return (
                    <div key={field.name} className={isWide ? "md:col-span-2" : ""}>
                      <label>{field.label}</label>
                      {field.type === "select" ? (
                        <select value={values[field.name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))} required={field.required}>
                          <option value="">Select {field.label}</option>
                          {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                        </select>
                      ) : (
                        <input
                          name={field.name}
                          type={field.type ?? "text"}
                          inputMode={field.name === "pincode" ? "numeric" : undefined}
                          maxLength={field.name === "pincode" ? 6 : undefined}
                          pattern={field.name === "pincode" ? "\\d{6}" : undefined}
                          value={values[field.name] ?? ""}
                          onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                          required={field.required}
                        />
                      )}
                      {(field.name === "phone" || field.name === "alternate_phone") && values[field.name] ? (
                        <PhoneActions phone={field.name === "phone" ? values[field.name] : values.phone} alternatePhone={field.name === "alternate_phone" ? values[field.name] : values.alternate_phone} entityType={labels[master] ?? "Record"} entityName={values.name} compact />
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {master === "territories" ? (
                <div className="mt-4 space-y-3 rounded-2xl border border-dashed border-slate-200 bg-white/80 p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-brand-900"><MapPin size={16} /> Pincode lookup {isLookingUp ? <LoaderCircle size={15} className="animate-spin text-slate-500" /> : null}</div>
                  <p className="text-xs font-semibold text-slate-500">Enter a 6-digit Indian pincode to auto-fill area, city, district, state, region, and zone. Manual edits are still allowed.</p>
                  {lookupOptions.length > 1 ? (
                    <div>
                      <label>Post office match</label>
                      <select onChange={(event) => setValues((current) => applyLookup(current, lookupOptions[Number(event.target.value)]))} defaultValue="0">
                        {lookupOptions.map((option, index) => <option key={`${option.area}-${option.pincode}-${index}`} value={index}>{[option.area, option.city].filter(Boolean).join(", ")} - {option.pincode}</option>)}
                      </select>
                    </div>
                  ) : null}
                  {lookupWarning ? <p className="inline-flex items-center gap-2 text-xs font-bold text-amber-700"><TriangleAlert size={14} /> {lookupWarning}</p> : null}
                </div>
              ) : null}
            </section>
          ))}
          <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal text-slate-700"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} className="size-5" /> Active record</label>
          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save Master</Button></div>
        </form>
      </aside>
    </div>
  );
}
