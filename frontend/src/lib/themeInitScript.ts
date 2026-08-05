// Deliberately NOT "use client" -- theme.tsx is a client module, and a function exported from a
// "use client" file becomes an unpokable server reference when imported into a server component.
// app/layout.tsx (a server component) needs to call this directly to build the blocking inline
// script, so it lives in its own plain module. Kept dependency-free (runs before React/hydration).

export const STORAGE_KEY = "rcpa-theme";

export function themeInitScript() {
  return `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light");}catch(e){}})();`;
}
