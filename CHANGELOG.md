# IR-Gateway — Custom Build Changelog

Catatan rilis **`IR-Gateway`** (branch `main`, berbasis mesin upstream `9router` `v0.5.123`).

---

## v0.0.4 (2026-12-01) — Hardening Keamanan CodeQL & Perbaikan CI
- **Hardening Keamanan Berbasis Temuan CodeQL (`open-sse/`, `src/`):**
  - **Validasi URL & Hostname Tepat (`open-sse/executors/default.js`, `kiro.js`, `muse-web.js`):** Mengganti pengecekan substring longgar `.includes("api.anthropic.com")` dan `.includes("amazonaws.com")` menjadi parsing `new URL(...).hostname`, serta mengubah filter URL media di `muse-web.js` ke whitelist protokol ketat (`https://`, `http://`, `blob:`).
  - **Sanitasi DOM & HTML (`open-sse/handlers/chatCore/streamingHandler.js`, `src/shared/components/GitLabAuthModal.js`, `GenericExampleCard.js`):** Menghapus karakter `<`/`>` tersisa pada sanitasi HTML non-SSE, memvalidasi URL dasar GitLab (`http:`/`https:`), membatasi preview data-URI pada format raster aman (memblokir `data:image/svg+xml`), dan menghapus `.replace()` identitas di `GenericExampleCard.js`.
  - **Path Containment (`src/app/api/cli-tools/codex-profiles/route.js`, `hermesProfiles.js`):** Menambahkan validasi `path.resolve` + containment check ketat pada resolusi profil Codex & Hermes.
  - **Keacakan Kriptografis (`src/shared/utils/apiKey.js`, `open-sse/executors/opencode.js`, `opencode-zen.js`, `streamingHandler.js`, `BasicChatPageClient.js`):** Mengganti `Math.random()` / modulo bias pada pembuatan key ID, ID detail stream, token sesi chat UI, serta ID sesi OpenCode menjadi `crypto.randomInt` / `crypto.randomUUID` / `crypto.getRandomValues`.
- **Perbaikan GitHub Actions & Upgrade CodeQL (`v4`):**
  - Memperbaiki urutan `npm install` di `.github/workflows/ci.yml` (`tests/` dipasang sebelum root untuk menghindari bug *arborist* npm pada lockfile terpisah), memperluas cakupan tes CI ke **28 suite**, serta menaikkan `github/codeql-action` dari `v3` ke **`v4`**.
- **Kenaikan Versi (`0.0.3` → `0.0.4`):** Menyelaraskan versi paket, tarball (`ir-gateway-0.0.4.tgz`), Docker, dokumentasi, dan unit test.

---

## v0.0.3 (2026-12-01) — Audit Keamanan, Kebersihan Kode, & Otomasi CI
- **Pembersihan Kunci Dead-Code Secret Scanning (`src/lib/oauth/constants/oauth.js`, `open-sse/providers/registry/windsurf.js`):**
  - Menghapus `firebaseApiKey` (`AIzaSy...`) dan `firebaseSignInUrl` warisan upstream Windsurf yang tidak pernah dipakai di alur OAuth maupun executor, sekaligus menutup alert Secret Scanning #4 di GitHub.
- **Masking & Hashing Key Bucket Statistik API Key (`src/lib/db/repos/usageRepo.js`, `tests/unit/usage-api-key-attribution.test.js`):**
  - Mengubah nama key objek `stats.byApiKey` di `getUsageStats` (baik mode `24h`/`today` maupun `daily`/`overlay`) menjadi `${apiKeyMasked}|${model}|${provider}|<sha256-8hex>` agar raw API key tidak pernah muncul pada payload JSON `/api/usage/*` sementara bucket untuk API key ber-prefix sama tetap terpisah sempurna (`security-audit.test.js` `21/21` lulus).
