"use client";

import { create } from "zustand";
import type { UserMe } from "@/types/auth";

type AuthState = {
  user?: UserMe;
  setUser: (user?: UserMe) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  user: undefined,
  setUser: (user) => set({ user })
}));
