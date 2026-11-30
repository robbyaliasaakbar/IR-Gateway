"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import useSettingsStore from "@/store/settingsStore";
import Button from "./Button";
import { ConfirmModal } from "./Modal";
import Icon from "./Icon";
import BrandMark from "./BrandMark";

const VISIBLE_MEDIA_KINDS = ["embedding", "image", "video", "tts", "stt", "systemone"];
// Combined entry: webSearch + webFetch share one page at /dashboard/media-providers/web
const COMBINED_WEB_ITEM = { id: "web", label: "Web Fetch & Search", icon: "travel_explore", href: "/dashboard/media-providers/web" };

const navItems = [
  { href: "/dashboard/endpoint", label: "Endpoint & Key", icon: "api" },
  { href: "/dashboard/providers", label: "Providers", icon: "dns" },
  { href: "/dashboard/combos", label: "Combo & Vision Adapter", icon: "layers" },
  { href: "/dashboard/usage", label: "Usage", icon: "bar_chart" },
  { href: "/dashboard/quota", label: "Quota Tracker", icon: "data_usage" },
  { href: "/dashboard/token-saver", label: "Token Saver", icon: "savings" },
  { href: "/dashboard/cli-tools", label: "CLI Tools", icon: "terminal" },
];

const debugItems = [
  { href: "/dashboard/console-log", label: "Console Log", icon: "terminal" },
  { href: "/dashboard/translator", label: "Translator", icon: "translate" },
];

const systemItems = [
  { href: "/dashboard/proxy-pools", label: "Proxy Pools", icon: "lan" },
  { href: "/dashboard/skills", label: "Skills", icon: "extension" },
];

