<div align="center">
  <img src="./public/og-banner.png" alt="IR-Gateway — Private AI Infrastructure Gateway" width="840"/>

  # IR-Gateway (`v0.0.4`)

  **Custom Fork & Rebrand of [9Router](https://github.com/decolua/9router) (`v0.5.123`) — Private AI Infrastructure Gateway with Zero-Trust Account Isolation, Per-Key Quotas & Expiry, Localhost-First Security, and Obsidian × Warm Paper Studio UI.**

  [English](./README.md) • [Bahasa Indonesia](./i18n/README.id-ID.md)

</div>

---

## Notice & Attribution (Fork & Rebrand)

**IR-Gateway (`v0.0.4`)** is a **custom rebrand and modified fork** built directly on top of **[9Router](https://github.com/decolua/9router)** at upstream release **`v0.5.123`**.

The underlying routing engine, provider executors, format translators, OAuth/session integrations, and core architecture were created by **decolua and the 9Router contributors**. **IR-Gateway** is maintained independently for private local and VPS deployments and is **not an official release or product of the 9Router team**.

Full credit and license attribution remain preserved under the [MIT License](./LICENSE).

---

## Why IR-Gateway Exists

Upstream `9Router` is an extraordinarily capable universal AI router, but deploying it as a private multi-key gateway on a shared-IP NAT VPS revealed several operational and security gaps we needed to solve cleanly:

1. **API Key Governance (`Limit` & `Expiry`):**
   Needed strict per-key `Input + Output` token caps (daily, weekly, monthly, lifetime, or unlimited) and independent expiration dates (`expiresAt`) so keys can be issued safely to specific tools or collaborators without risking runaway usage.
2. **Zero-Trust Account & Model Isolation:**
   In multi-account setups, requests should never accidentally fall back across accounts or expose every connected provider's models globally. Each connection needed explicit isolation (`isolated: true`), model allowlists, unique `@tag` pinning (`provider@tag/model`), and a strictly scoped `/v1/models` response.
3. **Granular Reasoning Control & Honest Probes:**
   Different upstream providers and models parse reasoning/thinking parameters differently. We needed per-account/per-model reasoning schema overrides, per-seat Combo thinking controls, and live upstream probes that report honestly whether reasoning was `verified`, `ignored`, or `rejected`.
4. **Localhost-First Security on NAT VPS (`127.0.0.1:10128`):**
   On shared-IPv4 NAT VPS environments, binding `0.0.0.0` exposes unencrypted HTTP dashboards and endpoints to the public internet. IR-Gateway locks default binding to `127.0.0.1:10128` so it sits safely behind **Cloudflare Tunnel** (or local loopback), with zero outbound analytics or external update pings.
5. **Focused Interface & Bilingual Simplicity:**
   Stripped away marketing pages, theme/chrome clutter, and unused locales in favor of a single high-contrast **Obsidian × Warm Paper** studio interface supporting strictly **English (`EN`)** and **Bahasa Indonesia (`ID`)**.

---

## What Changed vs. Upstream `9Router v0.5.123`

### Added & Enhanced Features

- **Per-API-Key Token Quotas & Periodic Resets (`SCHEMA_VERSION` 3):**
  - Enforces combined `Input + Output` token limits (`unlimited`, `daily`, `weekly`, `monthly`, `lifetime`) atomically inside usage transactions with lazy rollover, manual usage reset (`POST /api/keys/[id]/reset`), `1M`-unit UI presets, and HTTP `429` + `X-RateLimit-*` headers across all 9 SSE handlers and `/v1beta/*`.
- **Independent Per-API-Key Expiration (`SCHEMA_VERSION` 4):**
  - Supports `No Expiry`, `7D`, `14D`, `28D`, or custom local expiration dates (`expiresAt`), returning HTTP `401` on expired keys and preserving expiration timestamps when usage counters are reset.
- **Zero-Trust Per-Account Model Isolation (`SCHEMA_VERSION` 5):**
  - Adds `accountTag`, `isolated` (default `true`), and `allowedModels` (default `[]`) to every provider connection.
  - Supports strict `provider@tag/model` pinning without sibling-account fallback (while allowing intentional cross-account failover inside Combos) and filters `/v1/models` strictly to Combos, Aliases, and explicit `Shared Pool` (`isolated: false`) allowlists.
- **Per-Account & Per-Model Reasoning Control:**
  - Supports `auto`, `passthrough`, and 6 explicit reasoning schemas (`effort_string`, `nested_effort`, `nested_enabled_effort`, `nested_literal`, `binary_toggle`, `anthropic_budget`, `qwen_budget`, `numeric_effort`) with `Default` / `Fallback` / `Force` precedence, Combo per-seat `Thinking` selectors, and live `reasoningProbe` diagnostics (`verified` / `ignored` / `rejected`).
  - Normalizes omitted `stream` requests and unexpected JSON-in-SSE responses cleanly in `chatCore`.
- **Localhost-First Defaults & Isolated Data Directory:**
  - CLI (`IR-Gateway` / `ir-gateway`), `custom-server.js`, and `package.json` scripts default to **`127.0.0.1:10128`**.
  - Default `DATA_DIR` resolves to **`~/.ir-gateway/`** (`%APPDATA%\ir-gateway\` on Windows) and never touches `~/.9router/`; `GET /api/settings` exposes the active `dbLocation` dynamically in Settings.
- **Obsidian × Warm Paper UI, Custom Brand & Inline SVG Icons:**
  - Single-mode Obsidian (`#282827`) shell × Warm Paper (`#EFECE6` / `#FCFBF9`) workspace with Scarlet (`#d62028`) accent, self-hosted fonts (`Charter`, `Supreme`, `Chivo Mono`, `LEMON MILK`), custom geometric `IR-Gateway` `BrandMark` & favicons, `[ID | EN]` header switcher, and `195` unified inline SVG icons (`strokeWidth="1.6"`).
  - Protected local `GET /api/changelog` endpoint serving `CHANGELOG.md` inside the dashboard Change Log modal.

### Removed & Disabled Components

- **Telemetry & External Update Checks:**
  - Removed Google Analytics (`G-LC959F603F`) from `src/app/layout.js`.
  - Disabled npm registry update checks for `9router` (`GET /api/version` returns `hasUpdate: false`; CLI `checkForUpdate()` is a no-op).
- **Marketing Pages & UI Chrome Clutter:**
  - Removed `/landing` (`src/app/landing/`), `DonateModal`, `ThemeToggle` (locked out `.dark` mode), macOS traffic-light dots, backdrop-blur/glow overlays, and external **9Remote** / **9English** sidebar links.
- **Unused Fonts, Icon Packs & Locales:**
  - Removed Google Fonts (`Inter`) CDN loading and `material-symbols/outlined.css` (`~710` Material Symbol spans replaced with inline SVGs).
  - Removed 33 unused dashboard i18n JSON dictionaries (keeping **`en`** and **`id`**) and 9 non-EN/ID README translations.
- **Implicit Legacy Data Migration from `~/.9router`:**
  - Stopped automatically falling back to `~/.9router` so upstream installations remain completely untouched.

---

## Architecture Overview

```text
┌────────────────────┐
│  CLI / AI Client   │  (Claude Code, Codex, OpenCode, Cursor, Cline, custom apps)
└─────────┬──────────┘
          │ HTTPS (Cloudflare Tunnel) or http://127.0.0.1:10128/v1
          ▼
┌────────────────────────────────────────────────────────────────────┐
│                       IR-Gateway v0.0.4                            │
│  • custom-server.js (loopback proxy trust, XFF sanitization)       │
│  • dashboardGuard.js (JWT session + x-9r-cli-token probe guard)    │
│  • Key Access + Token Limit (429) + Expiry (401) Gates             │
│  • Zero-Trust Account Isolation & Per-Model Reasoning Engine       │
│  • open-sse/ Format Translation & 40+ Upstream Provider Executors  │
└─────────┬──────────────────────────────────────────────────────────┘
          │
          ▼
   Upstream AI Providers (OAuth, Web Sessions, & API Keys)
```

---

## Installation & Setup

### Prerequisites

- **Node.js** `>= 20.18.1` (`22 LTS` recommended)
- **npm** `>= 10`
- *(Optional)* **PM2** (`npm install -g pm2`) for background process management on a VPS
- *(Optional)* **cloudflared** (Cloudflare Tunnel) for secure HTTPS access without opening public ports

---

### Option 1: Run from Source (Local Development)

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env` in the project root:**
   ```bash
   cp .env.example .env
   ```
   Update the key variables in `.env`:
   ```env
   PORT=10128
   HOSTNAME=127.0.0.1
   DATA_DIR=/path/to/your/ir-gateway-data
   JWT_SECRET=<generate-a-long-random-hex-string>
   INITIAL_PASSWORD=<your-strong-password>
   AUTH_COOKIE_SECURE=false
   REQUIRE_API_KEY=false
   BASE_URL=http://127.0.0.1:10128
   NEXT_PUBLIC_BASE_URL=http://127.0.0.1:10128
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open **`http://127.0.0.1:10128/dashboard`** and sign in with default password **`11111111`** (or your `INITIAL_PASSWORD` if configured), then change it inside **Profile**.

   To run a local production build directly from source:
   ```bash
   npm run build
   npm run start
   ```

---

### Option 2: Build & Install the Standalone CLI / PM2 Package (Recommended for VPS)

This builds a self-contained production bundle (`ir-gateway-0.0.4.tgz`) exposing the global `IR-Gateway` (`ir-gateway`) terminal command.

1. **Build and pack the CLI tarball (from repo root):**
   ```bash
   npm install
   npm --prefix cli install --ignore-scripts
   npm run cli:pack
   ```
   This generates **`ir-gateway-0.0.4.tgz`** at the repository root (without including local `.env` or `data/`).

2. **Install globally (locally or on your VPS):**
   ```bash
   npm install -g ./ir-gateway-0.0.4.tgz
   ```
   Verify the binary:
   ```bash
   IR-Gateway --version   # 0.0.4
   IR-Gateway --help      # defaults: -H 127.0.0.1 -p 10128
   ```

3. **Run directly or via PM2 (localhost-only):**
   ```bash
   # Direct foreground/headless run (binds 127.0.0.1:10128 by default)
   IR-Gateway -n --skip-update

   # Or managed via PM2 on a VPS with production env vars
   PORT=10128 \
   HOSTNAME=127.0.0.1 \
   DATA_DIR=/root/.ir-gateway \
   JWT_SECRET="$(openssl rand -hex 32)" \
   INITIAL_PASSWORD="your-strong-password" \
   AUTH_COOKIE_SECURE=true \
   REQUIRE_API_KEY=true \
   BASE_URL=https://gw.yourdomain.tld \
   pm2 start IR-Gateway --name ir-gateway -- -n --skip-update
   pm2 save
   ```

4. **Front with Cloudflare Tunnel (for NAT VPS / Remote HTTPS):**
   - Keep `IR-Gateway` bound strictly to `127.0.0.1:10128`.
   - In Cloudflare Zero Trust → Tunnels → Public Hostnames, route `https://gw.yourdomain.tld` → **`http://127.0.0.1:10128`**.
   - *(Tip: For best protection, guard `/login` and `/dashboard*` behind Cloudflare Access while leaving `/v1/*` and `/v1beta/*` protected by IR-Gateway's `Bearer` API key, quota, and expiry checks.)*

---

### Option 3: Docker / Docker Compose

See [DOCKER.md](./DOCKER.md) and [`docker-compose.yml`](./docker-compose.yml):

```bash
cp .env.example .env
# Edit .env with PORT=10128, strong JWT_SECRET, INITIAL_PASSWORD, AUTH_COOKIE_SECURE=true
docker compose up -d
```

The compose configuration binds the host strictly to `127.0.0.1:10128:10128` and persists SQLite data in volume `ir-gateway-data` (`/app/data`).

---

## Data Persistence & Environment Reference

When `DATA_DIR` is not set, **IR-Gateway** stores its SQLite database (`db/data.sqlite`), auth secrets, runtime dependencies, and logs in:
- **Linux / macOS:** `~/.ir-gateway/`
- **Windows:** `%APPDATA%\ir-gateway\`

| Variable | Production Recommendation | Purpose |
|---|---|---|
| `PORT` | `10128` | HTTP listen port |
| `HOSTNAME` | `127.0.0.1` | Bind host (`127.0.0.1` keeps port private for tunnels) |
| `DATA_DIR` | `/root/.ir-gateway` | Database, secrets, logs, runtime directory |
| `JWT_SECRET` | Random 64-hex string | Signs dashboard `auth_token` session cookies |
| `INITIAL_PASSWORD` | Strong unique password | Initial dashboard password (overrides fallback `11111111`) |
| `AUTH_COOKIE_SECURE` | `true` (behind HTTPS) | Marks session cookies `Secure` |
| `REQUIRE_API_KEY` | `true` | Requires API keys on `/v1/*` even via loopback proxy |
| `BASE_URL` | `https://gw.yourdomain.tld` | Public URL for SAML/OIDC & callbacks |

---

## API Quick Reference

```bash
# Chat Completions (with strict account pin or Combo)
curl -X POST http://127.0.0.1:10128/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_API_KEY>" \
  -d '{
    "model": "provider@tag/model-id",
    "messages": [{"role": "user", "content": "Hello"}],
    "stream": true
  }'

# List Permitted Models (respects Zero-Trust isolation)
curl http://127.0.0.1:10128/v1/models \
  -H "Authorization: Bearer <YOUR_API_KEY>"
```

---

## Further Documentation

- [CHANGELOG.md](./CHANGELOG.md) — Detailed change log of all fork additions and removals
- [CLAUDE.md](./CLAUDE.md) — Developer conventions, commands, tests, and architecture notes
- [DOCKER.md](./DOCKER.md) — Docker build and container configuration
- [open-sse/AGENTS.md](./open-sse/AGENTS.md) — Routing, translator, and executor conventions
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Upstream system design reference

---

## Ethical Credits & License

**IR-Gateway** stands on the work of the open-source community. Deep respect and full credit go to:

- **[9Router (`decolua/9router`)](https://github.com/decolua/9router)** — Created by **decolua and contributors**. Nearly the entire core multi-provider proxy engine (`open-sse/`), OAuth flows, CLI tool configurators, RTK integration, and foundational Next.js architecture come from upstream `9router v0.5.123`.
- **[CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)** — Original Go implementation that inspired the upstream JavaScript port.
- **[RTK](https://github.com/rtk-ai/rtk)**, **[Caveman](https://github.com/JuliusBrussee/caveman)**, and **[Ponytail](https://github.com/DietrichGebert/ponytail)** — Token-saving compression and prompt strategies integrated in the upstream engine.

Released under the [MIT License](./LICENSE) (preserving original upstream copyright notices).
