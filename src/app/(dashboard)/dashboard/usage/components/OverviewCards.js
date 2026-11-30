"use client";

import PropTypes from "prop-types";
import Card from "@/shared/components/Card";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

export default function OverviewCards({ stats }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 sm:gap-4">
      <Card className="flex min-w-0 flex-col items-center text-center gap-1.5 px-3 py-3.5 sm:px-4">
        <span className="font-mono text-[#575552] text-[12px] uppercase font-semibold tracking-[0.04em]">
          Total Requests
        </span>
        <span
          className="w-full truncate font-mono text-[20px] xl:text-[22px] font-bold text-[#1C1B1A] tabular-nums"
          title={fmt(stats.totalRequests)}
        >
          {fmt(stats.totalRequests)}
        </span>
      </Card>
      <Card className="flex min-w-0 flex-col items-center text-center gap-1.5 px-3 py-3.5 sm:px-4">
        <span className="font-mono text-[#575552] text-[12px] uppercase font-semibold tracking-[0.04em]">
          Total Input Tokens
        </span>
        <span
          className="w-full truncate font-mono text-[20px] xl:text-[22px] font-bold text-[#d62028] tabular-nums"
          title={fmt(stats.totalPromptTokens)}
        >
          {fmt(stats.totalPromptTokens)}
        </span>
      </Card>
      <Card className="flex min-w-0 flex-col items-center text-center gap-1.5 px-3 py-3.5 sm:px-4">
        <span className="font-mono text-[#575552] text-[12px] uppercase font-semibold tracking-[0.04em]">
          Cached Tokens
        </span>
        <span
          className="w-full truncate font-mono text-[20px] xl:text-[22px] font-bold text-[#575552] tabular-nums"
          title={fmt(stats.totalCachedTokens)}
        >
          {fmt(stats.totalCachedTokens)}
        </span>
      </Card>
      <Card className="flex min-w-0 flex-col items-center text-center gap-1.5 px-3 py-3.5 sm:px-4">
        <span className="font-mono text-[#575552] text-[12px] uppercase font-semibold tracking-[0.04em]">
          Output Tokens
        </span>
        <span
          className="w-full truncate font-mono text-[20px] xl:text-[22px] font-bold text-[#285A48] tabular-nums"
          title={fmt(stats.totalCompletionTokens)}
        >
          {fmt(stats.totalCompletionTokens)}
        </span>
      </Card>
      <Card className="flex min-w-0 flex-col items-center text-center gap-1.5 px-3 py-3.5 sm:px-4">
        <span className="font-mono text-[#575552] text-[12px] uppercase font-semibold tracking-[0.04em]">
          Est. Cost
        </span>
        <span
          className="w-full truncate font-mono text-[20px] xl:text-[22px] font-bold text-[#9A5512] tabular-nums"
          title={`~${fmtCost(stats.totalCost)}`}
        >
          ~{fmtCost(stats.totalCost)}
        </span>
        <span className="text-[11px] text-[#6E6B66]">Estimated, not actual billing</span>
      </Card>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
