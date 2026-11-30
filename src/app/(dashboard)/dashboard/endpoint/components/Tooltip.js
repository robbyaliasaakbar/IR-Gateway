"use client";

import Icon from "@/shared/components/Icon";

/** Inline tooltip, Swiss Precision style */
export default function Tooltip({ text }) {
  return (
    <span className="relative group inline-flex items-center">
      <Icon name="help" className="text-[14px] text-[#6E6B66] cursor-help" />
      <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 z-50 w-64 rounded-[6px] border border-[#575552] bg-[#242322] text-[#F4F1EA] text-[12px] leading-snug px-2.5 py-1.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-[2px_2px_0_#1C1B1A]">
        {text}
      </span>
    </span>
  );
}
