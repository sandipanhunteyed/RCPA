import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { api, getGpsCoords } from "../api/client";
import { COLORS, ui } from "../theme";

export function DoctorsScreen({ onGoToVisit }: { onGoToVisit: () => void }) {
  const [search, setSearch] = useState("");
  const [doctors, setDoctors] = useState<any[]>([]);
  const [calls, setCalls] = useState<any[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [mode, setMode] = useState<"call" | "geotag" | null>(null);
  const [productsDiscussed, setProductsDiscussed] = useState("");
  const [samplesGiven, setSamplesGiven] = useState("");
  const [pobAmount, setPobAmount] = useState("0");
  const [notes, setNotes] = useState("");
  const [clinicName, setClinicName] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [dRes, cRes] = await Promise.allSettled([
        api<{ items: any[] }>(`/doctors?size=100${search ? `&search=${encodeURIComponent(search)}` : ""}`),
        api<any[]>("/doctor-calls"),
      ]);
      if (dRes.status === "fulfilled") setDoctors(dRes.value?.items || []);
      if (cRes.status === "fulfilled") setCalls(Array.isArray(cRes.value) ? cRes.value : []);
    } finally {
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveCall() {
    if (!selectedDoc) return;
    try {
      await api("/doctor-calls", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: selectedDoc.id,
          call_date: new Date().toISOString().slice(0, 10),
          call_type: "in_person",
          products_discussed: productsDiscussed || null,
          samples_given: samplesGiven || null,
          pob_amount: Number(pobAmount || 0),
          notes: notes || null,
        }),
      });
      Alert.alert("Saved", `Doctor call logged for ${selectedDoc.name}`);
      setMode(null);
      setProductsDiscussed("");
      setSamplesGiven("");
      setPobAmount("0");
      setNotes("");
      void load();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not log call");
    }
  }

  async function saveGeotag() {
    if (!selectedDoc || !clinicName.trim()) {
      Alert.alert("Missing Clinic Name", "Enter clinic or chamber name.");
      return;
    }
    try {
      const gps = await getGpsCoords();
      const loc = await api<{ id: string }>("/doctor-practice-locations", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: selectedDoc.id,
          clinic_name: clinicName.trim(),
          location_type: "clinic",
          latitude: gps.latitude,
          longitude: gps.longitude,
          location_accuracy_meters: gps.accuracy,
          location_source: "gps",
        }),
      });
      // Default Mon-Sat morning schedule
      await Promise.all(
        [0, 1, 2, 3, 4, 5].map((dow) =>
          api("/doctor-practice-schedules", {
            method: "POST",
            body: JSON.stringify({
              practice_location_id: loc.id,
              day_of_week: dow,
              start_time: "09:30",
              end_time: "13:00",
              frequency: "weekly",
            }),
          })
        )
      );
      Alert.alert("Geotag Saved", `${clinicName} geotagged at ${gps.latitude}, ${gps.longitude}`);
      setMode(null);
      setClinicName("");
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not geotag clinic");
    }
  }

  return (
    <ScrollView style={ui.screen} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <View style={ui.card}>
        <Text style={ui.h1}>Doctor Core</Text>
        <TextInput style={[ui.input, { marginTop: 10 }]} placeholder="Search doctors..." value={search} onChangeText={setSearch} />
      </View>

      {selectedDoc && mode === "call" && (
        <View style={ui.card}>
          <Text style={ui.h2}>Log Call — {selectedDoc.name}</Text>
          <TextInput style={ui.input} placeholder="Products discussed" value={productsDiscussed} onChangeText={setProductsDiscussed} />
          <TextInput style={ui.input} placeholder="Samples given" value={samplesGiven} onChangeText={setSamplesGiven} />
          <TextInput style={ui.input} placeholder="POB Amount (Rs.)" keyboardType="numeric" value={pobAmount} onChangeText={setPobAmount} />
          <TextInput style={ui.input} placeholder="Notes" value={notes} onChangeText={setNotes} />
          <View style={ui.row}>
            <TouchableOpacity style={[ui.btn, { flex: 1 }]} onPress={saveCall}><Text style={ui.btnText}>Save Call</Text></TouchableOpacity>
            <TouchableOpacity style={[ui.btnSec, { flex: 1 }]} onPress={() => setMode(null)}><Text style={ui.btnSecText}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      )}

      {selectedDoc && mode === "geotag" && (
        <View style={ui.card}>
          <Text style={ui.h2}>GPS Geotag Clinic — {selectedDoc.name}</Text>
          <TextInput style={ui.input} placeholder="Clinic / Chamber Name *" value={clinicName} onChangeText={setClinicName} />
          <View style={ui.row}>
            <TouchableOpacity style={[ui.btn, { flex: 1 }]} onPress={saveGeotag}><Text style={ui.btnText}>Capture GPS &amp; Save</Text></TouchableOpacity>
            <TouchableOpacity style={[ui.btnSec, { flex: 1 }]} onPress={() => setMode(null)}><Text style={ui.btnSecText}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      )}

      {doctors.map((d) => (
        <View key={d.id} style={ui.card}>
          <Text style={{ fontWeight: "700", fontSize: 15, color: COLORS.text }}>{d.name}</Text>
          <Text style={ui.sub}>{[d.phone, d.city].filter(Boolean).join(" · ") || "Active Doctor"}</Text>
          <View style={[ui.row, { marginTop: 10, flexWrap: "wrap" }]}>
            <TouchableOpacity style={ui.btnSec} onPress={() => { setSelectedDoc(d); setMode("call"); }}>
              <Text style={ui.btnSecText}>Log Call</Text>
            </TouchableOpacity>
            <TouchableOpacity style={ui.btnSec} onPress={() => { setSelectedDoc(d); setMode("geotag"); }}>
              <Text style={ui.btnSecText}>+ Geotag</Text>
            </TouchableOpacity>
            <TouchableOpacity style={ui.btnSec} onPress={onGoToVisit}>
              <Text style={ui.btnSecText}>Retailer Visit</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      <View style={[ui.card, { marginBottom: 24 }]}>
        <Text style={ui.h2}>Recent Doctor Calls ({calls.length})</Text>
        {calls.slice(0, 5).map((c) => (
          <View key={c.id} style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 }}>
            <Text style={{ fontWeight: "600", color: COLORS.text }}>{c.doctor_name || "Doctor"} · {c.call_date}</Text>
            <Text style={ui.sub}>{c.products_discussed || "In-person call"} · POB ₹{c.pob_amount ?? 0}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
