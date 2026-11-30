"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Modal, Button } from "@/shared/components";
import { cn } from "@/shared/utils/cn";
import KeyLimitFields from "./KeyLimitFields";
import KeyExpiryFields from "./KeyExpiryFields";
import StatusAlert from "./StatusAlert";
import {
  detectExpiryPreset,
  formatMillionLabel,
  getKeyExpiryMetrics,
  getLimitUsageMetrics,
  LIMIT_PERIOD_META,
  parseAndValidateExpiryInput,
  parseAndValidateLimitInput,
  toLocalDateInputValue,
  tokensToMillionsString,
} from "./keyLimitHelpers";
import Icon from "@/shared/components/Icon";

export default function KeyLimitModal({ isOpen, apiKey, onClose, onSave }) {
  const initialPeriod = apiKey?.limit?.resetPeriod || "unlimited";
  const initialMillions = apiKey?.limit?.tokenLimit != null
    ? tokensToMillionsString(apiKey.limit.tokenLimit)
    : "1";
  const rawExpiresAt = typeof apiKey?.expiresAt === "string" && Number.isFinite(Date.parse(apiKey.expiresAt))
    ? apiKey.expiresAt
    : null;
  const initialDateInput = rawExpiresAt ? toLocalDateInputValue(rawExpiresAt) : "";

  const [referenceNow] = useState(() => new Date());
  const [resetPeriod, setResetPeriod] = useState(initialPeriod);
  const [millionsInput, setMillionsInput] = useState(initialMillions);
  const [expiryMode, setExpiryMode] = useState(() => (
    initialDateInput ? detectExpiryPreset(initialDateInput) : "never"
  ));
  const [expiryDateInput, setExpiryDateInput] = useState(initialDateInput);
  const [limitFieldError, setLimitFieldError] = useState("");
  const [expiryFieldError, setExpiryFieldError] = useState("");
  const [apiError, setApiError] = useState("");
  const [saving, setSaving] = useState(false);

  if (!apiKey) return null;

  const currentMetrics = getLimitUsageMetrics(apiKey.limit);
  const currentPeriodMeta = LIMIT_PERIOD_META[currentMetrics.resetPeriod] || LIMIT_PERIOD_META.unlimited;
  const currentExpiryMetrics = getKeyExpiryMetrics(rawExpiresAt, apiKey.isExpired, referenceNow);

  const handlePeriodChange = (nextPeriod) => {
    setLimitFieldError("");
    setApiError("");
    if (nextPeriod !== "unlimited" && resetPeriod === "unlimited" && !String(millionsInput).trim()) {
      setMillionsInput("1");
    }
    setResetPeriod(nextPeriod);
  };

  const handleMillionsChange = (nextValue) => {
    setLimitFieldError("");
    setApiError("");
    setMillionsInput(nextValue);
  };

  const handleExpiryChange = ({ mode, dateInput }) => {
    setExpiryFieldError("");
    setApiError("");
    setExpiryMode(mode);
    setExpiryDateInput(dateInput);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const checkedLimit = parseAndValidateLimitInput(resetPeriod, millionsInput);
    const checkedExpiry = parseAndValidateExpiryInput(expiryMode, expiryDateInput, {
      initialExpiresAt: rawExpiresAt,
      initialDateInput,
      now: new Date(),
    });

    let hasError = false;
    if (!checkedLimit.ok) {
      setLimitFieldError(checkedLimit.error);
      hasError = true;
    } else {
      setLimitFieldError("");
    }

    if (!checkedExpiry.ok) {
      setExpiryFieldError(checkedExpiry.error);
      hasError = true;
    } else {
      setExpiryFieldError("");
    }

    if (hasError) return;

    setSaving(true);
    setApiError("");
    try {
      const result = await onSave(apiKey.id, {
        limit: checkedLimit.limit,
        expiresAt: checkedExpiry.expiresAt,
      });
      if (result && !result.ok) {
        setApiError(result.error || "Failed to update token limit and expiration.");
      }
    } catch (err) {
      setApiError(err?.message || "Failed to update token limit and expiration.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      title="Token Limit & Expiration"
      closeOnOverlay={!saving}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Key context & current usage + expiration snapshot */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border-subtle bg-surface-2/50 px-3 py-2.5 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-text-main truncate">{apiKey.name}</p>
            <p className="text-text-muted tabular-nums mt-0.5">
              Used: {currentMetrics.tokensUsed.toLocaleString()} tokens
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-surface border border-border px-2.5 py-0.5 text-[11px] font-medium text-text-muted">
              {currentMetrics.isLimited
                ? `${currentPeriodMeta.label} · ${formatMillionLabel(currentMetrics.tokenLimit)}`
                : "Unlimited"}
            </span>
            {currentExpiryMetrics.hasExpiry ? (
              currentExpiryMetrics.isExpired ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                  <Icon name="event_busy" className="text-[12px]" />
                  Expired
                </span>
              ) : (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px]",
                    currentExpiryMetrics.isExpiringSoon
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold"
                      : "bg-surface border border-border text-text-muted font-medium"
                  )}
                >
                  <Icon name="event" className="text-[12px]" />
                  Expires {currentExpiryMetrics.formattedDate}
                </span>
              )
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface border border-border px-2.5 py-0.5 text-[11px] font-medium text-text-muted">
                No expiry
              </span>
            )}
          </div>
        </div>

        <KeyLimitFields
          idPrefix={`edit-limit-${apiKey.id}`}
          resetPeriod={resetPeriod}
          millionsInput={millionsInput}
          onPeriodChange={handlePeriodChange}
          onMillionsChange={handleMillionsChange}
          error={limitFieldError}
          disabled={saving}
        />

        <div className="border-t border-border-subtle" />

        <KeyExpiryFields
          idPrefix={`edit-expiry-${apiKey.id}`}
          mode={expiryMode}
          dateInput={expiryDateInput}
          onChange={handleExpiryChange}
          initialExpiresAt={rawExpiresAt}
          initialDateInput={initialDateInput}
          wasOriginallyExpired={currentExpiryMetrics.isExpired}
          error={expiryFieldError}
          disabled={saving}
        />

        {apiError && <StatusAlert status={{ type: "error", message: apiError }} />}

        <div className="flex gap-2 pt-1">
          <Button type="submit" loading={saving} fullWidth>
            Save Changes
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={onClose}
            fullWidth
          >
            Cancel
          </Button>
        </div>
      </form>
    </Modal>
  );
}

KeyLimitModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  apiKey: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    expiresAt: PropTypes.string,
    isExpired: PropTypes.bool,
    limit: PropTypes.shape({
      resetPeriod: PropTypes.string,
      tokenLimit: PropTypes.number,
      tokensUsed: PropTypes.number,
      nextResetAt: PropTypes.string,
      isExceeded: PropTypes.bool,
      remainingTokens: PropTypes.number,
    }),
  }),
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
};