- **Kualitas Kode & Otomasi Keamanan Repo (`eslint.config.mjs`, `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`):**
  - Menghapus komentar stale `@typescript-eslint/no-require-imports` di `auto-import/route.js` dan `zedCredentials.js` sehingga seluruh 853 file backend/API/SSE/lib/`open-sse` bersih **0 ESLint errors**.
  - Menambahkan `.github/dependabot.yml` (npm `/`, `/cli`, `/tests` & GitHub Actions), `.github/workflows/ci.yml` (validasi i18n, `npm audit --omit=dev --audit-level=high`, ESLint, 22 suite Vitest, verifikasi CLI & `next build`), serta `.github/workflows/codeql.yml` untuk pemindaian keamanan statis JavaScript/TypeScript.
- **Kenaikan Versi (`0.0.2` → `0.0.3`):** Menyelaraskan versi paket, tarball (`ir-gateway-0.0.3.tgz`), Docker, dokumentasi, dan unit test.

---

## v0.0.2 (2026-12-01) — Metadata Dinamis, Isolasi Model Combo, & Perbaikan Login
- **Kenaikan Versi Rilis (`0.0.1` → `0.0.2`):**
  - Menyelaraskan versi paket (`package.json`, `cli/package.json`), `/api/version`, `IR-Gateway --version`, tarball rilis (`ir-gateway-0.0.2.tgz`), konfigurasi Docker (`Dockerfile`, `docker-compose.yml`, `DOCKER.md`), dokumentasi (`README.md`, `i18n/README.id-ID.md`, `CLAUDE.md`), serta pengujian unit (`tests/unit/ir-gateway-rebrand.test.js`).
- **Metadata Dinamis, OG Banner, & Paket Ikon (`src/app/layout.js`, `src/app/manifest.js`, `next.config.mjs`, `public/og-banner.png`, `public/icons/*`, `src/app/favicon.ico`):**
  - Menambahkan `generateMetadata()` dinamis berbasis header reverse-proxy (`x-forwarded-host`, `x-forwarded-proto`, fallback `BASE_URL`) serta `htmlLimitedBots: /.*/` agar crawler dan WhatsApp/Discord/Telegram langsung menerima meta `<head>` Open Graph dan Twitter secara penuh.
  - Menyertakan banner sosial `public/og-banner.png` (`1200×630`) bergaya *Obsidian × Warm Paper*, `src/app/favicon.ico` multi-ukuran, `apple-touch-icon.png` (`180×180`), serta ikon PWA `icon-192.png` dan `icon-512.png`.
- **Isolasi Penuh Akun `Isolated` dari `disabledModels` (`src/shared/utils/selectableModels.js`, `src/app/api/v1/models/route.js`, `src/app/(dashboard)/dashboard/providers/[id]/page.js`, `CompatibleModelsSection.js`):**
  - Memisahkan total jalur akun `isolated: true` dari daftar `disabledModels` milik Shared Pool — setiap model yang diaktifkan & lolos test di modal **Models** per akun kini langsung muncul di **Add Model to Combo**, **CLI Tools**, dan alias `@accountTag` pada `/v1/models` tanpa harus mengaktifkan model di katalog bawah.
  - Saat semua koneksi aktif berstatus `Isolated`, panel bawah halaman detail provider dilabeli **`Shared Pool Catalog`** (`Inactive · All Isolated`), menyembunyikan tombol **Test** Shared Pool agar tidak memicu galat palsu `HTTP 404: No active credentials`, serta memperbarui panduan UI dan kamus `public/i18n/literals/id.json`.
- **Penyeragaman Default Password `11111111` & UX Halaman `/login` (`src/shared/constants/config.js`, `src/lib/auth/dashboardSession.js`, `src/app/api/auth/status/route.js`, `src/app/api/auth/login/route.js`, `src/app/api/settings/route.js`, `src/app/login/page.js`, `cli/src/cli/menus/settings.js`, `.env.example`):**
  - Menetapkan `DEFAULT_DASHBOARD_PASSWORD = "11111111"` sebagai satu sumber kebenaran di web app, API auth, CLI *Reset Password to Default*, dan seluruh dokumentasi (`README.md`, `i18n/README.id-ID.md`, `DOCKER.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`).
  - Memperluas `GET /api/auth/status` dengan flag aman `usingDefaultPassword` dan `hasCustomInitialPassword` tanpa pernah membocorkan nilai `INITIAL_PASSWORD` ke publik: halaman `/login` menampilkan instruksi jelas `11111111` saat default aktif (termasuk jika `.env` memakai `11111111`), menampilkan pesan `.env` netral saat memakai `INITIAL_PASSWORD` kustom, dan menyembunyikan seluruh banner default saat password database sudah disimpan.
  - Memperbaiki `PATCH /api/settings` agar menerima `process.env.INITIAL_PASSWORD` sebagai `currentPassword` saat pengguna mengganti password untuk pertama kali di halaman **Profile**, serta mengomentari `INITIAL_PASSWORD` di `.env.example` agar instalasi lokal awal langsung sinkron dengan password default `11111111`.

