import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement matchMedia -- lib/theme.tsx (system-preference resolution) and any
// component using prefers-color-scheme need this stubbed globally, not per-test-file.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList;
}
