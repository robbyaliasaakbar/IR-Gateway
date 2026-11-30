"use client";

import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import PropTypes from "prop-types";
import { createPortal } from "react-dom";
import { LOCALES, LOCALE_COOKIE, LOCALE_NAMES, normalizeLocale } from "@/i18n/config";
import { LOCALE_FLAGS } from "@/shared/constants/locales";
import { onLocaleChange, reloadTranslations } from "@/i18n/runtime";
import Icon from "./Icon";

function getLocaleFromCookie() {
  if (typeof document === "undefined") return "en";
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : "en";
  return normalizeLocale(value);
}

const getLocaleInfo = (locale) => ({
  name: LOCALE_NAMES[locale] || locale,
  code: LOCALE_FLAGS[locale] || String(locale).toUpperCase(),
});

export default function LanguageSwitcher({ className = "", isOpen: controlledOpen, onClose, hideTrigger = false }) {
  const locale = useSyncExternalStore(
    onLocaleChange,
    getLocaleFromCookie,
    () => "en"
  );
  const [isPending, setIsPending] = useState(false);
  const [internalOpen, setInternalOpen] = useState(false);
  const modalRef = useRef(null);

  const isControlled = typeof controlledOpen === "boolean";
  const isOpen = isControlled ? controlledOpen : internalOpen;
  const setIsOpen = useCallback((value, nextLocale = locale) => {
    if (isControlled) {
      if (!value && onClose) onClose(nextLocale);
    } else {
      setInternalOpen(value);
    }
  }, [isControlled, locale, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event) {
      if (modalRef.current && !modalRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, setIsOpen]);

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
      setIsOpen(false, nextLocale);
    } catch (err) {
      console.error("Failed to set locale:", err);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className={className}>
      {!hideTrigger && (
        <button
          onClick={() => setIsOpen(!isOpen)}
          disabled={isPending}
          className="flex items-center gap-2 px-3 py-2 rounded-[8px] border border-[#DCD8D0] bg-[#FFFFFF] text-[#1C1B1A] hover:bg-[#F4F1EA] transition-colors"
          title="Language"
          data-i18n-skip="true"
        >
          <Icon name="language" className="text-[18px] text-[#575552]" />
          <span className="text-sm font-medium">{getLocaleInfo(locale).name}</span>
          <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-[#F5F2EB] border border-[#DCD8D0] text-[#1C1B1A]">
            {getLocaleInfo(locale).code}
          </span>
        </button>
      )}

      {isOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Overlay */}
          <div
            className="absolute inset-0 bg-[#1C1B1A]/60 fade-in"
            onClick={() => setIsOpen(false)}
          />

          {/* Modal content */}
          <div
            ref={modalRef}
            className="relative w-full bg-[#FCFBF9] border border-[#CBC6BC] rounded-[12px] shadow-[0_12px_32px_rgba(28,27,26,0.16)] max-w-sm flex flex-col max-h-[80vh]"
          >
            {/* Modal header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EAE6DF]">
              <h2 className="text-[16px] font-semibold text-[#1C1B1A]">Select Language</h2>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-[8px] text-[#575552] hover:bg-[#F4F1EA] hover:text-[#1C1B1A] transition-colors"
                aria-label="Close"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>

            {/* Modal body */}
            <div className="p-5 overflow-y-auto flex-1" data-i18n-skip="true">
              <div className="grid grid-cols-2 gap-3">
                {LOCALES.map((item) => {
                  const active = locale === item;
                  const info = getLocaleInfo(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handleSetLocale(item)}
                      disabled={isPending}
                      className={`flex flex-col items-center justify-center gap-2 px-3 py-4 rounded-[10px] text-xs font-medium transition-colors w-full border ${
                        active
                          ? "bg-[#FCE8E6] text-[#1C1B1A] border-[#d62028]"
                          : "bg-[#FFFFFF] border-[#DCD8D0] text-[#1C1B1A] hover:bg-[#F4F1EA] hover:border-[#CBC6BC]"
                      } ${isPending ? "opacity-70 cursor-wait" : ""}`}
                      title={info.name}
                    >
                      <span
                        className={`font-mono text-[15px] font-bold tracking-wider px-2.5 py-1 rounded-[6px] border ${
                          active
                            ? "bg-[#d62028] text-[#FCFBF9] border-[#d62028]"
                            : "bg-[#F5F2EB] text-[#1C1B1A] border-[#DCD8D0]"
                        }`}
                      >
                        {info.code}
                      </span>
                      <span className="text-center leading-tight text-sm font-medium">{info.name}</span>
                      {active && (
                        <Icon name="check" className="text-[16px] text-[#d62028]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

LanguageSwitcher.propTypes = {
  className: PropTypes.string,
  isOpen: PropTypes.bool,
  onClose: PropTypes.func,
  hideTrigger: PropTypes.bool,
};