---

## v0.0.1 (2026-11-30) — Rilis Awal IR-Gateway (berbasis 9Router v0.5.123)

### 1. Per-API-Key Token Limit & Periodic Reset
- **Skema & Database SQLite (`SCHEMA_VERSION` 2 → 3)**
  - Menambahkan kolom `tokenLimit`, `resetPeriod`, `tokensUsed`, `periodStart`, dan `lastResetAt` pada tabel `apiKeys` di `src/lib/db/schema.js`, serta index `idx_uh_apikey_ts` pada `usageHistory(apiKey, timestamp)`.
  - Mendukung 5 mode kuota per API key: `unlimited`, `daily` (auto-reset pukul `00:00` lokal), `weekly` (auto-reset Senin `00:00` lokal), `monthly` (auto-reset tanggal 1 `00:00` lokal), dan `lifetime` (hanya reset manual).
  - Menambahkan penambahan `tokensUsed` (`promptTokens + completionTokens`) secara atomik di dalam transaksi `saveRequestUsage` (`src/lib/db/repos/usageRepo.js`) dengan lazy rollover periode.
  - Menambahkan rekalkulasi `tokensUsed` dari `usageHistory` saat mode `resetPeriod` diubah di `updateApiKey`, reset counter manual via `resetApiKeyUsage` (`src/lib/db/repos/apiKeysRepo.js`), serta dukungan round-trip `exportDb()` / `importDb()` (`src/lib/db/index.js`, `src/lib/localDb.js`).
- **API Endpoints & Proteksi Inference (`429 Too Many Requests`)**
  - Memperbarui `POST /api/keys` (`src/app/api/keys/route.js`) dan `PUT /api/keys/[id]` (`src/app/api/keys/[id]/route.js`) untuk menerima dan memvalidasi konfigurasi `limit`.
  - Menambahkan endpoint `POST /api/keys/[id]/reset` (`src/app/api/keys/[id]/reset/route.js`) untuk me-nol-kan `tokensUsed` key secara manual.
  - Menyatukan ekstraksi API key klien (`Bearer`, `x-api-key`, `x-goog-api-key`, `?key=`) di `src/sse/utils/clientApiKey.js` (digunakan oleh `src/sse/services/keyAccess.js`, `src/sse/services/keyLimit.js`, dan atribusi usage di `src/sse/handlers/chat.js`).
  - Memasang gate `enforceKeyTokenLimit` (`src/sse/services/keyLimit.js`) sebelum lookup kredensial pada seluruh 9 handler inference (`chat`, `embeddings`, `imageGeneration`, `tts`, `stt`, `videoGeneration`, `search`, `fetch`, `systemone`) serta `src/app/api/v1beta/models/[...path]/route.js`, mengembalikan HTTP `429` lengkap dengan header `X-RateLimit-Limit`, `X-RateLimit-Remaining`, dan `X-RateLimit-Reset` / `Retry-After` (untuk mode periodik) atau format `RESOURCE_EXHAUSTED` (Gemini native) tanpa membocorkan raw key maupun nama key.
- **Dashboard UI (`Endpoint & Key`)**
  - Menambahkan input kuota berbasis satuan **`1M` (`1,000,000` tokens, mendukung desimal)** lengkap dengan quick preset chips (`0.5M`, `1M`, `2M`, `5M`, `10M`, `50M`), preview angka token eksak, dan validasi inline di modal **Create API Key** maupun modal edit (`KeyLimitFields.js`, `KeyLimitModal.js`, `keyLimitHelpers.js`).
  - Menambahkan strip monitoring di setiap item API key (`KeyLimitControls.js`, `EndpointPageClient.js`) berisi badge mode periode, progress bar pemakaian (`primary`, amber `Near Limit` ≥ 80%, merah `Limit Reached` 100%), jadwal reset berikutnya, tombol edit, dan tombol `Reset` dengan modal konfirmasi.

