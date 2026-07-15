const parseFlag = (value: string | undefined, fallback = false) => {
  if (value === undefined) return fallback;
  return value.trim().toLowerCase() === "true";
};

export const featureFlags = {
  workforceHierarchy: parseFlag(process.env.NEXT_PUBLIC_FEATURE_WORKFORCE_HIERARCHY, false),
} as const;

export function isFeatureEnabled(flag: keyof typeof featureFlags) {
  return featureFlags[flag];
}
