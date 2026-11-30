import "./globals.css";
import { headers } from "next/headers";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import "@/lib/network/initOutboundProxy"; // Auto-initialize outbound proxy env
import "@/shared/services/bootstrap"; // Auto-run initializeApp (watchdog, auto-resume tunnel)
import { initConsoleLogCapture } from "@/lib/consoleLogBuffer";
import { RuntimeI18nProvider } from "@/i18n/RuntimeI18nProvider";

// Hook console immediately at module load time (server-side only, runs once)
initConsoleLogCapture();

const GATEWAY_TITLE = "IR-Gateway — Private AI Infrastructure Gateway";
const GATEWAY_DESCRIPTION =
  "Private localhost-first AI gateway with zero-trust account isolation, per-key token quotas & expiry, and live model reasoning control.";

function normalizeOriginCandidate(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return new URL(parsed.origin);
    }
  } catch {}
  return null;
}

async function resolveMetadataBase() {
  try {
    const hdrs = await headers();
    const rawHost = hdrs.get("x-forwarded-host") || hdrs.get("host");
    if (rawHost) {
      const host = rawHost.split(",")[0].trim();
      const rawProto = hdrs.get("x-forwarded-proto")?.split(",")[0]?.trim()?.toLowerCase();
      const hostnameOnly = host.replace(/^\[([^\]]+)\](?::\d+)?$/, "$1").split(":")[0].toLowerCase();
      const isLoopback = hostnameOnly === "localhost" || hostnameOnly === "127.0.0.1" || hostnameOnly === "::1";
      const proto = rawProto === "http" || rawProto === "https" ? rawProto : (isLoopback ? "http" : "https");
      const candidate = normalizeOriginCandidate(`${proto}://${host}`);
      if (candidate) return candidate;
    }
  } catch {
    // Static build-time evaluation (e.g. /_not-found) has no request headers
  }

  return (
    normalizeOriginCandidate(process.env.NEXT_PUBLIC_BASE_URL)
    || normalizeOriginCandidate(process.env.BASE_URL)
    || new URL("http://127.0.0.1:10128")
  );
}

export async function generateMetadata() {
  const metadataBase = await resolveMetadataBase();

  return {
    metadataBase,
    applicationName: "IR-Gateway",
    title: {
      default: GATEWAY_TITLE,
      template: "%s · IR-Gateway",
    },
    description: GATEWAY_DESCRIPTION,
    keywords: [
      "IR-Gateway",
      "AI Gateway",
      "LLM Router",
      "Zero-Trust Isolation",
      "Token Quotas",
      "API Key Expiry",
      "Model Reasoning",
      "Self-Hosted",
      "OpenAI Compatible",
    ],
    authors: [{ name: "IR-Gateway" }],
    creator: "IR-Gateway",
    publisher: "IR-Gateway",
    formatDetection: {
      email: false,
      address: false,
      telephone: false,
    },
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: {
        index: false,
        follow: false,
        noimageindex: true,
      },
    },
    appleWebApp: {
      capable: true,
      title: "IR-Gateway",
      statusBarStyle: "black-translucent",
    },
    icons: {
      icon: [
        { url: "/favicon.svg", type: "image/svg+xml" },
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    openGraph: {
      type: "website",
      siteName: "IR-Gateway",
      title: GATEWAY_TITLE,
      description: GATEWAY_DESCRIPTION,
      url: "/",
      locale: "en_US",
      alternateLocale: ["id_ID"],
      images: [
        {
          url: "/og-banner.png",
          width: 1200,
          height: 630,
          type: "image/png",
          alt: "IR-Gateway — Private AI Infrastructure Gateway",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: GATEWAY_TITLE,
      description: GATEWAY_DESCRIPTION,
      images: [
        {
          url: "/og-banner.png",
          alt: "IR-Gateway — Private AI Infrastructure Gateway",
        },
      ],
    },
  };
}

export const viewport = {
  themeColor: "#282827",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Ensure stale browser dark-mode preference never leaks into the single Obsidian × Warm Paper mode */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{document.documentElement.classList.remove('dark');}catch(e){}})();`,
          }}
        />
      </head>
      <body className="font-sans antialiased bg-bg text-text-main">
        <ThemeProvider>
          <RuntimeI18nProvider>
            {children}
          </RuntimeI18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