---

### 2. Per-API-Key Expiration / Masa Berlaku (`expiresAt`)
- **Skema, Validasi & Enforcement (`SCHEMA_VERSION` 3 → 4)**
  - Menambahkan kolom `expiresAt` (`TEXT DEFAULT NULL`) pada tabel `apiKeys` di `src/lib/db/schema.js` beserta field `expiresAt` dan `isExpired` pada seluruh response API key dan round-trip `exportDb()` / `importDb()` (`src/lib/db/index.js`).
  - Berlaku sebagai pengaturan terpisah untuk **semua mode limit** (`unlimited`, `daily`, `weekly`, `monthly`, maupun `lifetime`) dengan default tidak pernah kadaluarsa (`null`).
  - Memperbarui `validateApiKey` (`src/lib/db/repos/apiKeysRepo.js`) dan `enforceKeyTokenLimit` (`src/sse/services/keyLimit.js`) agar menolak key yang sudah melewati `expiresAt` dengan HTTP `401` meskipun kuota token masih tersisa atau bertipe `unlimited`.
  - Memastikan `resetApiKeyUsage` / `POST /api/keys/[id]/reset` hanya me-nol-kan `tokensUsed` tanpa mengubah tanggal `expiresAt`.
  - Memperbarui `pingModelByKind` (`src/app/api/models/test/ping.js`) agar tidak memilih API key yang sudah expired saat melakukan test model dari dashboard.
- **Dashboard UI (`Endpoint & Key`)**
  - Menambahkan komponen `KeyExpiryFields.js` pada modal **Create API Key** (`EndpointPageClient.js`) dan modal **Token Limit & Expiration** (`KeyLimitModal.js`) dengan pilihan **`No Expiry`**, preset **`7D`**, **`14D`**, **`28D`**, serta pemilihan **tanggal kalender langsung (`Custom Date`)** yang berakhir pada `23:59` waktu lokal.
  - Mempertahankan `expiresAt` yang ada saat pengguna hanya memperbarui `Token Limit` pada key yang sudah expired tanpa mengubah tanggal masa berlakunya.
  - Menampilkan badge status masa berlaku pada kartu key (`No expiry`, `Valid until ...`, `Expires ...`, dan `Expired`), tombol aksi **`Limit & Expiry`**, serta catatan pada konfirmasi **Reset** bahwa tanggal kadaluarsa tetap tidak berubah.

---

### 3. Zero-Trust Isolasi Model Per Akun (`provider@tag/model`)
- **Skema DB v4 → v5 & Migrasi Bersih (`src/lib/db/schema.js`, `src/lib/db/migrations/002-connection-isolation.js`, `connectionsRepo.js`, `src/lib/db/index.js`):**
  - Setiap koneksi pada seluruh provider (OAuth, API Key, Cookie, Compatible Nodes, & Media Providers) kini memiliki `accountTag` (slug unik per provider), `isolated` (`boolean`, default `true`), dan `allowedModels` (`string[]`, default `[]` / 0 model aktif).
  - Migrasi `002-connection-isolation` melakukan clean reset koneksi lama menjadi `isolated: true` dan `allowedModels: []` beserta `accountTag` unik per provider.
  - Re-auth / token refresh OAuth mempertahankan `accountTag`, `isolated`, dan `allowedModels` milik pengguna tanpa tertimpa; export/import backup DB ikut menjaga seluruh pengaturan isolasi per akun.
