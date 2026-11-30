"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useNotificationStore } from "@/store/notificationStore";
import Sidebar from "../Sidebar";
import Header from "../Header";
import Icon from "../Icon";

function getToastStyle(type) {
  if (type === "success") {
    return {
      wrapper: "border-[#575552] border-l-[3px] border-l-[#285A48] bg-[#242322] text-[#F4F1EA]",
      iconColor: "text-[#62D9A2]",
      icon: "check_circle",
    };
  }
  if (type === "error") {
    return {
      wrapper: "border-[#575552] border-l-[3px] border-l-[#C8322B] bg-[#242322] text-[#F4F1EA]",
      iconColor: "text-[#F27B74]",
      icon: "error",
    };
  }
  if (type === "warning") {
    return {
      wrapper: "border-[#575552] border-l-[3px] border-l-[#9A5512] bg-[#242322] text-[#F4F1EA]",
      iconColor: "text-[#F0B464]",
      icon: "warning",
    };
  }
  return {
    wrapper: "border-[#575552] border-l-[3px] border-l-[#8A8782] bg-[#242322] text-[#F4F1EA]",
    iconColor: "text-[#DCD7CE]",
    icon: "info",
  };
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  // Preload heavy usage charts in background when browser is idle
  useEffect(() => {
    const preload = () => {
      import("@/shared/components/UsageStats").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/UsageChart").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/ProviderBarChart").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/TopModelsChart").catch(() => {});
    };
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(preload, { timeout: 4000 });
        return () => window.cancelIdleCallback(id);
      }
      const timer = setTimeout(preload, 2500);
      return () => clearTimeout(timer);
    }
  }, []);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#EFECE6] text-[#1C1B1A]">
      {/* Toast Viewport — bottom-right Swiss Precision */}
      <div className="fixed bottom-4 right-4 z-[80] flex w-[min(92vw,380px)] flex-col gap-2">
        {notifications.map((n) => {
          const style = getToastStyle(n.type);
          return (
            <div
              key={n.id}
              className={`rounded-[8px] border px-3.5 py-2.5 shadow-[2px_2px_0_#1C1B1A] ${style.wrapper}`}
            >
              <div className="flex items-start gap-2.5">
                <Icon name={style.icon} className={`text-[18px] leading-5 shrink-0 ${style.iconColor}`} />
                <div className="min-w-0 flex-1">
                  {n.title ? (
                    <p className="text-[13px] font-semibold text-[#F4F1EA] mb-0.5">{n.title}</p>
                  ) : null}
                  <p className="text-[13px] text-[#DCD7CE] whitespace-pre-wrap break-words leading-snug">
                    {n.message}
                  </p>
                </div>
                {n.dismissible ? (
                  <button
                    type="button"
                    onClick={() => removeNotification(n.id)}
                    className="text-[#B5B0A6] hover:text-[#F4F1EA] p-0.5 rounded transition-colors shrink-0"
                    aria-label="Dismiss notification"
                  >
                    <Icon name="close" className="text-[16px]" />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#1C1B1A]/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar - Desktop */}
      <div className="hidden lg:flex shrink-0">
        <Sidebar />
      </div>

      {/* Sidebar - Mobile */}
      <div
        className={`fixed inset-y-0 left-0 z-50 transform lg:hidden transition-transform duration-300 ease-in-out ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar onClose={() => setSidebarOpen(false)} />
      </div>

      {/* Main content */}
      <main className="flex flex-col flex-1 h-full min-w-0 relative bg-[#EFECE6] isolate">
        <Header key={pathname} onMenuClick={() => setSidebarOpen(true)} />
        <div
          className={`flex-1 overflow-y-auto custom-scrollbar ${
            pathname === "/dashboard/basic-chat" ? "flex flex-col overflow-hidden" : "p-5 sm:p-6 lg:p-8"
          }`}
        >
          <div
            className={`${
              pathname === "/dashboard/basic-chat"
                ? "flex-1 w-full h-full flex flex-col"
                : "max-w-7xl mx-auto"
            }`}
          >
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
