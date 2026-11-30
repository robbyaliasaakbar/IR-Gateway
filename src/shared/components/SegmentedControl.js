"use client";

import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

export default function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  className,
}) {
  const sizes = {
    sm: "h-7 text-[12.5px]",
    md: "h-9 text-[13.5px]",
    lg: "h-10 text-[14.5px]",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center p-1 rounded-[8px] overflow-x-auto",
        "bg-[#F5F2EB] border border-[#DCD8D0]",
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "shrink-0 px-3.5 rounded-[6px] font-semibold transition-colors",
            sizes[size] || sizes.md,
            value === option.value
              ? "bg-[#1C1B1A] text-[#FCFBF9]"
              : "text-[#575552] hover:text-[#1C1B1A] hover:bg-[#EAE6DE]/70"
          )}
        >
          {option.icon && (
            <Icon name={option.icon} className="text-[16px] mr-1.5 align-middle" />
          )}
          {option.label}
        </button>
      ))}
    </div>
  );
}