- **Parser `provider@tag/model` & Strict Anti-Bocor (`src/shared/utils/accountIsolation.js`, `open-sse/services/model.js`, `src/sse/services/model.js`, `src/sse/services/auth.js`, `src/sse/services/keyAccess.js`):**
  - Mendukung format target akun spesifik `provider@tag/model` (termasuk model bernama `@` seperti `cf@tag/@cf/...`, target search/fetch `provider@tag`, serta TTS subpath `model/voiceId` dan provider-level TTS/Image fallback).
  - Mode **Strict Pin**: panggilan ke `provider@tag/model` dikunci ketat hanya ke akun `@tag` tersebut (`403` bila model belum diizinkan, `503`/`429` bila rate-limit — tidak pernah bocor ke akun lain di provider yang sama, sementara **Combo** tetap bisa melakukan failover antar-seat `cx@akun1/...` → `cx@akun2/...`).
  - Panggilan umum tanpa `@tag` (`provider/model` atau bare model) hanya dapat mengakses akun berstatus `isolated: false` yang mengizinkan model tersebut; terpasang di seluruh 9 handler SSE (`chat`, `embeddings`, `imageGeneration`, `tts`, `stt`, `videoGeneration`, `search`, `fetch`, `systemone`) serta `v1beta` dan `keyAccess.js`.
- **Endpoint `/v1/models` Bersih, Capabilities, & Combo (`src/app/api/v1/models/route.js`, `open-sse/providers/capabilities.js`, `open-sse/services/capacityAdapter.js`, `src/shared/hooks/useModelCaps.js`, `src/app/api/models/test/ping.js`):**
  - `/v1/models` menyembunyikan 100% akun `isolated: true` dan tidak pernah membocorkan sintaks `@tag` — hanya menampilkan **Combos**, **Model Aliases** bersih, serta union model yang diizinkan pada akun `Shared Pool` (`isolated: false`).
  - `comboSeatCapabilities`, `aggregateComboCapabilities`, `capacityAdapter`, `useModelCaps`, dan `pingModelByKind` men-strip `@accountTag` sebelum resolusi provider/kapabilitas.
- **API & Dashboard UI (`src/app/api/providers*`, `src/shared/utils/selectableModels.js`, `ModelSelectModal.js`, `ConnectionModelsModal.js`, `ConnectionRow.js`, `ConnectionsCard.js`, `combos/page.js`, `ComboFormModal.js`):**
  - `POST /api/providers` & `PUT /api/providers/[id]` menerima dan memvalidasi `accountTag` (`400`/`409`), `isolated`, dan `allowedModels`.
  - Menambahkan modal **`ConnectionModelsModal.js`** pada halaman **Provider** dan **Media Provider** (`ConnectionsCard.js`) untuk mengelola `@accountTag`, mode `Isolated` vs `Shared Pool`, checklist model + input custom model ID, toggle Search/Fetch, dan test model langsung per akun.
  - Picker model (`ModelSelectModal.js` + `selectableModels.js`) dan **Combos** menampilkan grup per-akun (`Provider (@tag)`) hanya untuk akun yang memiliki model diizinkan, lengkap dengan badge `Isolated` & chip `@tag` per seat.

---

### 4. Kontrol Penalaran Per Akun & Per Model (`modelReasoning` & Combo Seat)
- **6 Skema Custom + `Auto` + `Passthrough` (`src/shared/constants/modelReasoning.js`, `src/shared/utils/modelReasoning.js`, `open-sse/translator/concerns/thinkingUnified.js`):**
  - Mendukung pengaturan skema parameter reasoning secara terpisah di tiap model pada masing-masing akun/koneksi:
    1. `effort_string`: Top-level `reasoning_effort` (`"off"`/`"none"`, `"minimal"`, `"low"`, `"medium"`, `"high"`, `"xhigh"`, `"max"`).
    2. `nested_effort` / `nested_enabled_effort` / `nested_literal`: 3 varian nested objek `reasoning` (OpenRouter `{ enabled: false }` / `{ effort }`, `{ enabled: true, effort }`, serta literal `{ enabled: false | "none" | level }`).
    3. `binary_toggle`: `{ thinking: { type: "enabled" | "disabled" | "disable" } }`.
    4. `anthropic_budget`: `{ thinking: { type: "disabled" } }` atau `{ thinking: { type: "enabled", budget_tokens? } }` (`1024` low, `4096` med, `8192` high, `32768` xhigh/max, opsi unlimited **kosongkan field [best practice]** atau literal **`-1`**).
    5. `qwen_budget`: `{ enable_thinking: false }` atau `{ enable_thinking: true, thinking_budget? }` (`1024`/`4096`/`8192`/`32768`, opsi unlimited **kosongkan field [best practice]** atau literal **`-1`**).
    6. `numeric_effort`: Skala angka `1–100` dengan preset cepat (`Off` → `"off"`, `Low=25`, `Med=50`, `High=75`, `Max=100`, `Unl=-1`).
  - Mendukung perilaku **`Default`** (mengikuti kiriman klien), **`Fallback`** (mengisi otomatis jika klien tidak mengirim), dan **`Force`** (mengunci paksa nilai bawaan) dengan urutan prioritas **`Force > Combo Suffix > Client Body > Fallback > Default`**.
  - Mem-bypass strip otomatis `!caps.reasoning` untuk model baru/custom saat skema custom atau `Fallback`/`Force` aktif, serta memastikan suffix `(off)`, `(unlimited)`, `(-1)`, `(1..100)`, `(low)`..`(max)` ter-strip bersih saat lookup `capabilities.js`, `providerModels.js`, `auth.js`, dan `keyAccess.js` tanpa merusak nama model seperti `model(v2)`.
