export const LOCALES = ["en", "id"];
export const DEFAULT_LOCALE = "en";
export const LOCALE_COOKIE = "locale";

export const LOCALE_NAMES = {
  en: "English",
  id: "Bahasa Indonesia",
};

export function normalizeLocale(locale) {
  if (typeof locale !== "string") return DEFAULT_LOCALE;
  const trimmed = locale.trim().toLowerCase();
  if (trimmed === "id" || trimmed === "id-id") {
    return "id";
  }
  return DEFAULT_LOCALE;
}

export function isSupportedLocale(locale) {
  return LOCALES.includes(locale);
}
