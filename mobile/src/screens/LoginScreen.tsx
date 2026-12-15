import React, { useState } from "react";
import { ActivityIndicator, Alert, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import { COLORS, ui } from "../theme";

export function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!email.trim() || !password) {
      Alert.alert("Missing details", "Enter your MR email and password.");
      return;
    }
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (e: any) {
      Alert.alert("Login Failed", e?.message || "Invalid credentials");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={[ui.screen, { justifyContent: "center", padding: 20 }]}>
      <View style={[ui.card, { padding: 20 }]}>
        <Text style={{ fontSize: 11, fontWeight: "800", color: COLORS.primary, letterSpacing: 1 }}>
          HUNTEYED RCPA · FIELD FORCE
        </Text>
        <Text style={[ui.h1, { marginTop: 4 }]}>MR Mobile Login</Text>
        <Text style={[ui.sub, { marginBottom: 18 }]}>
          Sign in with your company MR credentials to log attendance, doctor calls, and RCPA visits.
        </Text>

        <Text style={{ fontSize: 12, fontWeight: "600", color: COLORS.muted, marginBottom: 4 }}>Email</Text>
        <TextInput
          style={ui.input}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="rohan@assentus.com"
          value={email}
          onChangeText={setEmail}
        />

        <Text style={{ fontSize: 12, fontWeight: "600", color: COLORS.muted, marginBottom: 4 }}>Password</Text>
        <TextInput
          style={ui.input}
          secureTextEntry
          placeholder="Enter password"
          value={password}
          onChangeText={setPassword}
        />

        <TouchableOpacity style={ui.btn} disabled={busy} onPress={submit}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={ui.btnText}>Sign In</Text>}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
