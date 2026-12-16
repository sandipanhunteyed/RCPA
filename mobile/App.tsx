import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { WebView } from "react-native-webview";

const WEB_APP_URL = process.env.EXPO_PUBLIC_WEB_URL || "https://rcpa-navy.vercel.app";

function WebsiteApp() {
  const webViewRef = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    void Location.requestForegroundPermissionsAsync().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      {hasError ? (
        <View style={styles.center}>
          <Text style={styles.title}>Unable to load Assentus RCPA</Text>
          <Text style={styles.sub}>Check your internet connection and tap Retry.</Text>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => {
              setHasError(false);
              setLoading(true);
              webViewRef.current?.reload();
            }}
          >
            <Text style={styles.btnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <WebView
          ref={webViewRef}
          source={{ uri: WEB_APP_URL }}
          style={{ flex: 1 }}
          javaScriptEnabled
          domStorageEnabled
          geolocationEnabled
          allowFileAccess
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          setSupportMultipleWindows={false}
          onNavigationStateChange={(navState) => setCanGoBack(navState.canGoBack)}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            setHasError(true);
          }}
        />
      )}

      {loading && !hasError && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.loadingText}>Loading Assentus RCPA...</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" backgroundColor="#FFFFFF" />
      <WebsiteApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "#F8FAFC" },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A", marginBottom: 6 },
  sub: { fontSize: 13, color: "#64748B", textAlign: "center", marginBottom: 16 },
  btn: { backgroundColor: "#2563EB", paddingHorizontal: 20, paddingVertical: 11, borderRadius: 10 },
  btnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.85)",
  },
  loadingText: { marginTop: 10, fontSize: 13, fontWeight: "600", color: "#334155" },
});
