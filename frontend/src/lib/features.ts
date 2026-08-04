const parseFlag = (value: string | undefined, fallback = false) => {
  if (value === undefined) return fallback;
  return value.trim().toLowerCase() === "true";
};

export const featureFlags = {
  // Defaults to true: the unified Users & Employees workspace (directory, hierarchy,
  // permission matrix, sessions, audit logs) is the one supported path -- the legacy
  // plain Users screen only remains as a fallback for accounts without workforce.view.
  workforceHierarchy: parseFlag(process.env.NEXT_PUBLIC_FEATURE_WORKFORCE_HIERARCHY, true),
} as const;

export function isFeatureEnabled(flag: keyof typeof featureFlags) {
  return featureFlags[flag];
}
