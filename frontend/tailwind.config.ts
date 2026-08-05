import type { Config } from "tailwindcss";

/** Every color below resolves through a CSS custom property instead of a literal hex, so a
 * single `[data-theme="dark"]` block in globals.css can redefine the whole palette (see the
 * "inverted ramp" comment there) without touching any of the ~100 files that already use
 * `bg-slate-*` / `text-brand-*` / etc. directly. `opacityValue` is Tailwind's own hook for
 * slash-opacity modifiers (`bg-slate-50/70`) -- must stay wired through or those stop working. */
function themed(variableName: string) {
  // Tailwind supports function values for colors at runtime (its own hook for opacity
  // modifiers), but @types/tailwindcss's `Config` type doesn't declare that signature --
  // cast through `unknown` so the (correct, documented) runtime shape still type-checks.
  const fn = ({ opacityValue }: { opacityValue?: string }) =>
    opacityValue === undefined ? `rgb(var(${variableName}))` : `rgb(var(${variableName}) / ${opacityValue})`;
  return fn as unknown as string;
}

function themedScale(prefix: string) {
  return {
    50: themed(`${prefix}-50`),
    100: themed(`${prefix}-100`),
    200: themed(`${prefix}-200`),
    300: themed(`${prefix}-300`),
    400: themed(`${prefix}-400`),
    500: themed(`${prefix}-500`),
    600: themed(`${prefix}-600`),
    700: themed(`${prefix}-700`),
    800: themed(`${prefix}-800`),
    900: themed(`${prefix}-900`),
    950: themed(`${prefix}-950`),
  };
}

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Full 11-stop ramps (previously brand only had 5 stops; code already referenced
        // brand-700/800/950 which resolved to nothing). All six families are theme-reversible.
        brand: themedScale("--color-brand"),
        slate: themedScale("--color-slate"),
        emerald: themedScale("--color-emerald"),
        rose: themedScale("--color-rose"),
        amber: themedScale("--color-amber"),
        sky: themedScale("--color-sky"),

        // Semantic layer for new components (PageHeader, SummaryCards, FilterBar, etc.) to
        // opt into instead of raw Tailwind grays -- existing components keep working unchanged
        // via the families above, this is additive.
        ink: {
          primary: themed("--text-primary"),
          secondary: themed("--text-secondary"),
          muted: themed("--text-muted"),
          disabled: themed("--text-disabled"),
          inverse: themed("--text-inverse"),
        },
        surface: {
          DEFAULT: themed("--bg-surface"),
          elevated: themed("--bg-surface-elevated"),
          muted: themed("--bg-muted"),
          app: themed("--bg-app"),
        },
        line: {
          DEFAULT: themed("--border-default"),
          subtle: themed("--border-subtle"),
          strong: themed("--border-strong"),
          focus: themed("--border-focus"),
        },
      },
      boxShadow: {
        soft: "0 12px 35px rgba(15, 61, 54, 0.08)",
        elevated: "0 20px 45px rgba(15, 23, 42, 0.18)",
        glow: "0 0 0 3px rgba(24, 166, 135, 0.12), 0 12px 28px rgba(15, 61, 54, 0.16)",
      },
    },
  },
  plugins: [],
};

export default config;
