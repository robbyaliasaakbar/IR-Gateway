"use client";

import { useState, useSyncExternalStore } from "react";
import { LOCALE_COOKIE, normalizeLocale } from "@/i18n/config";
import { onLocaleChange, reloadTranslations } from "@/i18n/runtime";

function getLocaleFromCookie() {
  if (typeof document === "undefined") return "en";
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : "en";
  return normalizeLocale(value);
}

const CAPSULE_LOCALES = [
  { id: "id", label: "ID" },
  { id: "en", label: "EN" },
];

export default function HeaderLanguage() {
  const [isPending, setIsPending] = useState(false);
  const locale = useSyncExternalStore(
    onLocaleChange,
    getLocaleFromCookie,
    () => "en"
  );

  const handleSetLocale = async (nextLocale) => {
    if (nextLocale === locale || isPending) return;
    setIsPending(true);
    try {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: nextLocale }),
      });
      await reloadTranslations();
    } catch (err) {
      console.error("Failed to set locale:", err);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div
      className="inline-flex items-center rounded-full border border-white/[0.16] bg-[#191918] p-0.5 font-mono text-[12.5px] font-semibold tabular-nums"
      role="group"
      aria-label="Language"
      data-i18n-skip="true"
    >
      {CAPSULE_LOCALES.map((item) => {
        const active = locale === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSetLocale(item.id)}
            disabled={isPending}
            aria-pressed={active}
            className={`px-2.5 py-1 rounded-full leading-none transition-colors cursor-pointer ${
              active
                ? "bg-[#d62028] text-[#FCFBF9]"
                : "text-[#B5B0A6] hover:text-[#F4F1EA]"
            } ${isPending ? "opacity-70 cursor-wait" : ""}`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
