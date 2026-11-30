# Docker — IR-Gateway (`v0.0.3`)

Build and run **IR-Gateway** (`v0.0.3`) in a Docker container from this repository source.

> **Deployment note:** For NAT VPS / Cloudflare Tunnel deployments, running the CLI/PM2 standalone package bound to `127.0.0.1:10128` is usually lighter than Docker. Use Docker only if you explicitly want container isolation.

---

## 1. Build image locally

```bash
docker build -t ir-gateway:0.0.3 .
```

The `Dockerfile` uses official Alpine and npm registries by default. Regional mirrors can be supplied when needed:

```bash
docker build \
  --build-arg ALPINE_MIRROR=mirrors.aliyun.com \
  --build-arg NPM_REGISTRY=https://registry.npmmirror.com/ \
  -t ir-gateway:0.0.3 .
```

---

## 2. Run container (Localhost-Only, Recommended for Tunnel)

Bind the host port strictly to `127.0.0.1` so the gateway is never exposed on public/shared VPS interfaces, then front it with Cloudflare Tunnel or a local reverse proxy:

```bash
docker run -d \
  -p 127.0.0.1:10128:10128 \
  -v "$HOME/.ir-gateway:/app/data" \
  -e DATA_DIR=/app/data \
  -e PORT=10128 \
  -e HOSTNAME=0.0.0.0 \
  -e JWT_SECRET="replace-with-a-long-random-secret" \
  -e INITIAL_PASSWORD="replace-with-a-strong-password" \
  -e AUTH_COOKIE_SECURE=true \
  --name ir-gateway \
  ir-gateway:0.0.3
```

> Inside the container `HOSTNAME=0.0.0.0` is required so Docker port forwarding (`127.0.0.1:10128:10128`) can reach the container, while `-p 127.0.0.1:10128:10128` keeps the host machine bound strictly to loopback.

Open locally: `http://127.0.0.1:10128/dashboard`

---

## 3. Manage container

```bash
docker logs -f ir-gateway     # view logs
docker stop ir-gateway        # stop
docker start ir-gateway       # start again
docker rm -f ir-gateway       # remove
```

---

## 4. Data persistence

```bash
-v "$HOME/.ir-gateway:/app/data" \
-e DATA_DIR=/app/data
```

Without `DATA_DIR`, the application falls back to `~/.ir-gateway/` (macOS/Linux) or `%APPDATA%\ir-gateway\` (Windows) — it does **not** read `~/.9router/`. In Docker, `DATA_DIR=/app/data` ensures all SQLite state stays in the mounted volume.

Data layout under `$DATA_DIR/`:

```text
$DATA_DIR/
├── db/
│   ├── data.sqlite       # main SQLite database (keys, providers, combos, usage, logs)
│   └── backups/          # automatic schema/migration backups
├── auth/                 # runtime auth/CLI tokens
└── ...                   # certs, logs, browser profiles, runtime configs
```

- Host path: `$HOME/.ir-gateway/db/data.sqlite`
- Container path: `/app/data/db/data.sqlite`

---

## 5. Security & runtime env vars

| Variable | Recommended Value | Purpose |
|---|---|---|
| `PORT` | `10128` | Container HTTP listen port |
| `HOSTNAME` | `0.0.0.0` | Listen inside container bridge (pair with `-p 127.0.0.1:10128:10128` on host) |
| `DATA_DIR` | `/app/data` | Persistent SQLite & runtime directory |
| `JWT_SECRET` | Random 64-hex string | Signs dashboard session JWT cookies |
| `INITIAL_PASSWORD` | Strong password | First-boot dashboard password (override default `11111111`) |
| `AUTH_COOKIE_SECURE` | `true` (behind HTTPS tunnel) | Forces `Secure` flag on `auth_token` cookie |
| `REQUIRE_API_KEY` | `true` | Require API key on `/v1/*` even on loopback (recommended behind reverse proxy) |
| `BASE_URL` | `https://your-domain.tld` | Public origin for SAML/OIDC & external callbacks |

---

## 6. Optional Headroom sidecar (`docker-compose.yml`)

The image does not bundle Python or Headroom. To run Headroom alongside `IR-Gateway`:

```yaml
services:
  ir-gateway:
    build: .
    image: ir-gateway:0.0.3
    ports:
      - "127.0.0.1:10128:10128"
    volumes:
      - "$HOME/.ir-gateway:/app/data"
    environment:
      DATA_DIR: /app/data
      PORT: "10128"
      HOSTNAME: "0.0.0.0"
      JWT_SECRET: "${JWT_SECRET}"
      INITIAL_PASSWORD: "${INITIAL_PASSWORD}"
      AUTH_COOKIE_SECURE: "true"
      HEADROOM_URL: http://headroom:8787
    depends_on:
      - headroom

  headroom:
    image: ghcr.io/chopratejas/headroom:latest
    ports:
      - "127.0.0.1:8787:8787"
```

In the dashboard, open `Endpoint` → `Token Saver` → `Headroom`, confirm the URL is `http://headroom:8787`, recheck status, then enable Headroom.

If Headroom runs on the Docker host instead of as a sidecar, use `http://host.docker.internal:8787` on macOS/Windows, or add `extra_hosts: ["host.docker.internal:host-gateway"]` on Linux.
