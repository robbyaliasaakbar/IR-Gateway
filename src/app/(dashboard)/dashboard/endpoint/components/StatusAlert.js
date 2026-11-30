"use client";

/** Reusable status alert */
export default function StatusAlert({ status, className = "" }) {
  const renderMessage = (msg) => {
    const parts = msg.split(/(https?:\/\/[^\s]+)/g);
    return parts.map((part, i) =>
      /^https?:\/\//.test(part)
        ? <a key={i} href={part} target="_blank" rel="noreferrer" className="underline font-medium">{part}</a>
        : part
    );
  };

  const tone = status.type === "success"
    ? "bg-[#EAF0EB] border border-[#C5D8C9] text-[#285A48]"
    : status.type === "warning"
      ? "bg-[#FFF5E8] border border-[#EBD4B4] text-[#9A5512]"
      : status.type === "info"
        ? "bg-[#F5F2EB] border border-[#DCD8D0] text-[#1C1B1A]"
        : "bg-[#FEF2F2] border border-[#FECACA] text-[#B81B22]";

  return (
    <div className={`px-3 py-2 rounded-[8px] text-[13px] ${tone} ${className}`}>
      {renderMessage(status.message)}
    </div>
  );
}
