import React, { useCallback, useEffect, useState } from "react";
import { Alert, Image, RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { api, getGpsCoords } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { COLORS, ui } from "../theme";

type StpDay = {
  id: string;
  tour_plan_id: string;
  territory_name?: string;
  beat_name?: string;
  doctor_name?: string;
  retailer_name?: string;
  planned_calls: number;
  planned_visits: number;
  execution_status: string;
};

export function HomeScreen({ onNavigateTab }: { onNavigateTab: (tab: "doctors" | "visits" | "ops" | "hr") => void }) {
  const { user } = useAuth();
  const [stp, setStp] = useState<StpDay[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [targets, setTargets] = useState<any[]>([]);
  const [company, setCompany] = useState<{ name?: string; brand_tagline?: string; logo_url?: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [stpRes, attRes, tgtRes, coRes] = await Promise.allSettled([
        api<StpDay[]>("/tour-plans/stp/today"),
        api<{ items: any[] }>(`/attendance/my?start_date=${today}&end_date=${today}&size=10`),
        api<any[]>(`/mr-targets?month=${month}`),
        user?.company_id ? api<any>(`/companies/${user.company_id}`) : Promise.resolve(null),
      ]);
      if (stpRes.status === "fulfilled") setStp(stpRes.value || []);
      if (attRes.status === "fulfilled") setAttendance(attRes.value?.items || []);
      if (tgtRes.status === "fulfilled") setTargets(Array.isArray(tgtRes.value) ? tgtRes.value : []);
      if (coRes.status === "fulfilled" && coRes.value) setCompany(coRes.value);
    } finally {
      setRefreshing(false);
    }
  }, [month, today, user?.company_id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function punch(action: "punch-in" | "punch-out") {
    try {
      const gps = await getGpsCoords();
      await api(`/attendance/${action}`, {
        method: "POST",
        body: JSON.stringify({
          latitude: gps.latitude,
          longitude: gps.longitude,
          accuracy_meters: gps.accuracy,
          device_imei: "MOBILE-APP-GPS",
        }),
      });
      Alert.alert("Success", `${action === "punch-in" ? "Punched In" : "Punched Out"} at ${gps.latitude}, ${gps.longitude}`);
      void load();
    } catch (e: any) {
      Alert.alert("Attendance Error", e?.message || "Could not punch attendance");
    }
  }

  async function completeStp(day: StpDay) {
    try {
      await api(`/tour-plans/${day.tour_plan_id}/days/${day.id}`, {
        method: "PATCH",
        body: JSON.stringify({ execution_status: "completed" }),
      });
      void load();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not update STP");
    }
  }

  const punchedIn = attendance.length > 0;

  return (
    <ScrollView
      style={ui.screen}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <View style={ui.card}>
        <View style={[ui.row, { justifyContent: "space-between", marginBottom: 6 }]}>
          <View style={[ui.row, { flex: 1 }]}>
            {company?.logo_url ? (
              <Image
                source={{ uri: company.logo_url }}
                style={{ width: 42, height: 42, borderRadius: 8, backgroundColor: "#F1F5F9" }}
                resizeMode="contain"
              />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={ui.h1}>{company?.name || "RCPA Field App"}</Text>
              <Text style={ui.sub}>{company?.brand_tagline || "Field Force"} · {user?.name}</Text>
            </View>
          </View>
        </View>
        <Text style={ui.sub}>{user?.email} · {today}</Text>
        <View style={[ui.row, { marginTop: 12 }]}>
          <TouchableOpacity style={[ui.btn, { flex: 1 }]} onPress={() => punch("punch-in")}>
            <Text style={ui.btnText}>{punchedIn ? "✓ Punched In (Update)" : "GPS Punch In"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[ui.btnSec, { flex: 1 }]} onPress={() => punch("punch-out")}>
            <Text style={ui.btnSecText}>GPS Punch Out</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>Quick Field Actions</Text>
        <View style={[ui.row, { flexWrap: "wrap" }]}>
          <TouchableOpacity style={ui.btnSec} onPress={() => onNavigateTab("doctors")}>
            <Text style={ui.btnSecText}>Doctor Call / Geotag</Text>
          </TouchableOpacity>
          <TouchableOpacity style={ui.btnSec} onPress={() => onNavigateTab("visits")}>
            <Text style={ui.btnSecText}>+ Retailer Visit (RCPA)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={ui.btnSec} onPress={() => onNavigateTab("ops")}>
            <Text style={ui.btnSecText}>Nearby &amp; Reminders</Text>
          </TouchableOpacity>
          <TouchableOpacity style={ui.btnSec} onPress={() => onNavigateTab("hr")}>
            <Text style={ui.btnSecText}>TA / Leave / DCR</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>Today&apos;s Tour Plan (STP)</Text>
        {stp.length === 0 ? (
          <Text style={ui.sub}>No STP scheduled for today.</Text>
        ) : (
          stp.map((d) => (
            <View
              key={d.id}
              style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10, marginTop: 8 }}
            >
              <Text style={{ fontWeight: "700", color: COLORS.text }}>
                {d.territory_name || "Field Work"} {d.beat_name ? `· ${d.beat_name}` : ""}
              </Text>
              <Text style={ui.sub}>
                {d.doctor_name ? `Dr: ${d.doctor_name} · ` : ""}
                {d.retailer_name ? `Chemist: ${d.retailer_name} · ` : ""}
                Status: {d.execution_status}
              </Text>
              {d.execution_status !== "completed" && (
                <TouchableOpacity style={[ui.btnSec, { marginTop: 6, alignSelf: "flex-start" }]} onPress={() => completeStp(d)}>
                  <Text style={ui.btnSecText}>Mark Completed</Text>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}
      </View>

      <View style={[ui.card, { marginBottom: 24 }]}>
        <Text style={ui.h2}>Monthly Targets ({month})</Text>
        {targets.length === 0 ? (
          <Text style={ui.sub}>No targets assigned for {month}.</Text>
        ) : (
          targets.slice(0, 5).map((t) => (
            <View key={t.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.border }}>
              <Text style={{ fontWeight: "600", color: COLORS.text }}>{t.product_name || "Product"}</Text>
              <Text style={{ color: COLORS.muted, fontSize: 13 }}>
                Target: {t.target_quantity} · Achieved: {t.received_quantity ?? 0}
              </Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}
