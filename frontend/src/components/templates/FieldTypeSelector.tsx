import type { FieldType } from "@/types/template";

const FIELD_TYPES: Array<{ key: FieldType; label: string }> = [
  { key: "text", label: "Text" },
  { key: "number", label: "Number" },
  { key: "phone", label: "Phone" },
  { key: "dropdown", label: "Dropdown" },
  { key: "multi_select", label: "Multi-select" },
  { key: "date", label: "Date" },
  { key: "textarea", label: "Textarea" },
  { key: "boolean", label: "Boolean" },
  { key: "currency", label: "Currency / MRP" },
  { key: "gps", label: "GPS" },
  { key: "file", label: "File" },
];

export function FieldTypeSelector({ value, onChange, name }: { value: FieldType; onChange: (value: FieldType) => void; name?: string }) {
  return (
    <select name={name} value={value} onChange={(event) => onChange(event.target.value as FieldType)}>
      {FIELD_TYPES.map((type) => (
        <option key={type.key} value={type.key}>
          {type.label}
        </option>
      ))}
    </select>
  );
}
