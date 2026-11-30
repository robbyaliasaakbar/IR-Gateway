"use client";

import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

export default function Input({
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  error,
  hint,
  icon,
  disabled = false,
  required = false,
  className,
  inputClassName,
  ...props
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={props.id} className="text-[13.5px] font-medium text-[#1C1B1A]">
          {label}
          {required && <span className="text-[#d62028] ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-[#6E6B66]">
            <Icon name={icon} className="text-[19px]" />
          </div>
        )}
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          disabled={disabled}
          className={cn(
            "w-full min-h-[40px] py-2 px-3 text-[#1C1B1A] bg-[#FFFFFF] rounded-[8px]",
            "border border-[#CBC6BC] placeholder-[#8A8782]",
            "focus:outline-none focus:border-[#1C1B1A] focus:ring-2 focus:ring-[#d62028]/20",
            "transition-colors duration-150 ease-out disabled:opacity-55 disabled:bg-[#F7F5F0] disabled:cursor-not-allowed",
            // iOS zoom fix: 16px on mobile, 14.5px on sm+
            "text-[16px] sm:text-[14.5px]",
            icon && "pl-10",
            error && "border-[#B81B22] focus:border-[#B81B22] focus:ring-[#B81B22]/25",
            inputClassName
          )}
          {...props}
        />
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
