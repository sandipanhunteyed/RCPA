import { api } from "./api";

const QUEUE_KEY = "rcpa_offline_queue_v1";

export type OfflineQueueItem = {
  id: string;
  endpoint: string;
  method: "POST" | "PATCH";
  body: Record<string, unknown>;
  label: string;
  createdAt: string;
};

export function readOfflineQueue(): OfflineQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineQueueItem[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent("rcpa-offline-queue-change"));
}

export function newClientUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function submitWithOfflineSupport<T>(
  endpoint: string,
  body: Record<string, unknown>,
  label: string,
  method: "POST" | "PATCH" = "POST",
): Promise<{ synced: boolean; data?: T }> {
  const payload = { client_uuid: (body.client_uuid as string | undefined) || newClientUuid(), ...body };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const queue = readOfflineQueue();
    queue.push({ id: payload.client_uuid, endpoint, method, body: payload, label, createdAt: new Date().toISOString() });
    writeOfflineQueue(queue);
    return { synced: false };
  }
  try {
    const data = await api<T>(endpoint, { method, body: JSON.stringify(payload) });
    return { synced: true, data };
  } catch (err) {
    if (typeof navigator !== "undefined" && (!navigator.onLine || (err instanceof TypeError && /fetch|network/i.test(err.message)))) {
      const queue = readOfflineQueue();
      queue.push({ id: payload.client_uuid, endpoint, method, body: payload, label, createdAt: new Date().toISOString() });
      writeOfflineQueue(queue);
      return { synced: false };
    }
    throw err;
  }
}

export async function flushOfflineQueue(): Promise<{ syncedCount: number; remaining: number }> {
  const queue = readOfflineQueue();
  if (!queue.length || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return { syncedCount: 0, remaining: queue.length };
  }
  const remaining: OfflineQueueItem[] = [];
  let syncedCount = 0;
  for (const item of queue) {
    try {
      await api(item.endpoint, { method: item.method, body: JSON.stringify(item.body) });
      syncedCount += 1;
    } catch {
      remaining.push(item);
    }
  }
  writeOfflineQueue(remaining);
  return { syncedCount, remaining: remaining.length };
}
