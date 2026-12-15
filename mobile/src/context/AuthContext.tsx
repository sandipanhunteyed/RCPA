import React, { createContext, useContext, useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "../api/client";

export type UserMe = {
  id: string;
  company_id: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
  enabled_modules?: string[];
};

type AuthContextType = {
  user: UserMe | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  hasPerm: (code: string) => boolean;
  hasMod: (mod: string) => boolean;
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserMe | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadMe() {
    try {
      const tok = await getStoredToken();
      if (!tok) {
        setUser(null);
        return;
      }
      const me = await api<UserMe>("/auth/me");
      setUser(me);
    } catch {
      await setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMe();
  }, []);

  async function signIn(email: string, password: string) {
    const res = await api<{ access_token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: email.trim(), password }),
    });
    await setStoredToken(res.access_token);
    const me = await api<UserMe>("/auth/me");
    setUser(me);
  }

  async function signOut() {
    await setStoredToken(null);
    setUser(null);
  }

  function hasMod(mod: string) {
    if (!user) return false;
    if (user.role === "super_admin") return true;
    if (!user.enabled_modules || user.enabled_modules.length === 0) return true;
    return user.enabled_modules.includes(mod);
  }

  function hasPerm(code: string) {
    if (!user) return false;
    if (user.role === "super_admin" || user.role === "admin") return true;
    const mod = code.split(".", 1)[0];
    if (!hasMod(mod)) return false;
    return user.permissions.includes(code) || user.permissions.includes(`${mod}.manage`);
  }

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut, hasPerm, hasMod }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
