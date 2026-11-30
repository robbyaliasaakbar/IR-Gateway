"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";
import {
  addDaysToLocalDateInput,
  detectExpiryPreset,
  EXPIRATION_MODES,
  EXPIRATION_PRESETS,
  getKeyExpiryMetrics,
  localDateInputToEndOfDayIso,
  parseAndValidateExpiryInput,
  toLocalDateInputValue,
} from "./keyLimitHelpers";
import Icon from "@/shared/components/Icon";

export default function KeyExpiryFields({
  mode,
  dateInput,
  onChange,
  initialExpiresAt = null,
  initialDateInput = "",
  wasOriginallyExpired = false,
  error = "",
  disabled = false,
  idPrefix = "key-expiry",
}) {
  const [referenceNow] = useState(() => new Date());
  const todayLocalDateInput = toLocalDateInputValue(referenceNow);
  const inputId = `${idPrefix}-date`;
  const isNever = mode === "never";
  const trimmedDate = String(dateInput ?? "").trim();

  const isUnchanged = Boolean(
    !isNever
    && initialExpiresAt
    && initialDateInput
    && trimmedDate === initialDateInput
  );

  const liveValidation = !isNever && trimmedDate !== ""
    ? parseAndValidateExpiryInput(mode, trimmedDate, {
        initialExpiresAt,
        initialDateInput,
        now: referenceNow,
      })
    : null;

  const inlineError = error || (liveValidation && !liveValidation.ok ? liveValidation.error : "");

  const effectivePreviewIso = isNever
    ? null
    : isUnchanged
      ? initialExpiresAt
      : localDateInputToEndOfDayIso(trimmedDate);

  const previewMetrics = getKeyExpiryMetrics(
    effectivePreviewIso,
    wasOriginallyExpired && isUnchanged,
    referenceNow
  );

  const matchedPreset = EXPIRATION_PRESETS.find((preset) => preset.value === mode);

  let rightSummaryContent = "Never expires";
  let rightSummaryTone = "text-text-muted";
  if (!isNever) {
    if (isUnchanged && wasOriginallyExpired) {
      rightSummaryContent = "Expired";
      rightSummaryTone = "text-red-600 dark:text-red-400 font-medium";
    } else if (previewMetrics.hasExpiry && previewMetrics.formattedDate) {
      rightSummaryContent = matchedPreset ? (
        <>
          <span>{matchedPreset.label}</span>
          <span> · </span>
          <span>{previewMetrics.formattedDate}</span>
        </>
      ) : (
        previewMetrics.formattedDate
      );
    } else if (matchedPreset) {
      rightSummaryContent = matchedPreset.label;
    } else {
      rightSummaryContent = "Custom Date";
    }
  }

  const handleSelectNever = () => {
    onChange({ mode: "never", dateInput: "" });
  };

  const handleSelectPreset = (preset) => {
    const nextDate = addDaysToLocalDateInput(preset.days, referenceNow);
    onChange({ mode: preset.value, dateInput: nextDate });
  };

  const handleSelectCustom = () => {
    if (isNever || !trimmedDate) {
      const tomorrowDate = addDaysToLocalDateInput(1, referenceNow);
      onChange({ mode: "custom", dateInput: tomorrowDate });
      return;
    }
    onChange({ mode: "custom", dateInput: trimmedDate });
  };

  const handleDateInputChange = (e) => {
    const nextDate = e.target.value;
    if (!nextDate) {
      onChange({ mode: "custom", dateInput: "" });
      return;
    }
    onChange({
      mode: detectExpiryPreset(nextDate, referenceNow),
      dateInput: nextDate,
    });
  };

  const modeOptions = [
    { value: "never", label: "No Expiry", onClick: handleSelectNever },
    ...EXPIRATION_PRESETS.map((preset) => ({
      value: preset.value,
      label: preset.label,
      onClick: () => handleSelectPreset(preset),
    })),
    { value: "custom", label: "Custom Date", onClick: handleSelectCustom },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-text-main">Expiration</span>
        <span className={cn("text-xs tabular-nums", rightSummaryTone)}>
          {rightSummaryContent}
        </span>
      </div>

      {/* Mode & quick preset selector */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Expiration">
        {modeOptions.map((option) => {
          const selected = mode === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              onClick={option.onClick}
              className={cn(
                "flex-1 min-w-fit inline-flex items-center justify-center px-2.5 py-1.5 rounded-[8px] text-xs font-medium border whitespace-nowrap transition-all",
                "disabled:opacity-50 disabled:cursor-not-allowed",
                selected
                  ? "bg-primary/10 border-primary/50 text-primary shadow-xs"
                  : "bg-surface-2 border-transparent text-text-muted hover:text-text-main hover:bg-surface-3"
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {isNever ? (
        <div className="flex items-center gap-2 rounded-[10px] border border-border-subtle bg-surface-2/50 px-3 py-2.5 text-xs text-text-muted">
          <Icon name="event_available" className="text-[16px] text-text-muted shrink-0" />
          <span>Never expires — key stays valid until paused or deleted.</span>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 rounded-[10px] border border-border-subtle bg-surface-2/40 p-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-xs font-medium text-text-main">
              Valid until (local date)
            </label>
            <input
              id={inputId}
              type="date"
              value={dateInput}
              min={todayLocalDateInput}
              disabled={disabled}
              onChange={handleDateInputChange}
              className={cn(
                "w-full py-2 px-3 text-text-main bg-surface rounded-[10px] tabular-nums",
                "[color-scheme:light] dark:[color-scheme:dark]",
                "border border-border placeholder-text-muted/70",
                "focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500/40",
                "transition-all duration-150 ease-out disabled:opacity-50 disabled:cursor-not-allowed",
                "text-[16px] sm:text-sm",
                inlineError && "border-red-500/60 ring-1 ring-red-500 focus:ring-2 focus:ring-red-500/40"
              )}
            />
          </div>

          {wasOriginallyExpired && isUnchanged && (
            <div className="flex items-start gap-2 rounded-[8px] border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300">
              <Icon name="info" className="text-[15px] shrink-0 mt-0.5" />
              <span>
                This key is currently expired. Pick 7D, 14D, 28D, a new date, or No Expiry to extend it — or leave it unchanged to save only the token limit.
              </span>
            </div>
          )}

          {inlineError ? (
            <p className="text-xs text-red-500 flex items-center gap-1">
              <Icon name="error" className="text-[14px]" />
              {inlineError}
            </p>
          ) : previewMetrics.hasExpiry ? (
            previewMetrics.isExpired ? (
              <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1 tabular-nums">
                <Icon name="event_busy" className="text-[14px]" />
                <span>
                  Expired {previewMetrics.formattedDateTime} ({previewMetrics.countdownText})
                </span>
              </p>
            ) : (
              <p className="text-xs text-text-muted tabular-nums">
                Expires{" "}
                <span className="font-medium text-text-main">
                  {previewMetrics.formattedDateTime}
                </span>{" "}
                ({previewMetrics.countdownText})
              </p>
            )
          ) : (
            <p className="text-xs text-text-muted">
              Select a date today or later — expires at 23:59 local time.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

KeyExpiryFields.propTypes = {
  mode: PropTypes.oneOf(EXPIRATION_MODES).isRequired,
  dateInput: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  initialExpiresAt: PropTypes.string,
  initialDateInput: PropTypes.string,
  wasOriginallyExpired: PropTypes.bool,
  error: PropTypes.string,
  disabled: PropTypes.bool,
  idPrefix: PropTypes.string,
};
