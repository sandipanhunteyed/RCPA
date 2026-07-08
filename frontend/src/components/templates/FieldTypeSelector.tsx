import type { FieldType } from "@/types/template";

export function FieldTypeSelector({ value, onChange, name }: { value: FieldType; onChange: (value: FieldType) => void; name?: string }) {
  const types: FieldType[] = ["text", "number", "phone", "dropdown", "multi_select", "date", "textarea", "boolean", "currency", "gps", "file"];
  return <select name={name} defaultValue={value} onChange={(event) => onChange(event.target.value as FieldType)}>{types.map((type) => <option key={type} value={type}>{type}</option>)}</select>;
}