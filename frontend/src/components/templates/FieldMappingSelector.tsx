import { getMasterAutofillMappings } from "@/lib/masterSourceRegistry";
import type { OptionsSource } from "@/types/template";

export function FieldMappingSelector({ value, onChange, name, source }: { value?: string; onChange: (value: string) => void; name?: string; source?: OptionsSource }) {
  const mappings = getMasterAutofillMappings(source);
  return (
    <select name={name} value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
      {mappings.map((item) => (
        <option key={item.key || "no-mapping"} value={item.key}>
          {item.label}
        </option>
      ))}
    </select>
  );
}
