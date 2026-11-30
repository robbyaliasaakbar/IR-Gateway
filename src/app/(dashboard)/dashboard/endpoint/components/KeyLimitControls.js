"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";
import {
  formatMillionLabel,
  formatNextResetLabel,
  getKeyExpiryMetrics,
  getLimitUsageMetrics,
  LIMIT_PERIOD_META,
} from "./keyLimitHelpers";
import Icon from "@/shared/components/Icon";

export default function KeyLimitControls({
  apiKey,
  onEditLimit,
  onResetUsage,
  resetting = false,
}) {
  const metrics = getLimitUsageMetrics(apiKey.limit);
  const expiryMetrics = getKeyExpiryMetrics(apiKey.expiresAt, apiKey.isExpired);
  const periodMeta = LIMIT_PERIOD_META[metrics.resetPeriod] || LIMIT_PERIOD_META.unlimited;
  const nextResetLabel = formatNextResetLabel(metrics.nextResetAt);
  const canReset = metrics.tokensUsed > 0 && !resetting;

  const expiryBadge = expiryMetrics.hasExpiry ? (
    expiryMetrics.isExpired ? (
      <span
        className="inline-flex items-center gap-1 rounded-xl bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold leading-snug text-red-600 dark:text-red-400"
        title={expiryMetrics.formattedDateTime ? `Expired ${expiryMetrics.formattedDateTime}` : undefined}
      >
        <Icon name="event_busy" className="text-[12px] shrink-0" />
        <span>Expired {expiryMetrics.formattedDate}</span>
      </span>
    ) : expiryMetrics.isExpiringSoon ? (
      <span
        className="inline-flex flex-wrap items-center gap-x-1 rounded-xl bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold leading-snug text-amber-700 dark:text-amber-400"
        title={expiryMetrics.formattedDateTime ? `Expires ${expiryMetrics.formattedDateTime}` : undefined}
      >
        <Icon name="schedule" className="text-[12px] shrink-0" />
        <span>Expires {expiryMetrics.formattedDate}</span>
        <span className="whitespace-nowrap">({expiryMetrics.countdownText})</span>
      </span>
    ) : (
      <span
        className="inline-flex items-center gap-1 rounded-xl bg-surface border border-border px-2 py-0.5 text-[11px] font-medium leading-snug text-text-muted"
        title={expiryMetrics.formattedDateTime ? `Expires ${expiryMetrics.formattedDateTime}` : undefined}
      >
        <Icon name="event" className="text-[12px] shrink-0" />
        <span>Valid until {expiryMetrics.formattedDate}</span>
      </span>
    )
  ) : (
    <span className="inline-flex items-center gap-1 rounded-xl bg-surface border border-border px-2 py-0.5 text-[11px] font-medium leading-snug text-text-muted">
      No expiry
    </span>
  );

  const actionButtons = (
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={() => onEditLimit(apiKey)}
        className="inline-flex items-center gap-1 rounded-[8px] border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text-main hover:border-primary/50 hover:text-primary transition-colors"
      >
        <Icon name="tune" className="text-[14px]" />
        Limit &amp; Expiry
      </button>
      <button
        type="button"
        disabled={!canReset}
        onClick={() => onResetUsage(apiKey)}
        title={metrics.tokensUsed === 0 ? "Token usage is already 0" : "Reset token usage to 0"}
        className="inline-flex items-center gap-1 rounded-[8px] border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text-muted hover:text-text-main hover:border-primary/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        <Icon name={resetting ? "progress_activity" : "restart_alt"} className={cn("text-[14px]", resetting && "animate-spin")} />
        Reset
      </button>
    </div>
  );

  if (!metrics.isLimited) {
    const unlimitedTone = expiryMetrics.isExpired
      ? "border-red-500/30 bg-red-500/[0.04]"
      : expiryMetrics.isExpiringSoon
        ? "border-amber-500/30 bg-amber-500/[0.04]"
        : "border-border-subtle bg-surface-2/40";

    return (
      <div
        className={cn(
          "mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2 transition-colors",
          unlimitedTone
        )}
        data-testid="key-limit"
      >
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-surface border border-border px-2 py-0.5 text-[11px] font-medium text-text-muted">
            <Icon name="all_inclusive" className="text-[12px]" />
            Unlimited
          </span>
          {expiryBadge}
          <span className="text-xs text-text-muted tabular-nums">
            Used: {metrics.tokensUsed.toLocaleString()} tokens
          </span>
        </div>

        {actionButtons}
      </div>
    );
  }

  const barColor = metrics.isExceeded || metrics.rawPct >= 100
    ? "bg-red-500"
    : metrics.isNearLimit
      ? "bg-amber-500"
      : "bg-primary";

  const containerTone = metrics.isExceeded || expiryMetrics.isExpired
    ? "border-red-500/30 bg-red-500/[0.04]"
    : metrics.isNearLimit || expiryMetrics.isExpiringSoon
      ? "border-amber-500/30 bg-amber-500/[0.04]"
      : "border-border-subtle bg-surface-2/40";

  return (
    <div
      className={cn("mt-2.5 rounded-[10px] border px-3 py-2.5 transition-colors", containerTone)}
      data-testid="key-limit"
    >
      {/* Top row: period, limit/expiry badges + actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
            <Icon name={periodMeta.icon} className="text-[12px]" />
            {periodMeta.label}
          </span>

          {metrics.isExceeded && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
              <Icon name="block" className="text-[12px]" />
              Limit Reached
            </span>
          )}

          {metrics.isNearLimit && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              <Icon name="warning" className="text-[12px]" />
              Near Limit
            </span>
          )}

          {expiryBadge}

          {nextResetLabel ? (
            <span className="text-[11px] text-text-muted">
              <span>Resets</span>{" "}
              <span>{nextResetLabel.replace(/^Resets\s+/, "")}</span>
            </span>
          ) : metrics.resetPeriod === "lifetime" ? (
            <span className="text-[11px] text-text-muted">Manual reset only</span>
          ) : null}
        </div>

        {actionButtons}
      </div>

      {/* Progress bar */}
      <div
        className="mt-2 h-1.5 w-full rounded-full overflow-hidden bg-black/10 dark:bg-white/10"
        role="progressbar"
        aria-valuenow={Math.round(metrics.clampedPct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Token usage for ${apiKey.name || "API key"}`}
      >
        <div
          className={cn("h-full rounded-full transition-all duration-300", barColor)}
          style={{ width: `${metrics.clampedPct}%` }}
        />
      </div>

      {/* Usage breakdown */}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs tabular-nums">
        <div>
          <span
            className={cn(
              "font-medium",
              metrics.isExceeded
                ? "text-red-600 dark:text-red-400"
                : metrics.isNearLimit
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-text-main"
            )}
          >
            {metrics.tokensUsed.toLocaleString()} / {metrics.tokenLimit.toLocaleString()} tokens
          </span>
          <span className="text-text-muted ml-1">({metrics.pctLabel}%)</span>
        </div>

        <span className="text-text-muted">
          Cap: {formatMillionLabel(metrics.tokenLimit)} · {metrics.remainingTokens.toLocaleString()} left
        </span>
      </div>
    </div>
  );
}

KeyLimitControls.propTypes = {
  apiKey: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    expiresAt: PropTypes.string,
    isExpired: PropTypes.bool,
    limit: PropTypes.shape({
      resetPeriod: PropTypes.string,
      tokenLimit: PropTypes.number,
      tokensUsed: PropTypes.number,
      periodStart: PropTypes.string,
      lastResetAt: PropTypes.string,
      nextResetAt: PropTypes.string,
      isExceeded: PropTypes.bool,
      remainingTokens: PropTypes.number,
    }),
  }).isRequired,
  onEditLimit: PropTypes.func.isRequired,
  onResetUsage: PropTypes.func.isRequired,
  resetting: PropTypes.bool,
};
