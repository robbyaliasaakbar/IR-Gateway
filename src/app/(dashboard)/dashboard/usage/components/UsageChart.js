"use client";

import { useState, useEffect, useCallback } from "react";
import PropTypes from "prop-types";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import Card from "@/shared/components/Card";
import { fmtCompactTokens } from "./tokenDisplay";

const fmtCost = (n) => `$${(n || 0).toFixed(4)}`;
const fmtRequests = (n) => String(n || 0);

const VIEW_MODES = [
  { value: "tokens", label: "Tokens" },
  { value: "requests", label: "Requests" },
  { value: "cost", label: "Cost" },
];

const VIEW_CONFIG = {
  tokens:   { dataKey: "tokens",   color: "#d62028", gradId: "gradTokens",   formatter: fmtCompactTokens, label: "Tokens" },
  requests: { dataKey: "requests", color: "#1C1B1A", gradId: "gradRequests", formatter: fmtRequests,      label: "Requests" },
  cost:     { dataKey: "cost",     color: "#9A5512", gradId: "gradCost",     formatter: fmtCost,          label: "Cost" },
};

export default function UsageChart({ period = "7d" }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("tokens");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/usage/chart?period=${period}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (e) {
      console.error("Failed to fetch chart data:", e);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const cfg = VIEW_CONFIG[viewMode];
  const hasData = data.some((d) => (d[cfg.dataKey] || 0) > 0);

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <div
        className="grid w-full items-center gap-1 rounded-[8px] border border-[#DCD8D0] bg-[#F5F2EB] p-1 sm:w-auto sm:self-start"
        style={{ gridTemplateColumns: `repeat(${VIEW_MODES.length}, minmax(0, 1fr))` }}
      >
        {VIEW_MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => setViewMode(m.value)}
            className={`px-3 py-1 rounded-[6px] text-[13px] font-semibold transition-colors ${
              viewMode === m.value
                ? "bg-[#1C1B1A] text-[#FCFBF9]"
                : "text-[#575552] hover:text-[#1C1B1A] hover:bg-[#EAE6DE]/70"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-48 flex items-center justify-center text-[#575552] text-sm">Loading...</div>
      ) : !hasData ? (
        <div className="h-48 flex items-center justify-center text-[#575552] text-sm">No data for this period</div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="gradTokens" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#d62028" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#d62028" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradRequests" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#1C1B1A" stopOpacity={0.18} />
                <stop offset="95%" stopColor="#1C1B1A" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradCost" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#9A5512" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#9A5512" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#DCD8D0" strokeDasharray="3 3" strokeOpacity={0.65} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#6E6B66", fontFamily: "var(--font-mono)" }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#6E6B66", fontFamily: "var(--font-mono)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={cfg.formatter}
              width={54}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#242322",
                border: "1px solid #575552",
                borderRadius: "6px",
                fontSize: "12px",
                fontFamily: "var(--font-mono)",
                color: "#F4F1EA",
                boxShadow: "2px 2px 0 #1C1B1A",
              }}
              labelStyle={{ color: "#B5B0A6", marginBottom: "2px" }}
              itemStyle={{ color: "#F4F1EA" }}
              formatter={(value) => [cfg.formatter(value), cfg.label]}
            />
            <Area
              type="monotone"
              dataKey={cfg.dataKey}
              stroke={cfg.color}
              strokeWidth={2}
              fill={`url(#${cfg.gradId})`}
              dot={false}
              activeDot={{ r: 4, fill: cfg.color, stroke: "#FCFBF9", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

UsageChart.propTypes = {
  period: PropTypes.string,
};
