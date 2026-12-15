import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { COLORS, ui } from "../theme";

export function HrScreen() {
  const { user, signOut } = useAuth();
  const [fromPlace, setFromPlace] = useState("");
  const [toPlace, setToPlace] = useState("");
  const [distanceKm, setDistanceKm] = useState("10");
  const [taAmount, setTaAmount] = useState("150");
  const [daAmount, setDaAmount] = useState("200");
  const [taList, setTaList] = useState<any[]>([]);
  const [leaveReason, setLeaveReason] = useState("");
  const [dcrCounts, setDcrCounts] = useState({ calls: 0, visits: 0, ta: 0 });
  const [refreshing, setRefreshing] = useState(false);

  const today = new Date().toISOString().slice(0, 10);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [taRes, callsRes, visitsRes] = await Promise.allSettled([
        api<{ items?: any[] } | any[]>("/ta-expenses?size=20"),
        api<any[]>("/doctor-calls"),
        api<{ items: any[] }>(`/retailer-visits?visit_date_from=${today}&visit_date_to=${today}&size=50`),
      ]);
      const taItems = taRes.status === "fulfilled" ? (Array.isArray(taRes.value) ? taRes.value : taRes.value?.items || []) : [];
      setTaList(taItems);
      const callsCount = callsRes.status === "fulfilled" ? (callsRes.value || []).filter((c) => String(c.call_date || "").startsWith(today)).length : 0;
      const visitsCount = visitsRes.status === "fulfilled" ? (visitsRes.value?.items || []).length : 0;
      setDcrCounts({ calls: callsCount, visits: visitsCount, ta: taItems.length });
    } finally {
      setRefreshing(false);
    }
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitTa() {
    try {
      await api("/ta-expenses", {
        method: "POST",
        body: JSON.stringify({
          claim_date: today,
          travel_mode: "bike",
          from_place: fromPlace || null,
          to_place: toPlace || null,
          distance_km: Number(distanceKm || 0),
          ta_amount: Number(taAmount || 0),
          da_amount: Number(daAmount || 0),
          other_amount: 0,
        }),
      });
      Alert.alert("Submitted", "TA / Expense claim submitted.");
      setFromPlace("");
      setToPlace("");
      void load();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not submit TA");
    }
  }

  async function submitLeave() {
    if (!leaveReason.trim()) return;
    try {
      await api("/leave-requests", {
        method: "POST",
        body: JSON.stringify({
          start_date: today,
          end_date: today,
          reason: leaveReason.trim(),
        }),
      });
      Alert.alert("Submitted", "Leave request submitted for today.");
      setLeaveReason("");
    } catch (e: any) {
      Alert.alert("Leave Error", e?.message || "Could not submit leave");
    }
  }

  return (
    <ScrollView style={ui.screen} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <View style={ui.card}>
        <Text style={ui.h1}>End-of-Day DCR &amp; HR</Text>
        <Text style={ui.sub}>{user?.name} · {today}</Text>
        <View style={[ui.row, { marginTop: 10, justifyContent: "space-between" }]}>
          <View><Text style={{ fontWeight: "800", fontSize: 18 }}>{dcrCounts.calls}</Text><Text style={ui.sub}>Doctor Calls</Text></View>
          <View><Text style={{ fontWeight: "800", fontSize: 18 }}>{dcrCounts.visits}</Text><Text style={ui.sub}>RCPA Visits</Text></View>
          <View><Text style={{ fontWeight: "800", fontSize: 18 }}>{dcrCounts.ta}</Text><Text style={ui.sub}>TA Claims</Text></View>
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>Submit TA / Expense</Text>
        <TextInput style={ui.input} placeholder="From Place" value={fromPlace} onChangeText={setFromPlace} />
        <TextInput style={ui.input} placeholder="To Place" value={toPlace} onChangeText={setToPlace} />
        <View style={ui.row}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="KM" keyboardType="numeric" value={distanceKm} onChangeText={setDistanceKm} />
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="TA ₹" keyboardType="numeric" value={taAmount} onChangeText={setTaAmount} />
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="DA ₹" keyboardType="numeric" value={daAmount} onChangeText={setDaAmount} />
        </View>
        <TouchableOpacity style={ui.btn} onPress={submitTa}><Text style={ui.btnText}>Submit TA Claim</Text></TouchableOpacity>
        {taList.slice(0, 3).map((t) => (
          <Text key={t.id} style={[ui.sub, { marginTop: 6 }]}>
            {t.claim_date}: ₹{Number(t.ta_amount || 0) + Number(t.da_amount || 0)} ({t.status})
          </Text>
        ))}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>Quick Leave Request ({today})</Text>
        <TextInput style={ui.input} placeholder="Reason for leave..." value={leaveReason} onChangeText={setLeaveReason} />
        <TouchableOpacity style={ui.btnSec} onPress={submitLeave}><Text style={ui.btnSecText}>Apply Leave</Text></TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[ui.btn, { backgroundColor: COLORS.redText, marginBottom: 28 }]}
        onPress={() => void signOut()}
      >
        <Text style={ui.btnText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