- **Database, API, & Probe Kejujuran Upstream (`connectionsRepo.js`, `api/providers*`, `api/models/test/ping.js`, `src/sse/services/internalCliToken.js`, `chat.js`):**
  - Menyimpan `modelReasoning` per koneksi dengan validasi ketat (`400 INVALID_MODEL_REASONING`), tetap aman dipertahankan saat OAuth refresh/re-auth dan ikut export/import backup DB.
  - Memperluas `POST /api/models/test` dengan `reasoningProbe` (menggunakan guard `x-9r-cli-token` internal) yang mendeteksi blok/token reasoning di respons upstream untuk mengembalikan status jujur **`verified`**, **`ignored`**, atau **`rejected`**, serta mengizinkan probe dashboard berjalan via `x-9r-cli-token` tanpa terkena `403` maupun memotong kuota meskipun seluruh API key aktif berstatus *restricted*.
- **Penanganan `stream` Kosong / Respons JSON pada Jalur Stream (`open-sse/handlers/chatCore.js`, `open-sse/handlers/chatCore/streamingHandler.js`):**
  - Menyesuaikan permintaan OpenAI/Claude tanpa field `stream` (dan tanpa `Accept: text/event-stream`) pada provider non-`forceStream` agar default ke non-streaming JSON sesuai standar API, serta membungkus respons upstream `application/json` yang tak terduga menjadi frame SSE valid (`data: ...\n\n` + `data: [DONE]\n\n`) ketika klien memang meminta streaming.
- **Dashboard UI (`ConnectionModelsModal.js`, `combos/page.js`, `ComboFormModal.js`):**
  - Menambahkan tombol `tune` dan panel konfigurasi mini per model LLM pada modal `Models` akun (lengkap dengan sub-opsi kontekstual, slider/preset `1–100`, tombol `Test Reasoning`, dan notifikasi status probe).
  - Menambahkan dropdown **`Thinking`** (`Default`, `Off`, `Minimal`, `Low`, `Medium`, `High`, `XHigh`, `Max`, `Unlimited`, `Numeric 1-100`) per seat pada form Combo beserta badge ringkas pada kartu Combo dan sinkronisasi centang base model di `ModelSelectModal`.

---

