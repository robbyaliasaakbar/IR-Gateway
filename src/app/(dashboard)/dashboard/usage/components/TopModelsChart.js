"use client";

import { useState, useMemo } from "react";
import PropTypes from "prop-types";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import Card from "@/shared/components/Card";
import { fmtCompactTokens } from "./tokenDisplay";

const COLORS = ["#d62028", "#1C1B1A", "#285A48", "#9A5512", "#575552"];

const truncate = (s, max = 22) => (s && s.length > max ? s.slice(0, max) + "…" : s || "");

export default function TopModelsChart({ byModel }) {
  const [viewMode, setViewMode] = useState("tokens");

  const chartData = useMemo(() => {
    if (!byModel) return [];
    return Object.values(byModel)
      .map((data) => ({
        name: truncate(data.rawModel || "Unknown"),
        tokens: (data.promptTokens || 0) + (data.completionTokens || 0),
        requests: data.requests || 0,
      }))
      .filter((d) => d[viewMode] > 0)
      .sort((a, b) => b[viewMode] - a[viewMode])
      .slice(0, 5);
  }, [byModel, viewMode]);

  const fmt = viewMode === "tokens" ? fmtCompactTokens : String;
  const label = viewMode === "tokens" ? "Tokens" : "Requests";

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[12.5px] font-semibold text-[#575552] uppercase tracking-[0.06em]">
          Top Models
        </span>
        <div className="grid grid-cols-2 items-center gap-1 rounded-[8px] border border-[#DCD8D0] bg-[#F5F2EB] p-1">
          <button
            type="button"
            onClick={() => setViewMode("tokens")}
            className={`px-2.5 py-0.5 rounded-[6px] text-[12.5px] font-semibold transition-colors ${
              viewMode === "tokens"
                ? "bg-[#1C1B1A] text-[#FCFBF9]"
                : "text-[#575552] hover:text-[#1C1B1A] hover:bg-[#EAE6DE]/70"
            }`}
          >
            Tokens
          </button>
          <button
            type="button"
            onClick={() => setViewMode("requests")}
            className={`px-2.5 py-0.5 rounded-[6px] text-[12.5px] font-semibold transition-colors ${
              viewMode === "requests"
                ? "bg-[#1C1B1A] text-[#FCFBF9]"
                : "text-[#575552] hover:text-[#1C1B1A] hover:bg-[#EAE6DE]/70"
            }`}
          >
            Requests
          </button>
        </div>
      </div>

      {!chartData.length ? (
        <div className="h-44 flex items-center justify-center text-[#575552] text-sm">No model usage yet</div>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 4, right: 40, left: 4, bottom: 4 }}
          >
            <CartesianGrid stroke="#DCD8D0" strokeDasharray="3 3" strokeOpacity={0.65} horizontal={false} />
            <XAxis
              type="number"
              tick={{ fontSize: 11, fill: "#6E6B66", fontFamily: "var(--font-mono)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={fmt}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 11, fill: "#575552", fontFamily: "var(--font-mono)" }}
              tickLine={false}
              axisLine={false}
              width={96}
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
              formatter={(value) => [fmt(value), label]}
            />
            <Bar dataKey={viewMode} radius={[0, 4, 4, 0]}>
              {chartData.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} fillOpacity={0.92} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

TopModelsChart.propTypes = {
  byModel: PropTypes.object,
};
