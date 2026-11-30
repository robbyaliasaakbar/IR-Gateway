"use client";

import { cn } from "@/shared/utils/cn";
import { formatResetTime } from "./utils";

// Editorial color classes based on remaining percentage
const getColorClasses = (remainingPercentage) => {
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
};

// Format reset time display
const formatResetTimeDisplay = (resetTime) => {
  if (!resetTime) return null;

  try {
    const resetDate = new Date(resetTime);
    const now = new Date();
    const isToday = resetDate.toDateString() === now.toDateString();
    const isTomorrow = resetDate.toDateString() === new Date(now.getTime() + 86400000).toDateString();

    const timeStr = resetDate.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    if (isToday) return `Today, ${timeStr}`;
    if (isTomorrow) return `Tomorrow, ${timeStr}`;

    return resetDate.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return null;
  }
};

export default function QuotaProgressBar({
  percentage = 0,
  label = "",
  used = 0,
  total = 0,
  unlimited = false,
  resetTime = null,
  recurring = true,
}) {
  const colors = getColorClasses(percentage);
  const countdown = formatResetTime(resetTime);
  const resetDisplay = formatResetTimeDisplay(resetTime);
  const resetWord = recurring ? "Reset" : "Expires";
  const remaining = percentage;

  return (
    <div className="space-y-2">
      {/* Label and percentage */}
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-[#1C1B1A]">
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", colors.dot)} aria-hidden="true" />
          <span className={cn("font-mono font-semibold tabular-nums", colors.text)}>
            {remaining}%
          </span>
        </div>
      </div>

      {/* Progress bar */}
      {!unlimited && (
        <div className={cn("h-2 rounded-full overflow-hidden", colors.bgLight)}>
          <div
            className={cn("h-full transition-all duration-300", colors.bg)}
            style={{ width: `${Math.min(remaining, 100)}%` }}
          />
        </div>
      )}

      {/* Usage details and countdown */}
      <div className="flex items-center justify-between text-xs text-[#575552] font-mono tabular-nums">
        <span>
          {used.toLocaleString()} / {total.toLocaleString()} requests
        </span>
        {countdown !== "-" && (
          <div className="flex items-center gap-1">
            <span>•</span>
            <span className="font-medium text-[#1C1B1A]">{resetWord} in {countdown}</span>
          </div>
        )}
      </div>

      {/* Reset time display */}
      {resetDisplay && (
        <div className="text-xs text-[#6E6B66]">
          {resetWord} at {resetDisplay}
        </div>
      )}
    </div>
  );
}
