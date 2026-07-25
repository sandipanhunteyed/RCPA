"use client";

export type TabBarItem = { key: string; label: string; badge?: string };

/** Generic tab selector, styled after the section-nav "card row" idiom already used by the
 * Survey Template Builder (rounded button row, active state highlighted) -- there was no
 * existing shared &lt;Tabs&gt; primitive in the app, so this is extracted as new, reusable UI
 * infrastructure rather than duplicated per builder. */
export function TabBar({ items, activeKey, onChange }: { items: TabBarItem[]; activeKey: string; onChange: (key: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2 overflow-x-auto" role="tablist">
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.key)}
            className={`min-w-max rounded-xl px-4 py-2.5 text-left text-sm font-black transition ${
              active ? "bg-brand-600 text-white shadow-soft" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800"
            }`}
          >
            {item.label}
            {item.badge && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${active ? "bg-white/20" : "bg-white"}`}>{item.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
