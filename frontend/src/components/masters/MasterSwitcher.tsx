"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/shared/Tabs";
import { getMasterConfig, MASTER_KEYS, type MasterKey } from "@/lib/masterRegistry";

type MasterCategory = { key: string; label: string; masters: MasterKey[] };

// Every MASTER_KEYS entry must appear in exactly one category -- a test asserts this so the
// registry and this grouping can't silently drift apart as masters are added.
const MASTER_CATEGORIES: MasterCategory[] = [
  { key: "field-network", label: "Field Network", masters: ["territories", "beats", "retailers", "zones", "regions"] },
  { key: "medical", label: "Medical", masters: ["doctors", "practice_locations", "practice_schedules", "hospitals", "specialities", "degrees"] },
  { key: "commercial", label: "Commercial", masters: ["products", "competitors", "companies"] },
  { key: "workforce", label: "Workforce", masters: ["divisions", "designations"] },
  { key: "administration", label: "Administration", masters: ["leave_types", "holidays", "roles"] },
];

const LABELS = Object.fromEntries(MASTER_KEYS.map((key) => [key, getMasterConfig(key).label])) as Record<MasterKey, string>;

function MasterPill({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-w-max rounded-lg px-3.5 py-2 text-sm font-bold transition ${
        active ? "bg-brand-600 text-white shadow-soft" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800 dark:bg-surface-muted dark:text-ink-secondary dark:hover:bg-brand-950/50 dark:hover:text-brand-200"
      }`}
    >
      {label}
    </button>
  );
}

export function MasterSwitcher({
  active,
  onSelect,
  partyFilter = "all",
  onSelectPartyFilter,
}: {
  active: MasterKey;
  onSelect: (key: MasterKey) => void;
  partyFilter?: "all" | "chemist" | "stockist";
  onSelectPartyFilter?: (kind: "all" | "chemist" | "stockist") => void;
}) {
  const [query, setQuery] = useState("");
  const [categoryKey, setCategoryKey] = useState(() => MASTER_CATEGORIES.find((category) => category.masters.includes(active))?.key ?? MASTER_CATEGORIES[0].key);

  useEffect(() => {
    const owning = MASTER_CATEGORIES.find((category) => category.masters.includes(active));
    if (owning && owning.key !== categoryKey) setCategoryKey(owning.key);
    // Only re-sync when the externally-active master changes (e.g. sidebar deep link) --
    // not when the user is merely browsing categories without having picked a master yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return null;
    return MASTER_KEYS.filter((key) => LABELS[key].toLowerCase().includes(term));
  }, [query]);

  const activeCategory = MASTER_CATEGORIES.find((category) => category.key === categoryKey) ?? MASTER_CATEGORIES[0];

  return (
    <Card className="mb-5 p-3">
      <label className="relative block max-w-sm normal-case tracking-normal">
        <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
        <input className="pl-9" placeholder="Search masters..." value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search masters" />
      </label>

      <div className="mt-3 md:hidden">
        <select aria-label="Select master" value={active} onChange={(event) => onSelect(event.target.value as MasterKey)}>
          {MASTER_CATEGORIES.map((category) => (
            <optgroup key={category.key} label={category.label}>
              {category.masters.map((key) => (
                <option key={key} value={key}>{LABELS[key]}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="mt-3 hidden md:block">
        {filtered ? (
          filtered.length ? (
            <div className="flex flex-wrap gap-2">
              {filtered.map((key) => (
                <MasterPill key={key} label={LABELS[key]} active={key === active} onClick={() => { onSelect(key); setQuery(""); }} />
              ))}
            </div>
          ) : (
            <p className="text-sm font-semibold text-slate-500 dark:text-ink-muted">No masters match &quot;{query}&quot;.</p>
          )
        ) : (
          <>
            <Tabs items={MASTER_CATEGORIES.map((category) => ({ key: category.key, label: category.label }))} activeKey={categoryKey} onChange={setCategoryKey} />
            <div className="mt-3 flex flex-wrap gap-2">
              {activeCategory.masters.map((key) => (
                <MasterPill
                  key={key}
                  label={LABELS[key]}
                  active={key === active && !(key === "retailers" && partyFilter === "stockist")}
                  onClick={() => {
                    onSelect(key);
                    if (key === "retailers") onSelectPartyFilter?.("all");
                  }}
                />
              ))}
              {activeCategory.key === "field-network" && (
                <MasterPill
                  label="Stockists"
                  active={active === "retailers" && partyFilter === "stockist"}
                  onClick={() => {
                    onSelect("retailers");
                    onSelectPartyFilter?.("stockist");
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

export { MASTER_CATEGORIES };
