"use client";

import { useState, useEffect } from "react";
import { Card, Button, Input, BrandMark } from "@/shared/components";
import { DEFAULT_DASHBOARD_PASSWORD } from "@/shared/constants/config";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [resetHint, setResetHint] = useState("");
  const [retryAfter, setRetryAfter] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasPassword, setHasPassword] = useState(null);
  const [usingDefaultPassword, setUsingDefaultPassword] = useState(false);
  const [hasCustomInitialPassword, setHasCustomInitialPassword] = useState(false);
  const [authMode, setAuthMode] = useState("password");
  const [ssoType, setSsoType] = useState("oidc");
  const [oidcConfigured, setOidcConfigured] = useState(false);
  const [oidcLoginLabel, setOidcLoginLabel] = useState("Sign in with OIDC");
  const [samlConfigured, setSamlConfigured] = useState(false);
  const [samlLoginLabel, setSamlLoginLabel] = useState("Sign in with SAML SSO");
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  // Countdown for rate-limit
  useEffect(() => {
    if (retryAfter <= 0) return;
    const id = setInterval(() => setRetryAfter((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [retryAfter]);

  useEffect(() => {
    async function checkAuth() {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";

      try {
        const res = await fetch(`${baseUrl}/api/auth/status`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          if (data.authenticated === true || data.requireLogin === false) {
            window.location.assign("/dashboard");
            return;
          }
          setHasPassword(!!data.hasPassword);
          setUsingDefaultPassword(
            data.usingDefaultPassword !== undefined
              ? Boolean(data.usingDefaultPassword)
              : (!data.hasPassword && !data.hasInitialPassword)
          );
          setHasCustomInitialPassword(
            data.hasCustomInitialPassword !== undefined
              ? Boolean(data.hasCustomInitialPassword)
              : (!data.hasPassword && Boolean(data.hasInitialPassword))
          );
          setAuthMode(data.authMode || "password");
          setSsoType(data.ssoType || "oidc");
          setOidcConfigured(data.oidcConfigured === true);
          setOidcLoginLabel(data.oidcLoginLabel || "Sign in with OIDC");
          setSamlConfigured(data.samlConfigured === true);
          setSamlLoginLabel(data.samlLoginLabel || "Sign in with SAML SSO");
        } else {
          // Safe fallback on non-OK response to avoid infinite loading state.
          setHasPassword(true);
        }
      } catch (err) {
        clearTimeout(timeoutId);
        setHasPassword(true);
      }
    }
    checkAuth();
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setResetHint("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.mustChangePassword) {
          setMustChange(true);
          return;
        }
        window.location.assign("/dashboard");
      } else {
        const data = await res.json();
        setError(data.error || "Invalid password");
        if (data.resetHint) setResetHint(data.resetHint);
        if (data.retryAfter) setRetryAfter(Number(data.retryAfter));
      }
    } catch (err) {
      setError("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Force a new password before entering the dashboard (default + remote).
  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      if (res.ok) {
        window.location.assign("/dashboard");
      } else {
        const data = await res.json();
        setError(data.error || "Failed to set password");
      }
    } catch (err) {
      setError("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleOidcLogin = () => {
    window.location.href = "/api/auth/oidc/start";
  };

  const handleSamlLogin = () => {
    window.location.href = "/api/auth/saml/start";
  };

  const isSsoEnabled = ["sso", "oidc", "saml", "both"].includes(authMode);
  const activeSsoType = ssoType || (authMode === "saml" ? "saml" : "oidc");

  const samlAvailable = isSsoEnabled && activeSsoType === "saml" && samlConfigured;
  const oidcAvailable = isSsoEnabled && activeSsoType === "oidc" && oidcConfigured;
  const ssoAvailable = samlAvailable || oidcAvailable;

  const passwordAvailable = authMode === "password" || authMode === "both" || !ssoAvailable;

  // Show loading state while checking password
  if (hasPassword === null) {
    return (
      <div className="shell-obsidian min-h-screen flex items-center justify-center bg-[#282827] p-4">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-2 border-white/[0.15] border-t-[#d62028]" />
          <p className="text-[#DCD7CE] text-[14px] mt-4">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="shell-obsidian min-h-screen flex items-center justify-center bg-[#282827] px-4 py-8">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="flex flex-col items-center mb-4">
            <BrandMark size={44} className="mb-3" />
            <h1 className="relative inline-block font-display font-medium text-[34px] sm:text-[40px] tracking-[0.04em] leading-[1.2] text-[#FFFFFF]">
              IR-Gateway
              <span
                className="absolute left-0 -bottom-2 w-full h-[3px] bg-[#d62028] rounded-full block pointer-events-none"
                aria-hidden="true"
              />
            </h1>
          </div>
          <p className="text-[#E2E0DB] text-[14.5px] leading-relaxed">
            {samlAvailable
              ? "Sign in with SAML 2.0 Single Sign-On"
              : oidcAvailable
              ? "Sign in with your OIDC provider to access the dashboard"
              : "Enter your password to access the dashboard"}
          </p>
        </div>

        <Card className="bg-[#FCFBF9] border border-[#3A3A3A] border-t-[3px] border-t-[#d62028] rounded-[12px] text-[#1C1B1A] p-6 sm:p-7">
          {mustChange ? (
            <form onSubmit={handleSetNewPassword} className="flex flex-col gap-4">
              <div className="rounded-[8px] border border-[#EBD4B4] bg-[#FFF5E8] px-3 py-2 text-[13px] text-[#9A5512] text-center">
                Set a new password before accessing the dashboard remotely.
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-[13.5px] font-medium text-[#1C1B1A]">New password</label>
                <Input
                  type="password"
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  autoFocus
                />
                {error && <p className="text-[12.5px] text-[#B81B22]">{error}</p>}
              </div>
              <Button type="submit" variant="primary" className="w-full" loading={loading} disabled={!newPassword}>
                Set password
              </Button>
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              {samlAvailable && (
                <Button type="button" variant="primary" className="w-full" onClick={handleSamlLogin}>
                  {samlLoginLabel}
                </Button>
              )}

              {oidcAvailable && (
                <Button type="button" variant="primary" className="w-full" onClick={handleOidcLogin}>
                  {oidcLoginLabel}
                </Button>
              )}

              {ssoAvailable && passwordAvailable && <div className="h-px bg-[#EAE6DF]" />}

              {passwordAvailable ? (
                <form onSubmit={handleLogin} className="flex flex-col gap-4">
                  {isSsoEnabled && !ssoAvailable && (
                    <div className="rounded-[8px] border border-[#EBD4B4] bg-[#FFF5E8] px-3 py-2 text-[12.5px] text-[#9A5512] text-center">
                      {activeSsoType === "saml" ? "SAML SSO" : "OIDC"} login is enabled, but configuration is incomplete. Password login is still available for recovery.
                    </div>
                  )}

                  {authMode === "both" && ssoAvailable && (
                    <p className="text-[12.5px] text-[#575552] text-center">
                      Password and {activeSsoType === "saml" ? "SAML SSO" : "OIDC"} login are both enabled.
                    </p>
                  )}

                  <div className="flex flex-col gap-2">
                    <label className="text-[13.5px] font-medium text-[#1C1B1A]">Password</label>
                    <Input
                      type="password"
                      placeholder="Enter password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoFocus={!oidcAvailable}
                    />
                    {error && <p className="text-[12.5px] text-[#B81B22]">{error}</p>}
                    {retryAfter > 0 && (
                      <p className="text-[12.5px] text-[#9A5512]">
                        Locked. Retry in <span className="font-mono tabular-nums font-semibold">{retryAfter}s</span>.
                      </p>
                    )}
                    {resetHint && (
                      <p className="text-[12.5px] text-[#575552]">
                        Forgot password? Open <code className="bg-[#F5F2EB] border border-[#DCD8D0] px-1.5 py-0.5 rounded font-mono text-[#1C1B1A]">IR-Gateway</code> CLI on the host → <b>Settings</b> → <b>Reset Password to Default</b>.
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    loading={loading}
                    disabled={retryAfter > 0}
                  >
                    {retryAfter > 0 ? `Wait ${retryAfter}s` : "Login"}
                  </Button>

                  {usingDefaultPassword && (
                    <>
                      <p className="text-[12.5px] text-center text-[#575552] mt-1 leading-relaxed">
                        <span>Sign in with default password</span>{" "}
                        <code className="bg-[#F5F2EB] border border-[#DCD8D0] px-1.5 py-0.5 rounded font-mono text-[#1C1B1A]">
                          {DEFAULT_DASHBOARD_PASSWORD}
                        </code>{" "}
                        <span>and change it in your dashboard.</span>
                      </p>
                      <div className="rounded-[8px] border border-[#EBD4B4] bg-[#FFF5E8] px-3 py-2 text-[12.5px] text-center text-[#9A5512]">
                        Security risk: default password is active. Change it in Profile settings once logged in.
                      </div>
                    </>
                  )}
                  {hasCustomInitialPassword && (
                    <p className="text-[12.5px] text-center text-[#575552] mt-1 leading-relaxed">
                      <span>Sign in using your configured</span>{" "}
                      <code className="bg-[#F5F2EB] border border-[#DCD8D0] px-1.5 py-0.5 rounded font-mono text-[#1C1B1A]">
                        .env
                      </code>{" "}
                      <span>password.</span>
                    </p>
                  )}
                </form>
              ) : (
                error && <p className="text-[12.5px] text-[#B81B22]">{error}</p>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
