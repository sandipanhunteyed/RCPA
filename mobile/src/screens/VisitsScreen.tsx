import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { api, getGpsCoords } from "../api/client";
import { COLORS, ui } from "../theme";

export function VisitsScreen() {
  const [visits, setVisits] = useState<any[]>([]);
  const [retailers, setRetailers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [creating, setCreating] = useState(false);
  const [selectedRetailer, setSelectedRetailer] = useState<any | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [selectedDoctor, setSelectedDoctor] = useState<any | null>(null);
  const [stockQty, setStockQty] = useState("10");
  const [saleQty, setSaleQty] = useState("20");
  const [orderQty, setOrderQty] = useState("5");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [vRes, rRes, pRes, dRes] = await Promise.allSettled([
        api<{ items: any[] }>("/retailer-visits?size=30"),
        api<{ items: any[] }>("/retailers?size=100"),
        api<{ items: any[] }>("/products?size=100"),
        api<{ items: any[] }>("/doctors?size=100"),
      ]);
      if (vRes.status === "fulfilled") setVisits(vRes.value?.items || []);
      if (rRes.status === "fulfilled") setRetailers(rRes.value?.items || []);
      if (pRes.status === "fulfilled") setProducts(pRes.value?.items || []);
      if (dRes.status === "fulfilled") setDoctors(dRes.value?.items || []);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitNewVisit() {
    if (!selectedRetailer) {
      Alert.alert("Select Chemist", "Pick a chemist / retailer first.");
      return;
    }
    if (!selectedProduct) {
      Alert.alert("Select Product", "Pick a product for RCPA observation.");
      return;
    }
    try {
      const gps = await getGpsCoords();
      const visit = await api<{ id: string; visit_reference: string }>("/retailer-visits", {
        method: "POST",
        body: JSON.stringify({
          retailer_id: selectedRetailer.id,
          territory_id: selectedRetailer.territory_id,
          beat_id: selectedRetailer.beat_id || null,
          visit_date: new Date().toISOString().slice(0, 10),
        }),
      });
      await api(`/retailer-visits/${visit.id}/check-in`, {
        method: "POST",
        body: JSON.stringify({
          latitude: gps.latitude,
          longitude: gps.longitude,
          accuracy_meters: gps.accuracy,
          location_source: "gps",
        }),
      });
      await api(`/retailer-visits/${visit.id}/products`, {
        method: "POST",
        body: JSON.stringify({
          product_id: selectedProduct.id,
          stock_available: true,
          current_stock_qty: Number(stockQty || 0),
          monthly_sale_qty: Number(saleQty || 0),
          retailer_order_qty: Number(orderQty || 0),
          mrp: selectedProduct.current_mrp ? Number(selectedProduct.current_mrp) : null,
          ptr: selectedProduct.current_ptr ? Number(selectedProduct.current_ptr) : null,
          pts: selectedProduct.current_pts ? Number(selectedProduct.current_pts) : null,
        }),
      });
      if (selectedDoctor) {
        await api(`/retailer-visits/${visit.id}/doctor-references`, {
          method: "POST",
          body: JSON.stringify({ doctor_id: selectedDoctor.id, relationship_type: "prescriber" }),
        });
      }
      await api(`/retailer-visits/${visit.id}/submit`, { method: "POST", body: JSON.stringify({}) });
      Alert.alert("Visit Submitted", `${visit.visit_reference} submitted with GPS check-in & RCPA!`);
      setCreating(false);
      void load();
    } catch (e: any) {
      Alert.alert("Visit Error", e?.message || "Could not submit visit");
    }
  }

  return (
    <ScrollView style={ui.screen} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <View style={ui.card}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={ui.h1}>Retailer Visits (RCPA)</Text>
            <Text style={ui.sub}>GPS Check-in, RCPA Audit &amp; Orders</Text>
          </View>
          <TouchableOpacity style={ui.btn} onPress={() => setCreating((v) => !v)}>
            <Text style={ui.btnText}>{creating ? "Close" : "+ New Visit"}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {creating && (
        <View style={ui.card}>
          <Text style={ui.h2}>1. Select Chemist / Retailer</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {retailers.map((r) => (
              <TouchableOpacity
                key={r.id}
                onPress={() => setSelectedRetailer(r)}
                style={[selectedRetailer?.id === r.id ? ui.btn : ui.btnSec, { marginRight: 8 }]}
              >
                <Text style={selectedRetailer?.id === r.id ? ui.btnText : ui.btnSecText}>{r.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={ui.h2}>2. Select Product (RCPA)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {products.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => setSelectedProduct(p)}
                style={[selectedProduct?.id === p.id ? ui.btn : ui.btnSec, { marginRight: 8 }]}
              >
                <Text style={selectedProduct?.id === p.id ? ui.btnText : ui.btnSecText}>{p.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={ui.row}>
            <View style={{ flex: 1 }}>
              <Text style={ui.sub}>Stock Qty</Text>
              <TextInput style={ui.input} keyboardType="numeric" value={stockQty} onChangeText={setStockQty} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={ui.sub}>Monthly Sale</Text>
              <TextInput style={ui.input} keyboardType="numeric" value={saleQty} onChangeText={setSaleQty} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={ui.sub}>Order Qty</Text>
              <TextInput style={ui.input} keyboardType="numeric" value={orderQty} onChangeText={setOrderQty} />
            </View>
          </View>

          <Text style={ui.h2}>3. Doctor Reference (Optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            {doctors.map((d) => (
              <TouchableOpacity
                key={d.id}
                onPress={() => setSelectedDoctor(selectedDoctor?.id === d.id ? null : d)}
                style={[selectedDoctor?.id === d.id ? ui.btn : ui.btnSec, { marginRight: 8 }]}
              >
                <Text style={selectedDoctor?.id === d.id ? ui.btnText : ui.btnSecText}>{d.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <TouchableOpacity style={ui.btn} onPress={submitNewVisit}>
            <Text style={ui.btnText}>GPS Check-in &amp; Submit RCPA Visit</Text>
          </TouchableOpacity>
        </View>
      )}

      {visits.map((v) => (
        <View key={v.id} style={ui.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontWeight: "700", color: COLORS.text }}>{v.retailer_name || v.visit_reference}</Text>
            <Text style={{ fontSize: 12, fontWeight: "700", color: v.status === "submitted" ? COLORS.greenText : COLORS.primary }}>
              {String(v.status).toUpperCase()}
            </Text>
          </View>
          <Text style={ui.sub}>{v.visit_reference} · {v.visit_date} · {v.territory_name || ""}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
