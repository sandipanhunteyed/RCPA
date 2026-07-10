import { AUTO_MAPPING_LABELS } from "@/lib/templatePresentation";

const mappings = ["", "retailer.name", "retailer.phone", "territory.area", "competitor.1.name", "competitor.1.mrp", "competitor.2.name", "competitor.2.mrp", "competitor.3.name", "competitor.3.mrp", "doctor.name", "doctor.speciality", "doctor.degree", "hospital.name"];

export function FieldMappingSelector({ value, onChange, name }: { value?: string; onChange: (value: string) => void; name?: string }) {
  return (
    <select name={name} defaultValue={value ?? ""} onChange={(event) => onChange(event.target.value)}>
      {mappings.map((item) => (
        <option key={item} value={item}>
          {AUTO_MAPPING_LABELS[item] ?? (item || "No mapping")}
        </option>
      ))}
    </select>
  );
}
