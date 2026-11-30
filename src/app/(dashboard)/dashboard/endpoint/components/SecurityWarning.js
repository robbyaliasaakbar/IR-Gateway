"use client";

import Icon from "@/shared/components/Icon";

/** Security warning banner with optional action link */
export default function SecurityWarning({ message, action }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2.5 rounded-[8px] bg-[#FFF5E8] border border-[#EBD4B4] text-[#9A5512]">
      <Icon name="warning" className="text-[16px] shrink-0" />
      <p className="text-[12.5px] flex-1 leading-snug">{message}</p>
      {action && (
        <a
          href={action.href}
          className="text-[12.5px] font-semibold underline shrink-0 hover:text-[#1C1B1A] transition-colors"
          onClick={action.href.startsWith("#") ? (e) => {
            e.preventDefault();
            document.getElementById(action.href.slice(1))?.scrollIntoView({ behavior: "smooth" });
          } : undefined}
        >
          {action.label}
        </a>
      )}
    </div>
  );
}
