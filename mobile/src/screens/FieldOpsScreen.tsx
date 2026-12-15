import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { api, getGpsCoords } from "../api/client";
import { COLORS, ui } from "../theme";

export function FieldOpsScreen() {
  const [nearby, setNearby] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [remRes, ordRes] = await Promise.allSettled([
        api<{ items: any[] }>("/reminders?size=20"),
        api<{ items: any[] }>("/orders?size=20"),
      ]);
      if (remRes.status === "fulfilled") setReminders(remRes.value?.items || []);
      if (ordRes.status === "fulfilled") setOrders(ordRes.value?.items || []);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function findNearby() {
    try {
      const gps = await getGpsCoords();
      const res = await api<{ items?: any[] } | any[]>(
        `/nearby?lat=${gps.latitude}&lon=${gps.longitude}&radius_km=15`
      );
      setNearby(Array.isArray(res) ? res : res?.items || []);
    } catch (e: any) {
      Alert.alert("Nearby Error", e?.message || "Could not fetch nearby locations");
    }
  }

  async function completeReminder(id: string) {
    try {
      await api(`/reminders/${id}/complete`, { method: "POST", body: JSON.stringify({}) });
      void load();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not complete reminder");
    }
  }

  return (
    <ScrollView style={ui.screen} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <View style={ui.card}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={ui.h2}>Nearby Doctors &amp; Chemists</Text>
          <TouchableOpacity style={ui.btnSec} onPress={findNearby}>
            <Text style={ui.btnSecText}>Scan GPS</Text>
          </TouchableOpacity>
        </View>
        {nearby.length === 0 ? (
          <Text style={ui.sub}>Tap &ldquo;Scan GPS&rdquo; to find doctors &amp; chemists near you.</Text>
        ) : (
          nearby.slice(0, 10).map((n, i) => (
            <View key={n.id || i} style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 }}>
              <Text style={{ fontWeight: "700", color: COLORS.text }}>{n.name || n.clinic_name}</Text>
              <Text style={ui.sub}>{n.entity_type || "Location"} · {n.distance_km ? `${Number(n.distance_km).toFixed(2)} km` : ""}</Text>
            </View>
          ))
        )}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>My Reminders ({reminders.length})</Text>
        {reminders.length === 0 ? (
          <Text style={ui.sub}>No reminders assigned.</Text>
        ) : (
          reminders.map((r) => (
            <View key={r.id} style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 }}>
              <Text style={{ fontWeight: "700", color: COLORS.text }}>{r.title}</Text>
              <Text style={ui.sub}>{r.priority} · {r.status}</Text>
              {r.status !== "completed" && (
                <TouchableOpacity style={[ui.btnSec, { marginTop: 6, alignSelf: "flex-start" }]} onPress={() => completeReminder(r.id)}>
                  <Text style={ui.btnSecText}>Mark Done</Text>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}
      </View>

      <View style={[ui.card, { marginBottom: 24 }]}>
        <Text style={ui.h2}>Recent Orders ({orders.length})</Text>
        {orders.length === 0 ? (
          <Text style={ui.sub}>No orders or permission restricted.</Text>
        ) : (
          orders.slice(0, 8).map((o) => (
            <View key={o.id} style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 }}>
              <Text style={{ fontWeight: "700", color: COLORS.text }}>{o.order_reference} · ₹{o.grand_total}</Text>
              <Text style={ui.sub}>{o.retailer_name} · {o.status}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}
