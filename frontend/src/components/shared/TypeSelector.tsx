"use client";

/** Generic controlled &lt;select&gt; over a caller-supplied option list, extracted from the Survey
 * Template Builder's FieldTypeSelector pattern. Kept generic over T instead of importing
 * Survey's FieldType (the two builders' type enums are disjoint value sets), so both a field's
 * type and its options source can reuse the same small component with different option lists. */
export function TypeSelector<T extends string>({
  value,
  onChange,
  options,
  name,
  id,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ key: T; label: string }>;
  name?: string;
  id?: string;
}) {
  return (
    <select id={id} name={name} value={value} onChange={(event) => onChange(event.target.value as T)}>
      {options.map((option) => (
        <option key={option.key} value={option.key}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
