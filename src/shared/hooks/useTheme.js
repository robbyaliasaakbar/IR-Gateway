"use client";

import { useEffect } from "react";
import useThemeStore from "@/store/themeStore";

export function useTheme() {
  const { setTheme, toggleTheme, initTheme } = useThemeStore();

  useEffect(() => {
    initTheme();
  }, [initTheme]);

  return {
    theme: "light",
    setTheme,
    toggleTheme,
    isDark: false,
  };
}
