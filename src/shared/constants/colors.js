// Swiss Precision Studio palette: Obsidian × Warm Paper × Scarlet Red

export const COLORS = {
  primary: {
    DEFAULT: "#d62028",
    hover: "#b81b22",
    light: "#F27B74",
    dark: "#99161C",
  },

  shell: {
    bg: "#282827",
    deep: "#212120",
    card: "#191918",
    border: "rgba(255, 255, 255, 0.08)",
    textMain: "#F4F1EA",
    textMuted: "#B5B0A6",
  },

  light: {
    bg: "#EFECE6",
    bgAlt: "#F7F5F0",
    surface: "#FCFBF9",
    sidebar: "#F5F2EB",
    border: "#DCD8D0",
    textMain: "#1C1B1A",
    textMuted: "#575552",
  },

  // Unified single-mode fallback
  dark: {
    bg: "#EFECE6",
    bgAlt: "#F7F5F0",
    surface: "#FCFBF9",
    sidebar: "#F5F2EB",
    border: "#DCD8D0",
    textMain: "#1C1B1A",
    textMuted: "#575552",
  },

  // Muted Editorial Status colors
  status: {
    success: "#285A48",
    successLight: "#EAF0EB",
    successDark: "#285A48",
    warning: "#9A5512",
    warningLight: "#FFF5E8",
    warningDark: "#9A5512",
    error: "#B81B22",
    errorLight: "#FEF2F2",
    errorDark: "#B81B22",
    info: "#575552",
    infoLight: "#F5F2EB",
    infoDark: "#1C1B1A",
  },
};

export const CSS_VARIABLES = {
  light: {
    "--color-primary": COLORS.primary.DEFAULT,
    "--color-primary-hover": COLORS.primary.hover,
    "--color-bg": COLORS.light.bg,
    "--color-bg-alt": COLORS.light.bgAlt,
    "--color-surface": COLORS.light.surface,
    "--color-sidebar": COLORS.light.sidebar,
    "--color-border": COLORS.light.border,
    "--color-text-main": COLORS.light.textMain,
    "--color-text-muted": COLORS.light.textMuted,
  },
  dark: {
    "--color-primary": COLORS.primary.DEFAULT,
    "--color-primary-hover": COLORS.primary.hover,
    "--color-bg": COLORS.light.bg,
    "--color-bg-alt": COLORS.light.bgAlt,
    "--color-surface": COLORS.light.surface,
    "--color-sidebar": COLORS.light.sidebar,
    "--color-border": COLORS.light.border,
    "--color-text-main": COLORS.light.textMain,
    "--color-text-muted": COLORS.light.textMuted,
  },
};
