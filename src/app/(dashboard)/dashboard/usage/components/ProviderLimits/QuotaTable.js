"use client";

import { useEffect, useMemo, useState } from "react";
import { formatResetTime, getRemainingPercentage } from "./utils";
import Icon from "@/shared/components/Icon";

const PAGE_SIZE = 10;

/**
 * Format reset time display (Today, 12:00 PM)
 */
function formatResetTimeDisplay(resetTime) {
  if (!resetTime) return null;

  try {
    const date = new Date(resetTime);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    let dayStr = "";
    if (date >= today && date < tomorrow) {
      dayStr = "Today";
    } else if (date >= tomorrow && date < new Date(tomorrow.getTime() + 24 * 60 * 60 * 1000)) {
      dayStr = "Tomorrow";
    } else {
      dayStr = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }

    const timeStr = date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    return `${dayStr}, ${timeStr}`;
  } catch {
    return null;
  }
}

/**
 * Get editorial color classes based on remaining percentage
 */
function getColorClasses(remainingPercentage) {
  if (remainingPercentage > 70) {
    return {
      text: "text-[#285A48]",
      bg: "bg-[#285A48]",
      bgLight: "bg-[#EAF0EB]",
      dot: "bg-[#285A48]",
    };
  }

  if (remainingPercentage >= 30) {
    return {
      text: "text-[#9A5512]",
      bg: "bg-[#9A5512]",
      bgLight: "bg-[#FFF5E8]",
      dot: "bg-[#9A5512]",
    };
  }

  return {
    text: "text-[#B81B22]",
    bg: "bg-[#B81B22]",
    bgLight: "bg-[#FEF2F2]",
    dot: "bg-[#B81B22]",
  };
}

function sortQuotas(quotas, sortMode) {
  if (sortMode === "remaining-asc") {
    return [...quotas].sort((a, b) => a.remaining - b.remaining || a.name.localeCompare(b.name));
  }

  if (sortMode === "remaining-desc") {
    return [...quotas].sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));
  }

  return quotas;
}

/**
 * Quota Table Component - Table-based display for quota data
 */
