"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MasterRecord } from "@/types/master";

type Field = { name: string; label: string; type?: string; section: string };

const catalog: Record<string, Field[]> = {
  products: [
    { name: "name", label: "Product Name", section: "Product" }, { name: "sku", label: "Brand / SKU", section: "Product" }, { name: "division", label: "Division", section: "Product" }, { name: "category", label: "Category", section: "Product" }, { name: "pack", label: "Pack", section: "Product" }, { name: "strength", label: "Strength", section: "Product" }, { name: "launch_date", label: "Launch Date", type: "date", section: "Product" }, { name: "description", label: "Description", section: "Summary" }
  ],
  retailers: [
    { name: "name", label: "Retailer Name", section: "Identity" }, { name: "retailer_code", label: "Retailer Code", section: "Identity" }, { name: "contact_person", label: "Contact Person", section: "Contact" }, { name: "phone", label: "Phone", section: "Contact" }, { name: "email", label: "Email", type: "email", section: "Contact" }, { name: "gst", label: "GST", section: "Compliance" }, { name: "drug_license", label: "Drug License", section: "Compliance" }, { name: "address", label: "Address", section: "Location" }, { name: "area", label: "Area", section: "Location" }, { name: "city", label: "City", section: "Location" }, { name: "state", label: "State", section: "Location" }, { name: "pin", label: "PIN", section: "Location" }, { name: "beat", label: "Beat", section: "Location" }, { name: "remarks", label: "Remarks", section: "Summary" }
  ],
  doctors: [
    { name: "name", label: "Doctor Name", section: "Identity" }, { name: "doctor_code", label: "Doctor Code", section: "Identity" }, { name: "degree", label: "Degree", section: "Clinical" }, { name: "speciality", label: "Speciality", section: "Clinical" }, { name: "registration_number", label: "Registration Number", section: "Clinical" }, { name: "hospital", label: "Hospital", section: "Practice" }, { name: "clinic", label: "Clinic", section: "Practice" }, { name: "phone", label: "Phone", section: "Contact" }, { name: "email", label: "Email", type: "email", section: "Contact" }, { name: "address", label: "Address", section: "Location" }, { name: "birthday", label: "Birthday", type: "date", section: "Relationship" }, { name: "potential", label: "Potential", section: "Relationship" }, { name: "visit_frequency", label: "Visit Frequency", section: "Relationship" }
  ],
  hospitals: [
    { name: "name", label: "Hospital Name", section: "Identity" }, { name: "hospital_type", label: "Hospital Type", section: "Identity" }, { name: "ownership", label: "Ownership", section: "Identity" }, { name: "address", label: "Address", section: "Location" }, { name: "area", label: "Area", section: "Location" }, { name: "city", label: "City", section: "Location" }, { name: "state", label: "State", section: "Location" }, { name: "phone", label: "Phone", section: "Contact" }, { name: "email", label: "Email", type: "email", section: "Contact" }, { name: "departments", label: "Departments", section: "Clinical" }
  ],
  competitors: [
    { name: "name", label: "Competitor Name", section: "Product" }, { name: "company", label: "Company", section: "Product" }, { name: "brand", label: "Brand", section: "Product" }, { name: "product", label: "Product", section: "Product" }, { name: "pack", label: "Pack", section: "Product" }, { name: "strength", label: "Strength", section: "Product" }, { name: "mrp", label: "MRP", type: "number", section: "Pricing" }, { name: "ptr", label: "PTR", type: "number", section: "Pricing" }, { name: "pts", label: "PTS", type: "number", section: "Pricing" }, { name: "category", label: "Category", section: "Pricing" }
  ],
  territories: [
    { name: "name", label: "Territory", section: "Hierarchy" }, { name: "zone", label: "Zone", section: "Hierarchy" }, { name: "region", label: "Region", section: "Hierarchy" }, { name: "state", label: "State", section: "Hierarchy" }, { name: "district", label: "District", section: "Hierarchy" }, { name: "city", label: "City", section: "Hierarchy" }, { name: "area", label: "Area", section: "Hierarchy" }, { name: "beat", label: "Beat", section: "Hierarchy" }
  ],
  companies: [
    { name: "name", label: "Company Name", section: "Company" }, { name: "code", label: "Company Code", section: "Company" }, { name: "gst", label: "GST", section: "Compliance" }, { name: "pan", label: "PAN", section: "Compliance" }, { name: "address", label: "Address", section: "Contact" }, { name: "phone", label: "Phone", section: "Contact" }, { name: "email", label: "Email", type: "email", section: "Contact" }, { name: "website", label: "Website", section: "Contact" }
  ]
};

const fallback: Field[] = [
  { name: "name", label: "Name", section: "Basic" }, { name: "code", label: "Code", section: "Basic" }, { name: "description", label: "Description", section: "Summary" }
];

export function MasterEditDrawer({ open, master = "master", record, onClose, onSave }: { open: boolean; master?: string; record?: MasterRecord; onClose: () => void; onSave: (values: Partial<MasterRecord>) => void }) {
  if (!open) return null;
  const fields = catalog[master] ?? fallback;
  const grouped = fields.reduce<Record<string, Field[]>>((acc, field) => ({ ...acc, [field.section]: [...(acc[field.section] ?? []), field] }), {});
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-2xl overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div><h2 className="text-xl font-black text-brand-900">{record ? "Edit" : "Add"} {master.replaceAll("-", " ")}</h2><p className="muted-copy">Maintain clean, searchable master data for field workflows.</p></div>
          <Button variant="ghost" onClick={onClose}><X size={18} /></Button>
        </div>
        <form className="space-y-5 p-5" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); const values: Partial<MasterRecord> = { is_active: fd.get("is_active") === "on" }; fields.forEach((field) => { const raw = fd.get(field.name); if (raw !== null && String(raw).trim() !== "") values[field.name] = String(raw); }); onSave(values); }}>
          {Object.entries(grouped).map(([section, sectionFields]) => <section key={section} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">{section}</h3><div className="grid gap-3 md:grid-cols-2">{sectionFields.map((field) => <div key={field.name} className={field.name.includes("address") || field.name.includes("description") || field.name.includes("remarks") ? "md:col-span-2" : ""}><label>{field.label}</label><input name={field.name} type={field.type ?? "text"} defaultValue={String(record?.[field.name] ?? "")} required={field.name === "name"} /></div>)}</div></section>)}
          <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal text-slate-700"><input type="checkbox" name="is_active" defaultChecked={record?.is_active ?? true} className="size-5" /> Active record</label>
          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save Master</Button></div>
        </form>
      </aside>
    </div>
  );
}
