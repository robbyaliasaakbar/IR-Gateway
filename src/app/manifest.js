export default function manifest() {
  return {
    id: "/",
    name: "IR-Gateway — Private AI Infrastructure Gateway",
    short_name: "IR-Gateway",
    description:
      "Private localhost-first AI gateway with zero-trust account isolation, per-key token quotas & expiry, and live model reasoning control.",
    start_url: "/",
    display: "standalone",
    background_color: "#EFECE6",
    theme_color: "#282827",
    orientation: "portrait-primary",
    categories: ["developer", "utilities", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
      },
    ],
  };
}
