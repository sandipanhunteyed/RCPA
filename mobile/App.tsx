import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { WebView } from "react-native-webview";

const WEB_APP_URL = process.env.EXPO_PUBLIC_WEB_URL || "https://rcpa-navy.vercel.app";

function WebsiteApp() {
  const webViewRef = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    void Location.requestForegroundPermissionsAsync().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setLoading(false), 8000);
    return () => clearTimeout(timer);
  }, [loading]);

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
      {loading && !hasError && (
        <View style={styles.progressTrack}>
          <View style={[styles.progressBar, { width: `${Math.max(12, Math.round(progress * 100))}%` }]} />
        </View>
      )}
      {hasError ? (
        <View style={styles.center}>
          <Text style={styles.title}>Unable to load Assentus RCPA</Text>
          <Text style={styles.sub}>{errorText || "Check your internet connection and tap Retry."}</Text>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => {
              setHasError(false);
              setErrorText("");
              setLoading(true);
              setProgress(0.15);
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
          mixedContentMode="compatibility"
          javaScriptCanOpenWindowsAutomatically
          pullToRefreshEnabled
          setSupportMultipleWindows={false}
          onNavigationStateChange={(navState) => {
            setCanGoBack(navState.canGoBack);
            if (!navState.loading) setLoading(false);
          }}
          onLoadStart={() => {
            setHasError(false);
            setLoading(true);
          }}
          onLoadProgress={({ nativeEvent }) => {
            setProgress(nativeEvent.progress);
            if (nativeEvent.progress >= 0.95) setLoading(false);
          }}
          onLoad={() => setLoading(false)}
          onLoadEnd={() => setLoading(false)}
          onError={({ nativeEvent }) => {
            setLoading(false);
            setErrorText(nativeEvent.description || "");
            setHasError(true);
          }}
          onRenderProcessGone={() => {
            setLoading(true);
            webViewRef.current?.reload();
          }}
        />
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
  progressTrack: { height: 3, width: "100%", backgroundColor: "#E2E8F0" },
  progressBar: { height: 3, backgroundColor: "#2563EB" },
});
