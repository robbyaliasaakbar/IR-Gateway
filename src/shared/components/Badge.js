"use client";

import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

const variants = {
  default: "bg-[#F5F2EB] text-[#575552] border border-[#DCD8D0]",
  neutral: "bg-[#F5F2EB] text-[#575552] border border-[#DCD8D0]",
  primary: "bg-[#FCE8E6] text-[#B81B22] border border-[#F5B7B1]",
  success: "bg-[#EAF0EB] text-[#285A48] border border-[#C5D8C9]",
  warning: "bg-[#FFF5E8] text-[#9A5512] border border-[#EBD4B4]",
  error: "bg-[#FEF2F2] text-[#B81B22] border border-[#FECACA]",
  info: "bg-[#F5F2EB] text-[#1C1B1A] border border-[#CBC6BC]",
};

const sizes = {
  sm: "px-2 py-0.5 text-[11.5px]",
  md: "px-2.5 py-0.5 text-[12.5px]",
  lg: "px-3 py-1 text-[13.5px]",
};

export default function Badge({
  children,
  variant = "default",
  size = "md",
  dot = false,
  icon,
  className,
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] font-mono font-semibold tabular-nums",
        variants[variant] || variants.default,
        sizes[size] || sizes.md,
        className
      )}
    >
      {dot && (
        <span
          className={cn(
            "size-1.5 rounded-full shrink-0",
            variant === "success" && "bg-[#285A48]",
            variant === "warning" && "bg-[#9A5512]",
            variant === "error" && "bg-[#B81B22]",
            variant === "info" && "bg-[#1C1B1A]",
            variant === "primary" && "bg-[#d62028]",
            (variant === "default" || variant === "neutral") && "bg-[#6E6B66]"
          )}
        />
      )}
      {icon && <Icon name={icon} className="text-[14px]" />}
      {children}
    </span>
  );
}
