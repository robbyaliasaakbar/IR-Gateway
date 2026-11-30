<div align="center">
  <img src="../public/og-banner.png" alt="IR-Gateway — Private AI Infrastructure Gateway" width="840"/>

  # IR-Gateway (`v0.0.3`)

  **Fork Khusus & Rebranding dari [9Router](https://github.com/decolua/9router) (`v0.5.123`) — AI Infrastructure Gateway Privat dengan Isolasi Akun Zero-Trust, Kuota & Masa Berlaku per API Key, Keamanan Localhost-First, dan Antarmuka Obsidian × Warm Paper.**

  [English](../README.md) • [Bahasa Indonesia](./README.id-ID.md)

</div>

---

## Pemberitahuan & Atribusi (Fork & Rebrand)

**IR-Gateway (`v0.0.3`)** adalah **fork modifikasi dan rebranding khusus** yang dibangun langsung di atas proyek upstream **[9Router](https://github.com/decolua/9router)** versi **`v0.5.123`**.

Seluruh mesin routing inti, executor provider, translasi format, alur OAuth, integrasi CLI tools, dan arsitektur dasar dibuat oleh **decolua dan para kontributor 9Router**. **IR-Gateway** dikelola secara terpisah untuk kebutuhan infrastruktur lokal/VPS privat dan **bukan rilis resmi dari tim 9Router**.

Kredit penuh dan lisensi tetap dipertahankan sesuai [MIT License](../LICENSE).

---

## Kenapa IR-Gateway Dibuat?

`9Router` upstream sudah sangat kuat sebagai router AI universal, namun saat dipakai sebagai gateway privat multi-key di NAT VPS ber-IP sharing, ada beberapa kebutuhan operasional dan keamanan yang perlu dibenahi:

1. **Tata Kelola API Key (`Token Limit` & `Expiry`):**
   Membutuhkan pembatasan token `Input + Output` per API key (harian, mingguan, bulanan, lifetime, atau unlimited) serta tanggal masa berlaku (`expiresAt`) terpisah agar key dapat dibagikan secara aman tanpa risiko pemakaian berlebih.
2. **Isolasi Akun & Model Zero-Trust:**
   Dalam penggunaan multi-akun, request tidak boleh bocor atau fallback diam-diam ke akun lain, dan `/v1/models` tidak boleh memamerkan seluruh model internal secara global. Setiap koneksi perlu isolasi (`isolated: true`), whitelist `allowedModels`, pin akun unik (`provider@tag/model`), dan daftar model yang terfilter ketat.
3. **Kontrol Reasoning Granular & Probe Jujur:**
   Setiap provider/model punya skema parameter thinking yang berbeda. Diperlukan pengaturan skema reasoning per akun & per model, kontrol `Thinking` per seat di Combo, serta probe langsung yang melaporkan status jujur (`verified`, `ignored`, atau `rejected`).
4. **Keamanan Localhost-First untuk NAT VPS (`127.0.0.1:10128`):**
   Di NAT VPS dengan IPv4 bersama, bind `0.0.0.0` membuka dashboard HTTP tanpa enkripsi ke publik. IR-Gateway mengunci bind default ke `127.0.0.1:10128` agar aman di balik **Cloudflare Tunnel**, tanpa telemetry maupun ping update eksternal.
5. **Tampilan Fokus & Dukungan Bahasa EN/ID:**
   Menyederhanakan UI menjadi tema tunggal editorial **Obsidian × Warm Paper** tanpa halaman marketing, clutter visual, dan hanya mempertahankan **English (`EN`)** serta **Bahasa Indonesia (`ID`)**.

---

## Apa yang Berubah dari Upstream `9Router v0.5.123`?

### Fitur yang Ditambahkan & Ditingkatkan

- **Kuota Token & Reset Periodik per API Key (`SCHEMA_VERSION` 3):**
  - Menegakkan batas `Input + Output` token (`unlimited`, `daily`, `weekly`, `monthly`, `lifetime`) secara atomik di database SQLite dengan auto-rollover periode, reset manual (`POST /api/keys/[id]/reset`), input satuan `1M`, dan penolakan HTTP `429` + header `X-RateLimit-*` di seluruh 9 handler SSE & `/v1beta/*`.
- **Masa Berlaku Independen per API Key (`SCHEMA_VERSION` 4):**
  - Pilihan `No Expiry`, `7D`, `14D`, `28D`, atau tanggal kustom (`expiresAt`), mengembalikan HTTP `401` saat kedaluwarsa dan tidak ikut berubah ketika counter pemakaian token di-reset.
- **Isolasi Model per Akun Zero-Trust (`SCHEMA_VERSION` 5):**
  - Menambahkan `accountTag`, `isolated` (default `true`), dan `allowedModels` (default `[]`) pada setiap koneksi provider.
  - Mendukung pin ketat `provider@tag/model` tanpa fallback antar-akun (tetap mendukung failover eksplisit antar-seat di **Combo**), serta menyaring `/v1/models` hanya untuk Combos, Aliases, dan akun `Shared Pool` (`isolated: false`).
- **Kontrol Reasoning per Akun & per Model:**
  - Mendukung `auto`, `passthrough`, dan 6 skema reasoning (`effort_string`, `nested_effort`, `nested_enabled_effort`, `nested_literal`, `binary_toggle`, `anthropic_budget`, `qwen_budget`, `numeric_effort`) dengan prioritas `Force > Combo Suffix > Client Body > Fallback > Default`, dropdown `Thinking` per seat Combo, probe langsung `reasoningProbe`, serta perbaikan omitted `stream` & JSON-in-SSE di `chatCore`.
- **Default Localhost-First & Direktori Data Terpisah:**
  - CLI (`IR-Gateway` / `ir-gateway`), `custom-server.js`, dan script `package.json` default ke **`127.0.0.1:10128`**.
  - `DATA_DIR` default ke **`~/.ir-gateway/`** (`%APPDATA%\ir-gateway\` di Windows) dan tidak pernah menyentuh `~/.9router/`; `GET /api/settings` menampilkan `dbLocation` aktif secara dinamis di Settings.
- **Antarmuka Obsidian × Warm Paper, Brand Custom & Ikon Inline SVG:**
  - Bingkai **Obsidian (`#282827`)** × area kerja **Warm Paper (`#EFECE6` / `#FCFBF9`)** beraksen **Scarlet (`#d62028`)**, font self-hosted (`Charter`, `Supreme`, `Chivo Mono`, `LEMON MILK`), logo vektor `BrandMark` & favicon `IR-Gateway`, switcher `[ID | EN]`, serta `195` ikon inline SVG (`strokeWidth="1.6"`).
  - Endpoint terproteksi `GET /api/changelog` menyajikan `CHANGELOG.md` lokal di modal **Change Log**.

### Bagian yang Dihilangkan & Dinonaktifkan

- **Telemetry & Pengecekan Update Eksternal:**
  - Menghapus Google Analytics (`G-LC959F603F`) dari `src/app/layout.js`.
  - Mematikan pengecekan update npm paket `9router` (`GET /api/version` mengembalikan `hasUpdate: false`; `checkForUpdate()` di CLI dinonaktifkan).
- **Halaman Marketing & Ornamen UI Bawaan:**
  - Menghapus halaman `/landing` (`src/app/landing/`), `DonateModal`, `ThemeToggle` (mengunci `.dark` off), titik *traffic lights* macOS, efek *backdrop-blur*/bola glow, serta tautan sidebar **9Remote** dan **9English**.
- **Font CDN, Paket Ikon, & Bahasa Tambahan:**
  - Menghapus Google Fonts (`Inter`) dan `material-symbols/outlined.css` (`~710` ikon diganti inline SVG).
  - Menghapus 33 kamus bahasa lain di dashboard (tersisa **`en`** & **`id`**) serta 9 terjemahan README bahasa asing.
- **Fallback Otomatis ke `~/.9router`:**
  - Dihapus agar instalasi upstream yang sudah ada di mesin pengguna tidak ikut tersentuh atau termodifikasi.

---

## Cara Install & Menjalankan

### Prasyarat

- **Node.js** `>= 20.18.1` (disarankan `22 LTS`)
- **npm** `>= 10`
- *(Opsional)* **PM2** (`npm install -g pm2`) untuk menjalankan daemon di VPS
- *(Opsional)* **cloudflared** (Cloudflare Tunnel) untuk akses HTTPS aman tanpa membuka port publik

---

### Opsi 1: Jalankan dari Source (Pengembangan Lokal)

1. **Install dependensi:**
   ```bash
   npm install
   ```

2. **Siapkan `.env` di root proyek:**
   ```bash
   cp .env.example .env
   ```
   Sesuaikan variabel penting di `.env`:
   ```env
   PORT=10128
   HOSTNAME=127.0.0.1
   DATA_DIR=/path/ke/data-ir-gateway
   JWT_SECRET=<string-acak-panjang>
   INITIAL_PASSWORD=<password-kuat-anda>
   AUTH_COOKIE_SECURE=false
   REQUIRE_API_KEY=false
   BASE_URL=http://127.0.0.1:10128
   NEXT_PUBLIC_BASE_URL=http://127.0.0.1:10128
   ```

3. **Jalankan server dev:**
   ```bash
   npm run dev
   ```
   Buka **`http://127.0.0.1:10128/dashboard`** lalu masuk menggunakan password default **`11111111`** (atau `INITIAL_PASSWORD` jika diatur), lalu ganti di halaman **Profile**.

   Atau mode produksi dari source:
   ```bash
   npm run build
   npm run start
   ```

---

### Opsi 2: Build & Install Paket CLI / PM2 (Disarankan untuk VPS)

Membungkus build produksi mandiri (`ir-gateway-0.0.3.tgz`) dengan perintah terminal global **`IR-Gateway`** (`ir-gateway`).

1. **Build dan pack tarball CLI (dari root repo):**
   ```bash
   npm install
   npm --prefix cli install --ignore-scripts
   npm run cli:pack
   ```
   Menghasilkan **`ir-gateway-0.0.3.tgz`** di root repo (tanpa menyertakan `.env` maupun folder `data/` lokal).

2. **Install global (di lokal maupun VPS):**
   ```bash
   npm install -g ./ir-gateway-0.0.3.tgz
   IR-Gateway --version   # 0.0.3
   IR-Gateway --help      # default: -H 127.0.0.1 -p 10128
   ```

3. **Jalankan langsung atau lewat PM2 (localhost-only):**
   ```bash
   # Jalankan langsung (otomatis bind ke 127.0.0.1:10128)
   IR-Gateway -n --skip-update

   # Atau kelola dengan PM2 di VPS beserta env produksi
   PORT=10128 \
   HOSTNAME=127.0.0.1 \
   DATA_DIR=/root/.ir-gateway \
   JWT_SECRET="$(openssl rand -hex 32)" \
   INITIAL_PASSWORD="password-kuat-anda" \
   AUTH_COOKIE_SECURE=true \
   REQUIRE_API_KEY=true \
   BASE_URL=https://gw.domainanda.tld \
   pm2 start IR-Gateway --name ir-gateway -- -n --skip-update
   pm2 save
   ```

4. **Hubungkan ke Cloudflare Tunnel (untuk NAT VPS / HTTPS):**
   - Biarkan `IR-Gateway` berjalan hanya di `127.0.0.1:10128`.
   - Di dashboard Cloudflare Zero Trust → Tunnels → Public Hostnames, arahkan `https://gw.domainanda.tld` → **`http://127.0.0.1:10128`**.
   - *(Tips keamanan: lindungi `/login` dan `/dashboard*` dengan Cloudflare Access, sementara `/v1/*` dan `/v1beta/*` dijaga lewat API key Bearer + limit + expiry milik IR-Gateway.)*

---

### Opsi 3: Docker / Docker Compose

Lihat [DOCKER.md](../DOCKER.md) dan [`docker-compose.yml`](../docker-compose.yml):

```bash
cp .env.example .env
# Isi .env dengan PORT=10128, JWT_SECRET, INITIAL_PASSWORD kuat, AUTH_COOKIE_SECURE=true
docker compose up -d
```

Konfigurasi compose mengunci port host ke `127.0.0.1:10128:10128` dengan volume data `ir-gateway-data` (`/app/data`).

---

## Dokumentasi Lanjutan

- [CHANGELOG.md](../CHANGELOG.md) — Catatan lengkap penambahan dan pengurangan pada fork `IR-Gateway v0.0.3`
- [CLAUDE.md](../CLAUDE.md) — Konvensi pengembangan, pengujian, dan arsitektur
- [DOCKER.md](../DOCKER.md) — Panduan build dan konfigurasi container Docker
- [open-sse/AGENTS.md](../open-sse/AGENTS.md) — Konvensi mesin routing & translasi format

---

## Kredit Etis & Lisensi

**IR-Gateway** berdiri di atas karya komunitas open-source. Penghargaan dan kredit penuh kami sampaikan kepada:

- **[9Router (`decolua/9router`)](https://github.com/decolua/9router)** — Dibuat oleh **decolua dan seluruh kontributor**. Hampir seluruh mesin proxy multi-provider (`open-sse/`), alur OAuth, konfigurator CLI tools, integrasi RTK, serta arsitektur dasar Next.js berasal dari `9router v0.5.123`.
- **[CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)** — Implementasi Go awal yang menginspirasi port JavaScript upstream.
- **[RTK](https://github.com/rtk-ai/rtk)**, **[Caveman](https://github.com/JuliusBrussee/caveman)**, dan **[Ponytail](https://github.com/DietrichGebert/ponytail)** — Strategi penghematan token yang terintegrasi di mesin upstream.

Dirilis di bawah [MIT License](../LICENSE) dengan tetap mempertahankan atribusi hak cipta asli proyek upstream.
