"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";
import {
  LIMIT_PERIOD_META,
  LIMIT_PERIOD_OPTIONS,
  MILLION_PRESETS,
  parseAndValidateLimitInput,
} from "./keyLimitHelpers";
import Icon from "@/shared/components/Icon";

export default function KeyLimitFields({
  resetPeriod,
  millionsInput,
  onPeriodChange,
  onMillionsChange,
  error,
  disabled = false,
  idPrefix = "key-limit",
}) {
  const isUnlimited = resetPeriod === "unlimited";
  const periodMeta = LIMIT_PERIOD_META[resetPeriod] || LIMIT_PERIOD_META.unlimited;
  const trimmedInput = String(millionsInput ?? "").trim();
  const parsedPreview = isUnlimited ? null : parseAndValidateLimitInput(resetPeriod, millionsInput);
  const numericVal = Number(trimmedInput);
  const inlineError = error || (!isUnlimited && trimmedInput !== "" && !parsedPreview?.ok ? parsedPreview?.error : "");
  const inputId = `${idPrefix}-millions`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-text-main">Token Limit</span>
        <span className="text-xs text-text-muted">
          {isUnlimited ? (
            "Unlimited"
          ) : parsedPreview?.ok ? (
            <>
              <span>{`${trimmedInput}M · `}</span>
              <span>{periodMeta.label}</span>
            </>
          ) : (
            periodMeta.label
          )}
        </span>
      </div>

      {/* Reset period selector */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reset period">
        {LIMIT_PERIOD_OPTIONS.map((option) => {
          const selected = resetPeriod === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => onPeriodChange(option.value)}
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

      {isUnlimited ? (
        <div className="flex items-center gap-2 rounded-[10px] border border-border-subtle bg-surface-2/50 px-3 py-2.5 text-xs text-text-muted">
          <Icon name="all_inclusive" className="text-[16px] text-text-muted shrink-0" />
          <span>{periodMeta.scheduleText}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-[10px] border border-border-subtle bg-surface-2/40 p-3">
          {/* Quick preset chips in Million tokens */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
              Quick Presets
            </span>
            <div className="flex flex-wrap gap-1.5">
              {MILLION_PRESETS.map((preset) => {
                const isSelectedPreset = trimmedInput !== "" && Number.isFinite(numericVal) && numericVal === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={disabled}
                    onClick={() => onMillionsChange(String(preset))}
                    className={cn(
                      "px-2.5 py-1 rounded-[8px] border text-xs tabular-nums transition-all",
                      "disabled:opacity-50 disabled:cursor-not-allowed",
                      isSelectedPreset
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "border-border bg-surface text-text-muted hover:text-text-main hover:border-primary/40"
                    )}
                  >
                    {preset}M
                  </button>
                );
              })}
            </div>
          </div>

          {/* Numeric input in Million tokens */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-xs font-medium text-text-main">
              Quota (Million tokens)
            </label>
            <div className="relative">
              <input
                id={inputId}
                type="number"
                step="any"
                min="0"
                placeholder="1"
                value={millionsInput}
                disabled={disabled}
                onWheel={(e) => e.currentTarget.blur()}
                onChange={(e) => onMillionsChange(e.target.value)}
                className={cn(
                  "w-full py-2.5 pl-3 pr-24 text-text-main bg-surface rounded-[10px] tabular-nums",
                  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
                  "border border-border placeholder-text-muted/70",
                  "focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500/40",
                  "transition-all duration-150 ease-out disabled:opacity-50 disabled:cursor-not-allowed",
                  "text-[16px] sm:text-sm",
                  inlineError && "border-red-500/60 ring-1 ring-red-500 focus:ring-2 focus:ring-red-500/40"
                )}
              />
              <div className="absolute inset-y-0 right-2 flex items-center pointer-events-none">
                <span className="text-[11px] font-medium text-text-muted bg-surface-2 border border-border-subtle px-2 py-0.5 rounded-md">
                  M tokens
                </span>
              </div>
            </div>

            {inlineError ? (
              <p className="text-xs text-red-500 flex items-center gap-1">
                <Icon name="error" className="text-[14px]" />
                {inlineError}
              </p>
            ) : parsedPreview?.ok ? (
              <p className="text-xs text-text-muted tabular-nums">
                <span className="font-medium text-text-main">
                  = {parsedPreview.tokenLimit.toLocaleString()} tokens
                </span>
                <span> · {periodMeta.scheduleText}</span>
              </p>
            ) : (
              <p className="text-xs text-text-muted">
                1M = 1,000,000 tokens · {periodMeta.scheduleText}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

KeyLimitFields.propTypes = {
  resetPeriod: PropTypes.oneOf(["unlimited", "daily", "weekly", "monthly", "lifetime"]).isRequired,
  millionsInput: PropTypes.string.isRequired,
  onPeriodChange: PropTypes.func.isRequired,
  onMillionsChange: PropTypes.func.isRequired,
  error: PropTypes.string,
  disabled: PropTypes.bool,
  idPrefix: PropTypes.string,
};