### 5. Penyederhanaan Bahasa Dashboard (`en` & `id`)
- **Penghapusan Bahasa Lain:** Menghapus 33 file kamus bahasa selain `id.json` dari `public/i18n/literals/` dan membatasi `LOCALES`, `LOCALE_NAMES`, `LOCALE_FLAGS`, serta `normalizeLocale` hanya untuk **`en`** (*English*) dan **`id`** (*Bahasa Indonesia*) (`src/i18n/config.js`, `src/shared/constants/locales.js`, `src/shared/components/LanguageSwitcher.js`, `src/shared/components/HeaderLanguage.js`).
- **Tampilan Pemilih Bahasa & Proteksi Runtime (`src/shared/components/LanguageSwitcher.js`, `src/i18n/runtime.js`, `src/app/(dashboard)/dashboard/profile/page.js`):**
  - Menyederhanakan modal pemilih bahasa menjadi grid 2 kolom yang ringkas (`English` & `Bahasa Indonesia`).
  - Melindungi span ikon `.material-symbols-outlined` di `runtime.js` agar ligatur ikon tidak ikut diterjemahkan, serta menyesuaikan `data-i18n-skip` pada tombol bahasa di halaman Profile dan pecahan teks di `KeyLimitControls.js`, `KeyLimitFields.js`, `KeyExpiryFields.js`, `ConnectionModelsModal.js`, `ConnectionRow.js`, dan `ConnectionsCard.js`.
- **Pembaruan Kamus Bahasa Indonesia (`public/i18n/literals/id.json`):**
  - Menulis ulang dan melengkapi seluruh **1.924 entri** agar mudah dipahami pengguna non-teknis tanpa menghilangkan kesan profesional (mengganti terjemahan literal kaku serta menambahkan terjemahan lengkap fitur Token Limit, Masa Berlaku, Isolasi Model per Akun, dan Kontrol Penalaran per Model/Combo).

---

### 6. Penyesuaian UI & Konfigurasi Server
- **Sidebar Dashboard (`src/shared/components/Sidebar.js`):** Menghapus menu tautan eksternal **9Remote** dan **9English** dari daftar navigasi sidebar.
- **Port Server Lokal (`package.json`):** Mengubah port default script `dev`, `dev:webpack`, `start`, dan `dev:bun` dari `20127` menjadi `10128` agar sesuai dengan alokasi port NAT VPS (`10128–10137`) dan terpisah dari instance lokal lain di port `20128`.
- **Redesain Tampilan *Obsidian × Warm Paper* (`Swiss Precision Studio`):**
  - **Penghapusan `/landing` & Ornamen Upstream:** Menghapus total halaman `/landing` (`src/app/landing/` beserta entri di `src/lib/mimoLoginSession.js`), menghapus 3 titik *traffic lights* macOS di `Sidebar.js` dan `Modal.js`, menghapus efek *backdrop-blur* / *glassmorphism* & bola blur oranye, serta menghapus tombol **Donate** di `Header.js`.
  - **Mode Tunggal Tanpa Light/Dark Toggle:** Mengunci tema panel pada bingkai **Obsidian (`#282827`)** untuk Sidebar & Topbar dan kanvas kerja **Warm Paper (`#EFECE6` / `#FCFBF9` / `#FFFFFF`)** dengan garis pemisah presisi `1px` (`#DCD8D0` / `#CBC6BC`), aksen tunggal **Scarlet Red (`#d62028`)**, serta status semantik editorial (`#285A48`, `#9A5512`, `#B81B22`). Menghapus `ThemeToggle` dari `Header.js` & `AuthLayout.js`, item `Theme` dari `HeaderMenu.js`, pemilih tema di `profile/page.js`, dan mengunci `themeStore.js` / `layout.js` agar `.dark` tidak pernah aktif.
  - **Self-Hosted Fonts (`public/fonts/`, `src/app/globals.css`, `src/app/layout.js`):** Menghapus Google Fonts `Inter` dan memuat lokal font **`Charter`** (judul halaman header), **`Supreme`** (body, navigasi, tombol, label), **`Chivo Mono`** (`tabular-nums` untuk statistik, kuota, token, API key, badge, URL), dan **`LEMON MILK`** (display title `IR-Gateway` dengan garis bawah merah `3px` di `/login`).
  - **Shell, Komponen, & Grafik:** Memperbarui `Sidebar.js` (indikator rel aktif `3px #d62028`), `Header.js` (topbar Obsidian), `HeaderLanguage.js` (kapsul switcher **`[ID | EN]`** tanpa emoji/modal), `DashboardLayout.js` (toast pojok kanan bawah `#242322` ber-shadow keras `2px 2px 0 #1C1B1A` + strip warna), `Button`/`Card`/`Input`/`Select`/`Badge`/`Modal`/`Drawer`/`SegmentedControl`/`Toggle`, halaman `/login`, dan grafik Usage (`UsageChart`, `ProviderBarChart`, `TopModelsChart`, `OverviewCards`).