export default function QuotaTable({
  quotas = [],
  compact = false,
  sortMode = "default",
  showSortLabel = false,
  onHideQuota = null,
}) {
  const [page, setPage] = useState(1);

  const normalizedQuotas = useMemo(
    () => quotas.map((quota, index) => ({
      ...quota,
      index,
      remaining: getRemainingPercentage(quota),
    })),
    [quotas],
  );

  const sortedQuotas = useMemo(
    () => sortQuotas(normalizedQuotas, sortMode),
    [normalizedQuotas, sortMode],
  );

  const totalPages = Math.max(1, Math.ceil(sortedQuotas.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [sortMode, quotas]);

  useEffect(() => {
    setPage((currentPage) => Math.min(currentPage, totalPages));
  }, [totalPages]);

  if (!quotas || quotas.length === 0) {
    return null;
  }

  const currentPageRows = sortedQuotas.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const pageStart = sortedQuotas.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const pageEnd = Math.min(page * PAGE_SIZE, sortedQuotas.length);

  const cellPad = compact ? "py-1.5 px-1.5" : "py-2 px-3";
  const nameText = compact ? "text-[12px]" : "text-sm";
  const resetPrimary = compact ? "text-[12px]" : "text-sm";
  const resetSecondary = compact ? "text-[11px] leading-tight" : "text-xs";
  const sortLabel = "Sorted by account remaining";
  const hasHideAction = typeof onHideQuota === "function";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-[11px] text-[#6E6B66] tabular-nums">
          {sortedQuotas.length} quota{sortedQuotas.length > 1 ? "s" : ""}
        </div>
        {showSortLabel && (
          <div className="rounded-[6px] border border-[#DCD8D0] bg-[#F7F5F0] px-2 py-0.5 text-[11px] text-[#575552]">
            {sortLabel}
          </div>
        )}
      </div>

      <div className="space-y-px">
        {currentPageRows.map((quota) => {
          const isUnlimited = quota.unlimited === true;
          const isCreditBalance = quota.isCreditBalance === true;
          const colors = isCreditBalance
            ? { text: "text-[#1C1B1A]", bg: "bg-[#1C1B1A]", bgLight: "bg-[#F5F2EB]", dot: "bg-[#1C1B1A]" }
            : getColorClasses(quota.colorPercentage ?? quota.remaining);
          const countdown = quota.neverExpires ? "-" : formatResetTime(quota.resetAt);
          const seeDetails = !quota.neverExpires && !quota.resetAt && Boolean(quota.detailUrl);
          const resetDisplay = quota.emptyMessage
            ? quota.emptyMessage
            : quota.neverExpires
            ? "Never expires"
            : seeDetails
              ? "See details"
              : formatResetTimeDisplay(quota.resetAt);
          const resetSecondaryText = seeDetails && quota.detailUrl ? quota.detailUrl : resetDisplay;
          const recurring = quota.recurring !== false;
          const countdownLabel = recurring ? `in ${countdown}` : `expires in ${countdown}`;

          const renderResetCell = (className) =>
            seeDetails ? (
              <a
                href={quota.detailUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${className} inline-flex items-center gap-0.5 hover:text-[#d62028] hover:underline`}
                title={`Open usage details: ${resetSecondaryText}`}
                aria-label={`Open usage details for ${quota.name}`}
              >
                {resetDisplay}
                <Icon name="open_in_new" className="text-[12px]" />
              </a>
            ) : (
              resetDisplay
            );

          return (
            <div
              key={`${quota.name}-${quota.index}`}
              className={`flex items-center gap-2 border-b border-[#EAE6DF] hover:bg-[#F4F1EA] transition-colors ${cellPad}`}
            >
              {/* Name */}
              <div className="flex w-36 min-w-0 items-center gap-2">
                {isCreditBalance ? (
                  <Icon name="account_balance_wallet" className="text-[14px] text-[#575552] shrink-0" />
                ) : (
                  <span className={`size-2 rounded-full shrink-0 ${colors.dot}`} aria-hidden="true" />
                )}
                <span className={`${nameText} font-medium text-[#1C1B1A] truncate`}>
                  {quota.name}
                </span>
              </div>

              {/* Progress + used/total */}
              <div className={`min-w-0 flex-1 ${compact ? "space-y-1" : "space-y-1.5"}`}>
                {!isUnlimited && !isCreditBalance && (
                <div className={`${compact ? "h-1.5" : "h-2"} rounded-full overflow-hidden border ${colors.bgLight} ${
                  quota.remaining === 0 ? "border-[#DCD8D0]" : "border-transparent"
                }`}>
                  <div
                    className={`h-full transition-all duration-300 ${colors.bg}`}
                    style={{ width: `${Math.min(quota.remaining, 100)}%` }}
                  />
                </div>
                )}

                <div className={`flex items-center justify-between gap-1 min-w-0 font-mono tabular-nums ${compact ? "text-[11px]" : "text-xs"}`}>
                  <span
                    className="text-[#575552] truncate"
                    title={
                      isUnlimited
                        ? `${quota.used.toLocaleString()} used · Unlimited`
                        : isCreditBalance
                        ? `Credit balance: ${quota.total.toFixed(2)} ${quota.currency || ""}`
                        : `${quota.used.toLocaleString()} / ${quota.total > 0 ? quota.total.toLocaleString() : "∞"}`
                    }
                  >
                    {isUnlimited
                      ? `${quota.used.toLocaleString()} used · Unlimited`
                      : isCreditBalance
                      ? `Credit: ${quota.total.toFixed(2)} ${quota.currency || ""}`
                      : `${quota.used.toLocaleString()} / ${quota.total > 0 ? quota.total.toLocaleString() : "∞"}${
                          quota.unit ? ` ${quota.unit}` : ""
                        }`}
                  </span>
                  <span className={`font-semibold ${isUnlimited ? "text-[#285A48]" : isCreditBalance ? "text-[#1C1B1A]" : colors.text} shrink-0`}>
                    {isUnlimited ? "Unlimited" : isCreditBalance ? "" : `${quota.remaining}%`}
                  </span>
                </div>
              </div>

              {/* Reset time */}
              <div className="min-w-0 shrink">
                {countdown !== "-" || resetDisplay ? (
                  compact ? (
                    <div
                      className={`${resetPrimary} font-mono tabular-nums text-[#1C1B1A] font-medium truncate`}
                      title={resetSecondaryText || ""}
                    >
                      {countdown !== "-" ? countdownLabel : renderResetCell(resetPrimary)}
                    </div>
                  ) : (
                    <div className="min-w-0 space-y-0.5">
                      {countdown !== "-" && (
                        <div className={`${resetPrimary} font-mono tabular-nums text-[#1C1B1A] font-medium truncate`}>
                          {countdownLabel}
                        </div>
                      )}
                      {resetDisplay && (
                        <div className={`${resetSecondary} text-[#575552] truncate`}>
                          {renderResetCell(resetSecondary)}
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <div className={`${resetPrimary} text-[#6E6B66] italic`}>N/A</div>
                )}
              </div>

              {/* Hide action */}
              {hasHideAction && (
                <button
                  type="button"
                  onClick={() => onHideQuota(quota)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[#6E6B66] transition-colors hover:bg-[#EAE6DF] hover:text-[#1C1B1A]"
                  title="Hide this quota row"
                  aria-label={`Hide quota ${quota.name}`}
                >
                  <Icon name="visibility_off" className="text-[15px]" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {totalPages > 1 && (
        <div className="rounded-[8px] border border-[#DCD8D0] bg-[#F7F5F0] px-2.5 py-2">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#575552] tabular-nums">
            <span>
              Showing {pageStart}-{pageEnd} of {sortedQuotas.length}
            </span>
            <span>
              Page {page} / {totalPages}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
              disabled={page === 1}
              className="flex h-7 items-center rounded-[6px] border border-[#CBC6BC] bg-[#FFFFFF] px-2.5 text-[11.5px] font-medium text-[#1C1B1A] transition-colors hover:bg-[#F4F1EA] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setPage((currentPage) => Math.min(totalPages, currentPage + 1))}
              disabled={page === totalPages}
              className="flex h-7 items-center rounded-[6px] border border-[#CBC6BC] bg-[#FFFFFF] px-2.5 text-[11.5px] font-medium text-[#1C1B1A] transition-colors hover:bg-[#F4F1EA] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
