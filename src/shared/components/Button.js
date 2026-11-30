"use client";

import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

const variants = {
  primary:
    "bg-[#d62028] hover:bg-[#b81b22] text-[#FCFBF9] border border-[#d62028] hover:border-[#b81b22] disabled:bg-[#EAE6DF] disabled:border-[#DCD8D0] disabled:text-[#8A8782]",
  secondary:
    "bg-[#FFFFFF] hover:bg-[#F4F1EA] text-[#1C1B1A] border border-[#CBC6BC] hover:border-[#9E998F] disabled:opacity-50",
  outline:
    "border border-[#CBC6BC] text-[#1C1B1A] bg-transparent hover:bg-[#F4F1EA] hover:border-[#1C1B1A]",
  ghost:
    "text-[#575552] hover:bg-[#F4F1EA] hover:text-[#1C1B1A] border border-transparent",
  danger:
    "bg-[#B81B22] hover:bg-[#99161C] text-[#FCFBF9] border border-[#B81B22] disabled:bg-[#EAE6DF] disabled:border-[#DCD8D0] disabled:text-[#8A8782]",
  success:
    "bg-[#285A48] hover:bg-[#1E4638] text-[#FCFBF9] border border-[#285A48] disabled:bg-[#EAE6DF] disabled:border-[#DCD8D0] disabled:text-[#8A8782]",
};

const sizes = {
  xs: "h-7 px-2.5 text-[12px] rounded-[6px] gap-1.5",
  sm: "h-8 px-3 text-[13px] rounded-[8px]",
  md: "h-10 px-4 text-[14px] rounded-[8px]",
  lg: "h-11 px-6 text-[14.5px] rounded-[8px]",
};

export default function Button({
  children,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  disabled = false,
  loading = false,
  fullWidth = false,
  className,
  ...props
}) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 font-semibold tracking-[0.01em] transition-colors duration-150 ease-out cursor-pointer",
        "disabled:opacity-55 disabled:cursor-not-allowed",
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        fullWidth && "w-full",
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <Icon name="progress_activity" className={cn("animate-spin", size === "xs" ? "text-[14px]" : "text-[18px]")} />
      ) : icon ? (
        <Icon name={icon} className={cn(size === "xs" ? "text-[14px]" : "text-[18px]")} />
      ) : null}
      {children}
      {iconRight && !loading && (
        <Icon name={iconRight} className={cn(size === "xs" ? "text-[14px]" : "text-[18px]")} />
      )}
    </button>
  );
}
