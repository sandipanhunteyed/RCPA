export type ListEnvelope<T> =
  | T[]
  | {
      items?: T[] | null;
      data?: T[] | null;
      results?: T[] | null;
      records?: T[] | null;
      total?: number;
      page?: number;
      size?: number;
      [key: string]: unknown;
    }
  | null
  | undefined;

const LIST_KEYS = ["items", "data", "results", "records"] as const;

export function normalizeApiList<T>(response: unknown): T[] {
  if (Array.isArray(response)) return response as T[];
  if (!response || typeof response !== "object") return [];

  for (const key of LIST_KEYS) {
    const value = (response as Record<string, unknown>)[key];
    if (Array.isArray(value)) return value as T[];
  }

  if (process.env.NODE_ENV !== "production") {
    console.warn("Unsupported list response shape", response);
  }

  return [];
}

export function normalizeApiTotal<T>(response: unknown): number {
  if (Array.isArray(response)) return response.length;
  if (!response || typeof response !== "object") return 0;
  const total = (response as Record<string, unknown>).total;
  return typeof total === "number" ? total : normalizeApiList<T>(response).length;
}