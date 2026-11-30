# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) and maintainers working in this repository.

## What this is

**IR-Gateway** (`ir-gateway-app` / `ir-gateway` CLI, **`v0.0.1`**, branch `custom-vps`) — a self-hosted AI routing gateway and Next.js dashboard (custom fork based on upstream `9router` `v0.5.123`). It exposes an OpenAI/Claude/Gemini-compatible endpoint (`/v1/*`, `/v1beta/*`) and routes traffic across 40+ upstream providers with format translation, model combos, zero-trust per-account model isolation, per-key token limits & expiration, per-model reasoning control, OAuth/API-key credential management, and usage/quota tracking.

Two buildable artifacts live in this repo:
- **Dashboard + Gateway** (root `package.json`, `ir-gateway-app`, `v0.0.1`) — the Next.js server wrapped by `custom-server.js`.
- **CLI Launcher** (`cli/package.json`, `ir-gateway`, `v0.0.1`, bin: `IR-Gateway` / `ir-gateway`) — bundles the standalone Next.js build + MITM server into a single distributable CLI/PM2 package.

The code lives in `src/` (Next.js App Router UI + dashboard/compat APIs + SQLite layer), `open-sse/` (provider-agnostic routing/translation engine), `cli/` (launcher, TUI, and packager), and `tests/`.

---

## Commands

### Dashboard / gateway (from repo root)
Default runtime bind is **`127.0.0.1:10128`** (localhost-only, intended for local use or fronting via Cloudflare Tunnel).

```bash
cp .env.example .env
npm install
npm run dev           # Next dev on 127.0.0.1:10128
npm run dev:webpack   # Webpack dev on 127.0.0.1:10128
npm run build && npm run start   # Production build + custom-server.js on 127.0.0.1:10128
```
- Bun variants: `npm run dev:bun` / `build:bun` / `start:bun`.
- Dashboard URL: `http://127.0.0.1:10128/dashboard` (gateway API at `/v1/*`).
- Lint specific files or project: `npx eslint <paths>` (config: `eslint.config.mjs`).

### CLI package (`cli/`)
```bash
npm --prefix cli install --ignore-scripts   # install CLI build deps (esbuild, enquirer, etc.)
npm run cli:pack                            # build standalone (.next-cli-build) + pack ir-gateway-<version>.tgz
node cli/cli.js --help                      # check CLI flags (default: -H 127.0.0.1 -p 10128)
cd cli && npm run dev                       # nodemon watch for CLI development
```

### Tests (Vitest in `tests/`, independent ESM package)
```bash
npm install                                 # root deps first
cd tests && npm install                     # tests' own vitest deps
npx vitest run unit/ir-gateway-rebrand.test.js   # single file (relative to tests/)
```
> **Note on upstream vs fork tests:**
> - `tests/package.json` `test` script hardcodes `/tmp/node_modules`; invoke `npx vitest run …` directly inside `tests/`.
> - Custom fork unit suites (`unit/ir-gateway-rebrand.test.js`, `unit/key-limit*.test.js`, `unit/key-expiry.test.js`, `unit/account-isolation*.test.js`, `unit/v1-models-isolation.test.js`, `unit/selectable-models-isolation.test.js`, `unit/model-reasoning.test.js`, `unit/ping-restricted-and-stream-omission.test.js`, `unit/cli-*.test.js`, `auth/saml.test.js`, etc.) are expected to pass 100%.
> - Some upstream legacy suites fail on a plain checkout (`unit/embeddings.cloud.test.js` expects missing `cloud/` dir; `tests/__baseline__/known-fails.txt`; `real/*.real.test.js` require live keys; `unit/token-refresh-generic.test.js` mocks `global.fetch` instead of `proxyFetch`).

---

## Architecture & Fork Customizations

Two foundational docs live in the repo:
- `open-sse/AGENTS.md` — **read before editing anything under `open-sse/`** (translation pipeline, executors, RTK, registry rules).
- `docs/ARCHITECTURE.md` — high-level system overview (note: SQLite persistence and fork features below supersede older `db.json` notes).

