"use client";

import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

export default function Card({
  children,
  title,
  subtitle,
  icon,
  action,
  padding = "md",
  hover = false,
  elev = false,
  className,
  ...props
}) {
  const paddings = {
    none: "",
    xs: "p-3",
    sm: "p-4",
    md: "p-6",
    lg: "p-8",
  };

  return (
    <div
      className={cn(
        "bg-[#FCFBF9] border border-[#DCD8D0] rounded-[12px]",
        elev && "shadow-[var(--shadow-elevated)] border-[#CBC6BC]",
        hover && "hover:border-[#CBC6BC] hover:bg-[#FFFFFF] transition-colors cursor-pointer",
        paddings[padding],
        className
      )}
      {...props}
    >
      {(title || action) && (
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            {icon && (
              <div className="p-2 rounded-[8px] bg-[#F5F2EB] border border-[#DCD8D0] text-[#575552]">
                <Icon name={icon} className="text-[20px]" />
              </div>
            )}
            <div>
              {title && (
                <h3 className="text-[#1C1B1A] font-semibold text-[16px] leading-snug">{title}</h3>
              )}
              {subtitle && (
                <p className="text-[13.5px] text-[#575552]">{subtitle}</p>
              )}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

Card.Section = function CardSection({ children, className, ...props }) {
  return (
    <div
      className={cn(
        "p-4 rounded-[8px]",
        "bg-[#F7F5F0] border border-[#EAE6DF]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

Card.Row = function CardRow({ children, className, ...props }) {
  return (
    <div
      className={cn(
        "p-3 -mx-3 px-3 transition-colors",
        "border-b border-[#EAE6DF] last:border-b-0",
        "hover:bg-[#F4F1EA]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

Card.ListItem = function CardListItem({
  children,
  actions,
  className,
  ...props
}) {
  return (
    <div
      className={cn(
        "group flex items-center justify-between p-3 -mx-3 px-3",
        "border-b border-[#EAE6DF] last:border-b-0",
        "hover:bg-[#F4F1EA] transition-colors",
        className
      )}
      {...props}
    >
      <div className="flex-1 min-w-0">{children}</div>
      {actions && (
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {actions}
        </div>
      )}
    </div>
  );
};
