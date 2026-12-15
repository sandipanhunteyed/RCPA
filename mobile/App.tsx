import React, { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "./src/context/AuthContext";
import { DoctorsScreen } from "./src/screens/DoctorsScreen";
import { FieldOpsScreen } from "./src/screens/FieldOpsScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { HrScreen } from "./src/screens/HrScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { VisitsScreen } from "./src/screens/VisitsScreen";
import { COLORS } from "./src/theme";

type TabKey = "home" | "doctors" | "visits" | "ops" | "hr";

const TABS: { key: TabKey; label: string }[] = [
  { key: "home", label: "Home" },
  { key: "doctors", label: "Doctors" },
  { key: "visits", label: "Visits" },
  { key: "ops", label: "Field" },
  { key: "hr", label: "HR/DCR" },
];

function MainApp() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<TabKey>("home");

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: COLORS.bg }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!user) return <LoginScreen />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={{ flex: 1 }}>
        {tab === "home" && <HomeScreen onNavigateTab={(t) => setTab(t)} />}
        {tab === "doctors" && <DoctorsScreen onGoToVisit={() => setTab("visits")} />}
        {tab === "visits" && <VisitsScreen />}
        {tab === "ops" && <FieldOpsScreen />}
        {tab === "hr" && <HrScreen />}
      </View>

      <View
        style={{
          flexDirection: "row",
          borderTopWidth: 1,
          borderTopColor: COLORS.border,
          backgroundColor: "#FFFFFF",
          paddingVertical: 8,
        }}
      >
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setTab(t.key)}
              style={{ flex: 1, alignItems: "center", paddingVertical: 6 }}
            >
              <Text style={{ fontSize: 12, fontWeight: active ? "800" : "600", color: active ? COLORS.primary : COLORS.muted }}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <MainApp />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