export default function Sidebar({ onClose }) {
  const pathname = usePathname();
  const [mediaOpen, setMediaOpen] = useState(() => pathname.startsWith("/dashboard/media-providers"));
  const [isDisconnected, setIsDisconnected] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [shutdownCountdown, setShutdownCountdown] = useState(0);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const { copied, copy } = useCopyToClipboard(2000);

  const INSTALL_CMD = UPDATER_CONFIG.installCmdLatest;

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data?.enableTranslator) setEnableTranslator(true);
    });
  }, []);

  // Lazy check for new npm version in background after initial render
  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/version")
        .then(res => res.json())
        .then(data => { if (data.hasUpdate) setUpdateInfo(data); })
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const isActive = (href) => {
    if (href === "/dashboard/endpoint") {
      return pathname === "/dashboard" || pathname.startsWith("/dashboard/endpoint");
    }
    return pathname.startsWith(href);
  };

  // Open manual update panel (no countdown yet — user must click Copy to trigger shutdown)
  const handleUpdate = () => {
    setShowUpdateModal(false);
    setIsUpdating(true);
  };

  // Triggered by Copy button inside ManualUpdatePanel: copy + countdown + shutdown
  const handleCopyAndShutdown = async () => {
    try { await navigator.clipboard.writeText(INSTALL_CMD); } catch { /* clipboard blocked */ }
    copy(INSTALL_CMD);
    let remaining = UPDATER_CONFIG.shutdownCountdownSec;
    setShutdownCountdown(remaining);
    const timer = setInterval(() => {
      remaining -= 1;
      setShutdownCountdown(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        fetch("/api/version/shutdown", { method: "POST" }).catch(() => {});
        setIsDisconnected(true);
      }
    }, 1000);
  };

  const handleCancelUpdate = () => {
    setIsUpdating(false);
    setShutdownCountdown(0);
  };

  return (
    <>
      <aside className="shell-obsidian flex w-[280px] flex-col border-r border-white/[0.08] bg-[#282827] text-[#DCD7CE] min-h-full select-none">
        {/* Brand Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <Link href="/dashboard" onClick={onClose} className="flex items-center gap-3 min-w-0">
              <BrandMark size={36} className="shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="text-[16px] font-semibold tracking-tight text-[#F4F1EA] leading-tight truncate">
                  {APP_CONFIG.name}
                </span>
                <span className="font-mono text-[12px] text-[#B5B0A6] tabular-nums">
                  v{APP_CONFIG.version}
                </span>
              </div>
            </Link>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                className="lg:hidden flex items-center justify-center size-9 rounded-[8px] border border-white/[0.12] bg-[#212120] text-[#DCD7CE] hover:text-[#F4F1EA] hover:border-[#F27B74] transition-colors shrink-0"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            )}
          </div>

          {updateInfo && (
            <div className="flex flex-col gap-2 rounded-[8px] border border-[#d62028]/50 bg-[#191918] p-2.5">
              <span className="font-mono text-[12px] font-semibold text-[#62D9A2]">
                New version available: v{updateInfo.latestVersion}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowUpdateModal(true)}
                  className="px-2.5 py-1 rounded-[6px] bg-[#d62028] hover:bg-[#b81b22] text-[#FCFBF9] text-[12px] font-semibold transition-colors cursor-pointer shrink-0"
                >
                  Update now
                </button>
                <button
                  onClick={() => copy(INSTALL_CMD)}
                  title="Copy install command"
                  className="flex-1 text-left hover:opacity-85 transition-opacity cursor-pointer min-w-0"
                >
                  <code className="block text-[11px] text-[#B5B0A6] font-mono truncate">
                    {copied ? "Copied" : INSTALL_CMD}
                  </code>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 flex flex-col px-3 py-3 overflow-y-auto shell-scrollbar">
          <div className="space-y-0.5">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  className={cn(
                    "relative flex items-center gap-3 min-h-[38px] px-3 py-1.5 rounded-[8px] transition-colors group",
                    active
                      ? "bg-white/[0.065] text-[#F4F1EA] font-semibold"
                      : "text-[#DCD7CE] hover:bg-white/[0.055] hover:text-[#F4F1EA]"
                  )}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#d62028]"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    name={item.icon}
                    filled={active}
                    className={cn(
                      "text-[18px] transition-colors",
                      active
                        ? "text-[#F27B74]"
                        : "text-[#B5B0A6] group-hover:text-[#F27B74]"
                    )}
                  />
                  <span className="text-[14.5px] leading-snug truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>

          {/* System section */}
          <div className="-mx-3 mt-4 px-3 pt-3 pb-2 border-t border-white/[0.08] bg-[#212120]/60 space-y-0.5 flex-1">
            <p className="px-3 font-mono text-[12px] font-semibold text-[#B5B0A6] uppercase tracking-[0.08em] mb-2">
              System
            </p>

            {/* Media Providers accordion */}
            <button
              type="button"
              onClick={() => setMediaOpen((v) => !v)}
              aria-expanded={mediaOpen}
              className={cn(
                "relative w-full flex items-center gap-3 min-h-[38px] px-3 py-1.5 rounded-[8px] transition-colors group",
                pathname.startsWith("/dashboard/media-providers")
                  ? "bg-white/[0.065] text-[#F4F1EA] font-semibold"
                  : "text-[#DCD7CE] hover:bg-white/[0.055] hover:text-[#F4F1EA]"
              )}
            >
              {pathname.startsWith("/dashboard/media-providers") && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#d62028]"
                  aria-hidden="true"
                />
              )}
              <Icon
                name="perm_media"
                filled={pathname.startsWith("/dashboard/media-providers")}
                className={cn(
                  "text-[18px] transition-colors",
                  pathname.startsWith("/dashboard/media-providers")
                    ? "text-[#F27B74]"
                    : "text-[#B5B0A6] group-hover:text-[#F27B74]"
                )}
              />
              <span className="text-[14.5px] flex-1 text-left truncate">Media Providers</span>
              <Icon
                name="expand_more"
                className="text-[16px] text-[#B5B0A6] transition-transform"
                style={{ transform: mediaOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              />
            </button>
            {mediaOpen && (
              <div className="ml-4 pl-3 border-l-[1.5px] border-white/[0.12] space-y-0.5 my-1">
                {MEDIA_PROVIDER_KINDS.filter((k) => VISIBLE_MEDIA_KINDS.includes(k.id)).map((kind) => {
                  const subActive = pathname.startsWith(`/dashboard/media-providers/${kind.id}`);
                  return (
                    <Link
                      key={kind.id}
                      href={`/dashboard/media-providers/${kind.id}`}
                      onClick={onClose}
                      className={cn(
                        "flex items-center gap-2.5 px-3 py-1.5 rounded-[6px] transition-colors group",
                        subActive
                          ? "bg-[rgba(214,32,40,0.14)] text-[#F4F1EA] font-semibold border border-[#d62028]/35"
                          : "text-[#B5B0A6] hover:bg-white/[0.055] hover:text-[#F4F1EA]"
                      )}
                    >
                      <Icon
                        name={kind.icon}
                        className={cn(
                          "text-[16px]",
                          subActive ? "text-[#F27B74]" : "text-[#B5B0A6] group-hover:text-[#F27B74]"
                        )}
                      />
                      <span className="text-[13.5px] truncate">{kind.label}</span>
                    </Link>
                  );
                })}
                {(() => {
                  const webActive = pathname.startsWith(COMBINED_WEB_ITEM.href);
                  return (
                    <Link
                      key={COMBINED_WEB_ITEM.id}
                      href={COMBINED_WEB_ITEM.href}
                      onClick={onClose}
                      className={cn(
                        "flex items-center gap-2.5 px-3 py-1.5 rounded-[6px] transition-colors group",
                        webActive
                          ? "bg-[rgba(214,32,40,0.14)] text-[#F4F1EA] font-semibold border border-[#d62028]/35"
                          : "text-[#B5B0A6] hover:bg-white/[0.055] hover:text-[#F4F1EA]"
                      )}
                    >
                      <Icon
                        name={COMBINED_WEB_ITEM.icon}
                        className={cn(
                          "text-[16px]",
                          webActive ? "text-[#F27B74]" : "text-[#B5B0A6] group-hover:text-[#F27B74]"
                        )}
                      />
                      <span className="text-[13.5px] truncate">{COMBINED_WEB_ITEM.label}</span>
                    </Link>
                  );
                })()}
              </div>
            )}

            {systemItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  className={cn(
                    "relative flex items-center gap-3 min-h-[38px] px-3 py-1.5 rounded-[8px] transition-colors group",
                    active
                      ? "bg-white/[0.065] text-[#F4F1EA] font-semibold"
                      : "text-[#DCD7CE] hover:bg-white/[0.055] hover:text-[#F4F1EA]"
                  )}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#d62028]"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    name={item.icon}
                    filled={active}
                    className={cn(
                      "text-[18px] transition-colors",
                      active
                        ? "text-[#F27B74]"
                        : "text-[#B5B0A6] group-hover:text-[#F27B74]"
                    )}
                  />
                  <span className="text-[14.5px] leading-snug truncate">{item.label}</span>
                </Link>
              );
            })}

            {/* Debug items (inside System section, before Settings) */}
            {debugItems.map((item) => {
              const show = item.href !== "/dashboard/translator" || enableTranslator;
              const active = isActive(item.href);
              return show ? (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  className={cn(
                    "relative flex items-center gap-3 min-h-[38px] px-3 py-1.5 rounded-[8px] transition-colors group",
                    active
                      ? "bg-white/[0.065] text-[#F4F1EA] font-semibold"
                      : "text-[#DCD7CE] hover:bg-white/[0.055] hover:text-[#F4F1EA]"
                  )}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#d62028]"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    name={item.icon}
                    filled={active}
                    className={cn(
                      "text-[18px] transition-colors",
                      active
                        ? "text-[#F27B74]"
                        : "text-[#B5B0A6] group-hover:text-[#F27B74]"
                    )}
                  />
                  <span className="text-[14.5px] leading-snug truncate">{item.label}</span>
                </Link>
              ) : null;
            })}

            {/* Settings */}
            {(() => {
              const active = isActive("/dashboard/profile");
              return (
                <Link
                  href="/dashboard/profile"
                  onClick={onClose}
                  className={cn(
                    "relative flex items-center gap-3 min-h-[38px] px-3 py-1.5 rounded-[8px] transition-colors group",
                    active
                      ? "bg-white/[0.065] text-[#F4F1EA] font-semibold"
                      : "text-[#DCD7CE] hover:bg-white/[0.055] hover:text-[#F4F1EA]"
                  )}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#d62028]"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    name="settings"
                    filled={active}
                    className={cn(
                      "text-[18px] transition-colors",
                      active
                        ? "text-[#F27B74]"
                        : "text-[#B5B0A6] group-hover:text-[#F27B74]"
                    )}
                  />
                  <span className="text-[14.5px] leading-snug truncate">Settings</span>
                </Link>
              );
            })()}
          </div>
        </nav>
      </aside>

      {/* Update Confirmation Modal */}
      <ConfirmModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        onConfirm={handleUpdate}
        title="Update IR-Gateway"
        message={`Show install command for v${updateInfo?.latestVersion || ""}? You can copy it and shutdown to install manually.`}
        confirmText="Show Command"
        cancelText="Cancel"
        variant="primary"
      />

      {/* Disconnected / Updating Overlay */}
      {(isDisconnected || isUpdating) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B1A]/75 p-6">
          {isUpdating ? (
            <ManualUpdatePanel
              latestVersion={updateInfo?.latestVersion}
              installCmd={INSTALL_CMD}
              copied={copied}
              onCopyAndShutdown={handleCopyAndShutdown}
              onCancel={handleCancelUpdate}
              countdown={shutdownCountdown}
              isDisconnected={isDisconnected}
            />
          ) : (
            <div className="w-full max-w-md rounded-[12px] border border-white/[0.16] bg-[#282827] text-center p-8 text-[#F4F1EA]">
              <div className="flex items-center justify-center size-16 rounded-full bg-[rgba(214,32,40,0.16)] border border-[#d62028]/40 text-[#F27B74] mx-auto mb-4">
                <Icon name="power_off" className="text-[32px]" />
              </div>
              <h2 className="font-serif text-xl font-bold text-[#F4F1EA] mb-2">Server Disconnected</h2>
              <p className="text-sm text-[#B5B0A6] mb-6">The proxy server has been stopped.</p>
              <Button variant="secondary" onClick={() => globalThis.location.reload()}>
                Reload Page
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

Sidebar.propTypes = {
  onClose: PropTypes.func,
};

function ManualUpdatePanel({ latestVersion, installCmd, copied, onCopyAndShutdown, onCancel, countdown, isDisconnected }) {
  const isCountingDown = countdown > 0;
  return (
    <div className="w-full max-w-lg rounded-[12px] bg-[#282827] border border-white/[0.16] p-6 text-[#F4F1EA]">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center justify-center size-11 rounded-[8px] bg-[#191918] border border-white/[0.12] text-[#F27B74]">
          <Icon name="content_copy" className="text-[22px]" />
        </div>
        <div>
          <h2 className="font-serif text-lg font-bold text-[#F4F1EA]">
            Update IR-Gateway{latestVersion ? ` to v${latestVersion}` : ""}
          </h2>
          <p className="text-[13px] text-[#B5B0A6]">
            {isDisconnected
              ? "Server stopped. Paste the command into a terminal to install."
              : isCountingDown
                ? `Command copied. Server will stop in ${countdown}s...`
                : "Click the button below to copy the install command and shutdown."}
          </p>
        </div>
      </div>

      <p className="text-sm text-[#DCD7CE] mb-2">Install command:</p>
      <div className="w-full px-3 py-2.5 rounded-[8px] border border-white/[0.12] bg-[#191918] mb-4">
        <code className="text-xs font-mono text-[#F27B74] break-all">{installCmd}</code>
      </div>

      <ol className="text-[13px] text-[#B5B0A6] space-y-1.5 list-decimal list-inside mb-5">
        <li>Click <strong className="text-[#F4F1EA]">Copy &amp; Shutdown</strong> below.</li>
        <li>Paste the command into your terminal and press Enter.</li>
        <li>Run <code className="px-1.5 py-0.5 rounded bg-[#191918] border border-white/[0.12] text-[#62D9A2]">IR-Gateway</code> again after install.</li>
      </ol>

      {isDisconnected ? (
        <Button variant="secondary" fullWidth onClick={() => globalThis.location.reload()}>
          Reload Page
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isCountingDown}>
            Cancel
          </Button>
          <Button variant="primary" fullWidth onClick={onCopyAndShutdown} disabled={isCountingDown}>
            {copied ? "Copied — shutting down..." : isCountingDown ? `Shutting down in ${countdown}s` : "Copy & Shutdown"}
          </Button>
        </div>
      )}
    </div>
  );
}

ManualUpdatePanel.propTypes = {
  latestVersion: PropTypes.string,
  installCmd: PropTypes.string.isRequired,
  copied: PropTypes.bool,
  onCopyAndShutdown: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  countdown: PropTypes.number,
  isDisconnected: PropTypes.bool,
};