### Request flow
`src/app/api/v1/*` (rewritten from `/v1/*` in `next.config.mjs`)
→ `src/dashboardGuard.js` (dashboard JWT cookie auth + `x-9r-cli-token` probe auth + `/api/changelog` protection)
→ `src/sse/handlers/chat.js` (API key access + token limit + expiry enforcement, combo expansion, account selection)
→ `open-sse/handlers/chatCore.js` (format detection, translation, omitted-`stream` & JSON-in-SSE normalization, retry/refresh)
→ `open-sse/executors/*` (upstream call; `default.js` for OpenAI-compatible providers)
→ `open-sse/translator/*` (client format ↔ provider format)
→ SSE/JSON response back to client.

### Key custom fork systems
- **Persistence & Isolation (`src/lib/dataDir.js`, `open-sse/utils/writableDataDir.js`, `src/lib/db/`):**
  - SQLite (`SCHEMA_VERSION = 5`) via `driver.js` (`bun:sqlite` → `better-sqlite3` → `node:sqlite` → `sql.js`).
  - `DATA_DIR` defaults to **`~/.ir-gateway/`** (`%APPDATA%\ir-gateway\` on Windows) and **never falls back to `~/.9router/`**. Usage/logs (`src/lib/usageDb.js`) are also stored in `$DATA_DIR/db/data.sqlite` via `src/lib/db/index.js`.
  - `GET /api/settings` dynamically exposes `dbLocation` to `/dashboard/profile`.
- **Per-API-Key Quotas & Expiration (`src/sse/services/keyLimit.js`, `src/lib/db/repos/apiKeysRepo.js`, `usageRepo.js`):**
  - Enforces `Input + Output` token limits (`unlimited`, `daily`, `weekly`, `monthly`, `lifetime`) with HTTP `429` + rate-limit headers and independent `expiresAt` (`401` on expiry, preserved across token resets).
- **Zero-Trust Account Isolation & Reasoning Control (`src/shared/utils/accountIsolation.js`, `modelReasoning.js`):**
  - Per-connection `isolated` flag, `allowedModels` whitelist, unique `accountTag` (`provider@tag/model` pinning without sibling fallback), filtered `/v1/models`, and per-account/per-model `modelReasoning` overrides (`auto`, `passthrough`, effort schemas).
- **Rebrand, Privacy & UI (`src/app/globals.css`, `src/shared/components/Icon.js`, `BrandMark.js`, `src/i18n/config.js`):**
  - Single-mode **Obsidian (`#282827`) × Warm Paper (`#EFECE6`/`#FCFBF9`)** UI with Scarlet (`#d62028`) accent, self-hosted fonts (`public/fonts/`), custom SVG `BrandMark`, and 195 inline SVG `<Icon />` icons (`strokeWidth="1.6"`), replacing all Material Symbols.
  - `/landing`, `ThemeToggle`, `DonateModal`, Google Analytics, and npm `9router` update checks are removed/disabled (`GET /api/version` returns `hasUpdate: false`; `GET /api/changelog` serves local `CHANGELOG.md`).
  - Locales restricted to `en` and `id` (`public/i18n/literals/id.json`).

---

## Conventions & gotchas

- **Plain JavaScript (ESM)**, no TypeScript. `@/*` maps to `src/*` (`jsconfig.json`).
- **Localhost-first proxy security (`custom-server.js`, `src/lib/auth/dashboardSession.js`):**
  - `custom-server.js` defaults `HOSTNAME="127.0.0.1"` and `PORT="10128"`, strips spoofable `X-Forwarded-For` headers, and trusts `X-Forwarded-For` / `X-Real-IP` only when the TCP peer is loopback (e.g., local `cloudflared`).
  - `dashboardSession.js` automatically enables `Secure` cookies when `x-forwarded-proto: https` is present or `AUTH_COOKIE_SECURE=true`.
- **Keep upstream impersonation & tool keys intact:**
  - Do **not** alter `open-sse/` upstream client headers (`User-Agent: 9Router/0.5.123` in `open-sse/shared/clineAuth.js`, `X-Msh-Version: 0.5.123` in `open-sse/config/appConstants.js`, etc.) or external CLI tool config keys (`providers["9router"]`, `has9Router`, `sk_9router`) — upstream APIs and CLI integrations depend on them.
- **Security-sensitive env:** `JWT_SECRET`, `INITIAL_PASSWORD` (must override default `123456` in production), `API_KEY_SECRET`, `MACHINE_ID_SALT`, `AUTH_COOKIE_SECURE`, `REQUIRE_API_KEY`.
- **Versioning:** Root `package.json` and `cli/package.json` are aligned on `0.0.1`; fork changes are documented in `CHANGELOG.md`.
