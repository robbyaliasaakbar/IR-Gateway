"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { THEME_CONFIG } from "@/shared/constants/config";

const useThemeStore = create(
  persist(
    (set) => ({
      theme: "light",

      setTheme: () => {
        set({ theme: "light" });
        applyTheme();
      },

      toggleTheme: () => {
        set({ theme: "light" });
        applyTheme();
      },

      initTheme: () => {
        set({ theme: "light" });
        applyTheme();
      },
    }),
    {
      name: THEME_CONFIG.storageKey,
      onRehydrateStorage: () => (state) => {
        if (state && state.theme !== "light") {
          state.theme = "light";
        }
        applyTheme();
      },
    }
  )
);

function applyTheme() {
  if (typeof window === "undefined") return;
  document.documentElement.classList.remove("dark");
}

export default useThemeStore;
