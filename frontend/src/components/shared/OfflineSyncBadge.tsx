"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { flushOfflineQueue, readOfflineQueue } from "@/lib/offlineSync";
import { toast } from "@/components/ui/toast";

export function OfflineSyncBadge() {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  async function runSync(silent = true) {
    setSyncing(true);
    try {
      const res = await flushOfflineQueue();
      setPending(res.remaining);
      if (!silent && res.syncedCount > 0) {
        toast({ title: `Synced ${res.syncedCount} offline record(s)`, tone: "success" });
      }
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    setPending(readOfflineQueue().length);

    const handleOnline = () => {
      setOnline(true);
      void runSync(false);
    };
    const handleOffline = () => setOnline(false);
    const handleQueueChange = () => setPending(readOfflineQueue().length);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("rcpa-offline-queue-change", handleQueueChange);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("rcpa-offline-queue-change", handleQueueChange);
    };
  }, []);

  if (online && pending === 0) return null;

  return (
    <button
      type="button"
      onClick={() => void runSync(false)}
      title={online ? "Sync pending offline records" : "Working offline — queued locally"}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
        online
          ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
          : "border-amber-300 bg-amber-50 text-amber-800"
      }`}
    >
      {syncing ? <RefreshCw size={12} className="animate-spin" /> : online ? <Cloud size={12} /> : <CloudOff size={12} />}
      <span>{!online ? `Offline (${pending})` : `Sync (${pending})`}</span>
    </button>
  );
}
