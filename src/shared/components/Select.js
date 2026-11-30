"use client";

import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

export default function Select({
  label,
  options = [],
  value,
  onChange,
  placeholder = "Select an option",
  error,
  hint,
  disabled = false,
  required = false,
  className,
  selectClassName,
  ...props
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label className="text-[13.5px] font-medium text-[#1C1B1A]">
          {label}
          {required && <span className="text-[#d62028] ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          value={value}
          onChange={onChange}
          disabled={disabled}
          className={cn(
            "w-full min-h-[40px] py-2 px-3 pr-10 text-[#1C1B1A]",
            "bg-[#FFFFFF] border border-[#CBC6BC] rounded-[8px] appearance-none",
            "focus:outline-none focus:border-[#1C1B1A] focus:ring-2 focus:ring-[#d62028]/20",
            "transition-colors duration-150 disabled:opacity-55 disabled:bg-[#F7F5F0] disabled:cursor-not-allowed",
            "text-[16px] sm:text-[14.5px]",
            error && "border-[#B81B22] focus:border-[#B81B22] focus:ring-[#B81B22]/25",
            selectClassName
          )}
          {...props}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-[#575552]">
          <Icon name="expand_more" className="text-[20px]" />
        </div>
      </div>
      {error && (
        <p className="text-[12.5px] text-[#B81B22] flex items-center gap-1">
          <Icon name="error" className="text-[14px]" />
          {error}
        </p>
      )}
      {hint && !error && (
        <p className="text-[12.5px] text-[#575552]">{hint}</p>
      )}
    </div>
  );
}