- **Rebranding Penuh ke `IR-Gateway` & Migrasi Ikon Inline SVG (`StrokeWidth 1.6`):**
  - **Command Terminal & Direktori Data (`cli/`, `package.json`, `custom-server.js`, `src/lib/dataDir.js`, `open-sse/utils/writableDataDir.js`, `src/app/api/settings/route.js`):** Mengganti entrypoint CLI `bin` menjadi **`IR-Gateway`** (`ir-gateway`), mengunci default bind host/port ke **`127.0.0.1:10128`** (localhost-only, siap di-tunnel via Cloudflare Tunnel tanpa membuka port publik), mengubah default `DATA_DIR` tanpa env menjadi `~/.ir-gateway` (tetap menghormati `process.env.DATA_DIR` tanpa menyentuh `~/.9router`), dan mengekspos `dbLocation` aktif ke halaman Settings.
  - **Pemutusan Telemetry & Upstream Update (`src/app/layout.js`, `src/app/api/version/route.js`, `src/app/api/changelog/route.js`, `src/dashboardGuard.js`, `cli/cli.js`):** Menghapus Google Analytics upstream (`G-LC959F603F`), menonaktifkan pengecekan versi npm `9router`, serta menambahkan `GET /api/changelog` terproteksi auth untuk menyajikan `CHANGELOG.md` lokal di modal Change Log.
  - **Logo Vektor Custom & Ikon Inline SVG (`src/shared/components/BrandMark.js`, `src/shared/components/Icon.js`, `public/favicon.svg`, `public/icons/icon-*.svg`):** Membuat emblem SVG arsitektural **`IR-Gateway`** (`IR` + node gateway Scarlet) untuk `/login`, Sidebar, Topology, favicon, dan PWA icons; menghapus `material-symbols/outlined.css` beserta ~710 `<span className="material-symbols-outlined">` di 112 file dan menggantinya 100% dengan 195 ikon inline SVG `strokeWidth="1.6"` seragam (`<Icon />`).
  - **Rebrand UI, CLI Tools, & Kamus (`src/app/**`, `src/shared/constants/**`, `public/i18n/literals/id.json`):** Mengubah seluruh branding tampilan, download backup/metadata (`ir-gateway-backup-*`, `ir-gateway-sp-metadata.xml`, default `urn:ir-gateway:sp`), komentar & deskripsi CLI Tools ke **`IR-Gateway`**, sekaligus menjaga kompatibilitas penuh header penyamaran provider upstream (`open-sse/`) dan format key config eksternal CLI tools.

---

### 7. Pengujian Otomatis (`tests/unit/`)
- Menambahkan unit test baru: `tests/unit/key-limit.test.js`, `tests/unit/key-limit-db.test.js`, `tests/unit/key-limit-handlers.test.js`, `tests/unit/key-expiry.test.js`, `tests/unit/account-isolation.test.js`, `tests/unit/account-isolation-handlers.test.js`, `tests/unit/v1-models-isolation.test.js`, `tests/unit/selectable-models-isolation.test.js`, `tests/unit/model-reasoning.test.js`, `tests/unit/ping-restricted-and-stream-omission.test.js`, `tests/unit/ir-gateway-rebrand.test.js`, dan `tests/unit/standalone-assets.test.js`.
- Memperbarui ekspektasi prefix direktori backup migrasi di `tests/unit/key-access-migration.test.js`, fixture real DB di `tests/unit/commandcode-live-models.test.js`, `SCHEMA_VERSION` di `tests/unit/key-expiry.test.js`, cakupan locale `tests/unit/api-key-visibility-guidance.test.js` (`["id"]`), skenario isolasi vs `disabledModels` di `selectable-models-isolation.test.js` & `v1-models-isolation.test.js`, kontrak default password `11111111` di `ir-gateway-rebrand.test.js`, serta default SAML/CLI di `tests/unit/saml.test.js`, `tests/unit/cli-connect.test.js`, dan `tests/unit/cli-show.test.js`.
