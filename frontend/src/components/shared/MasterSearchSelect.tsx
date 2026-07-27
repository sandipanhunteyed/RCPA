"use client";

import { useId, useMemo, useState } from "react";
import { Search } from "lucide-react";

export type MasterSearchOption = { id: string; label: string; hint?: string };

/** A dropdown backed by real master data with the four states every business-data picker in
 * this app needs to show honestly: loading, empty (no records exist yet), API error, and a
 * client-side search filter over whatever loaded. Never falls back to fabricated options.
 * The label is wired to the <select> specifically (not the search box) so screen readers and
 * getByLabelText-style lookups resolve to the actual value-bearing control. */
export function MasterSearchSelect({
  label,
  value,
  onChange,
  options,
  isLoading = false,
  isError = false,
  placeholder = "Not assigned",
  emptyMessage = "No records found yet.",
  errorMessage = "Could not load options. Please try again.",
  disabled = false,
  allowEmpty = true,
  required = false,
  id,
}: {
  label: string;
  value?: string | null;
  onChange: (value: string) => void;
  options: MasterSearchOption[];
  isLoading?: boolean;
  isError?: boolean;
  placeholder?: string;
  emptyMessage?: string;
  errorMessage?: string;
  disabled?: boolean;
  allowEmpty?: boolean;
  required?: boolean;
  id?: string;
}) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const [term, setTerm] = useState("");
  const filtered = useMemo(() => {
    const query = term.trim().toLowerCase();
    if (!query) return options;
    return options.filter((option) => `${option.label} ${option.hint ?? ""}`.toLowerCase().includes(query));
  }, [options, term]);

  return (
    <div className="block text-sm">
      <label className="text-xs text-slate-500" htmlFor={selectId}>
        {label}
      </label>
      {isLoading ? (
        <div className="mt-1 h-10 animate-pulse rounded-xl bg-slate-100" />
      ) : isError ? (
        <p className="mt-1 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{errorMessage}</p>
      ) : !options.length ? (
        <p className="mt-1 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-500">{emptyMessage}</p>
      ) : (
        <>
          <span className="relative mt-1 block">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" size={14} />
            <input
              className="pl-8 text-sm"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder={`Search ${label.toLowerCase()}...`}
              aria-label={`Search ${label}`}
              disabled={disabled}
            />
          </span>
          <select id={selectId} className="mt-2" value={value ?? ""} onChange={(event) => onChange(event.target.value)} disabled={disabled} required={required}>
            {allowEmpty && <option value="">{placeholder}</option>}
            {filtered.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          {!filtered.length && term ? <p className="mt-1 text-xs text-slate-400">No matches for &quot;{term}&quot;.</p> : null}
        </>
      )}
    </div>
  );
}
