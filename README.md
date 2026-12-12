# My Kinyuu (BudgetGenius) — Personal Finance Management App

<img width="1266" height="1245" alt="My Kinyuu landing page" src="./mykinyuu_landing_preview.png" />

<p align="center">
  <strong>Smart personal finance management — track expenses, set budgets, and achieve your financial goals with AI-powered insights.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-active-brightgreen" alt="Status" />
  <img src="https://img.shields.io/badge/license-UNLICENSED-blue" alt="License" />
  <img src="https://img.shields.io/badge/version-v1.20.4-blue" alt="Version" />
  <img src="https://img.shields.io/badge/node-22-brightgreen" alt="Node" />
  <a href="https://paypal.me/SergioCampbelldev" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg"/></a>
</p>

<!-- whats-new:start -->
## ✨ What's New in v1.20.4

**Family, cards, budgets and payments, all in one release** — Everything that grew on develop now ships together. Create a family and invite up to two people with a QR code, decide what each member shares, add photos, convert shared amounts into your currency, and export the shared history. Add your debit and credit cards and set up recurring payments that post to your movements. The dashboard now follows the current month, with a pace card and budgets ordered by urgency. Export transactions as PDF or Excel and receive them by email too, download up to three years of data, and get a welcome email to confirm your address. Finny stays off until you allow it and can be hidden or summoned; cookie and notification choices are remembered; and your profile warns you if our email cannot reach you. The fixes since then keep the money in step: contributions you add to a budget show up in your movements and count for its dates, and “Show your contributions” lets you correct one so the difference leaves your card or comes back, with the budget moving with it; savings you add now leave the card you pick and return to it if you change the movement; scheduled payments run on their due date without you pressing anything, apply missed dates in order, and stay pending when the card cannot cover them; sign-in failures read as one sentence, the welcome and password-reset emails open the current address, and each card can pick its own color (cyan, purple, blue, green, orange or pink).

From v1.19: You choose which cookies stay. From v1.18: A new name: My Kinyuu. From v1.17: Finny’s answers are easier to read.
<!-- whats-new:end -->

Full history in [`docs/changelog.md`](docs/changelog.md).
---

## 📖 Table of Contents

- [Overview](#-overview)
- [Architecture](#-architecture)
- [Tech Stack](#-tech-stack)
- [Features](#-features)
- [Getting Started](#-getting-started)
- [Web Development Workflow](#-web-development-workflow)
- [Mobile Development](#-mobile-development)
- [Testing](#-testing)
- [RPI Development Framework](#-rpi-development-framework)
- [Project Structure](#-project-structure)
- [Environment Variables](#-environment-variables)
- [Superadmin backoffice](#-superadmin-backoffice)
- [Web Surfaces & Password Recovery](#-web-surfaces--password-recovery)
- [API Documentation](#-api-documentation)
- [More Documentation](#-more-documentation)
- [Contributing](#-contributing)

---

## 📋 Overview

BudgetGenius (visible product name: **My Kinyuu**) is a full-stack personal-finance app. Users track income and expenses, plan spending and savings budgets, manage cards and scheduled payments, share money with a family group, and get bilingual financial guidance from **Finny**, powered by a configurable OpenAI-compatible provider.

The application follows a **Clean Architecture** pattern across both its frontend and backend, with strict layer separation ensuring maintainable, testable code.

### Core Capabilities

- **Expense & Income Tracking** — Log, categorize, and monitor all financial transactions
- **Budget Planning** — Create custom budgets with categorized allocations and real-time spending tracking
- **Savings Goals** — Track saving progress with target dates and percentage completion; a savings goal is a budget with `type='savings'`, not a separate entity
- **Cards & scheduled payments** — Keep card balances and recurring income/expenses in one place
- **Family sharing** — Share selected transactions and budgets with a group, with per-member visibility
- **Guided Catalogue** — Practical modules with their own pages, calculators and checklists
- **Reports & Analytics** — Generate detailed financial reports with charts
- **Monthly dashboard, historical reports** — The dashboard cards and expense breakdown cover the current calendar month in your profile timezone. The full accumulated history lives in Reports, with month, quarter, year and all-time ranges and a dedicated balance card.
- **AI Financial Assistant ("Finny")** — Personalized insights and advice through a configurable OpenAI-compatible provider
- **Multi-Authentication** — Email/password, Google OAuth 2.0, Firebase ID tokens and native Android Google sign-in
- **Bilingual Support** — Full English & Spanish support across the app and the AI assistant

---

## 🏗 Architecture

```mermaid
flowchart LR
  Visitor["Visitante"] --> Hosting["Firebase Hosting<br/>landing / · SPA /app/"]
  Browser["Navegador"] --> Hosting
  Browser -->|/api| Npm["Nginx Proxy Manager"]
  Apk["APK Android"] --> Npm
  Npm --> Api["NestJS 11 API<br/>:5000 interno"]
  Api --> Pg[("PostgreSQL 15<br/>bg_public")]
  Api --> Redis[("Redis 7.2")]
  Api --> Resend["Resend"]
  Api --> Ai["Proveedor OpenAI-compatible"]
  Api --> Firebase["Firebase Admin"]
```

La vista completa —despliegue, correo, auth, IA y modos locales— está en [`docs/arquitectura.md`](docs/arquitectura.md).

### Layered Architecture (Clean Architecture)

Both apps follow the same layered architecture with strict dependency rules:

| Layer | Responsibility | Backend Path | Frontend Path |
|-------|---------------|-------------|--------------|
| **Domain** | Entities, repository interfaces, value objects | `src/domain/` | `src/domain/` |
| **Application** | Business logic, service orchestration | `src/application/` | `src/application/` |
| **Infrastructure** | Technical details: config, modules, middleware | `src/infrastructure/` | `src/infrastructure/` |
| **Adapters** | External interfaces: controllers, HTTP repositories | `src/adapters/` | `src/adapters/` |
| **Presentation** | UI components, pages, layouts, routes | — | `src/presentation/` |

*Dependencies always point inward — Domain never imports from outer layers.*

### Monorepo Structure

This project uses a **pnpm workspace monorepo** with **Turbo** for build orchestration:

```
BudgetGenius/
├── apps/
│   ├── api/              # NestJS backend (TypeScript)
│   ├── webClient/        # React app / SPA, served under /app/ (Vite)
│   ├── landing/          # Static marketing site, served at / (Astro 7.4)
│   └── mobile/           # Capacitor native wrapper (Android APK)
├── docs/
│   └── rpi/              # RPI Development Framework docs
├── scripts/
│   └── bootstrap.sh      # One-command setup
├── docker-compose.yml     # Base Docker services
├── docker-compose.dev.yml # Development overrides
├── docker-compose.prod.yml# Production stack (self-hosted)
└── turbo.json             # Turbo pipeline config
```

---

## 🛠 Tech Stack

### Backend (`apps/api`)
| Technology | Purpose |
|-----------|---------|
| **NestJS 11** | Server-side framework with modular architecture |
| **TypeScript 5.7** | Type-safe development |
| **TypeORM 0.3** | Object-Relational Mapping for PostgreSQL |
| **PostgreSQL 15** | Primary relational database |
| **Redis 7.2** | Caching, session store, rate limiting, AI history |
| **Passport.js** | Authentication middleware (JWT + Google OAuth) |
| **Firebase Admin SDK** | Firebase token verification |
| **OpenAI-compatible SDK** | Finny provider integration; endpoint, model and key are configured per row in the backoffice |
| **Swagger/OpenAPI** | Auto-generated API documentation |
| **Winston + Morgan** | Structured logging and HTTP request logging |

### Frontend (`apps/webClient`)

> The marketing landing moved to [`apps/landing`](apps/landing) (Astro 7.4,
> static). The SPA keeps the authenticated app, auth screens and public legal
> pages. The changelog is now a static Astro page. See
> [Web Surfaces](#-web-surfaces--password-recovery).
| Technology | Purpose |
|-----------|---------|
| **React 19** | UI library with functional components |
| **Vite 6** | Fast development server and build tool |
| **TypeScript 5.7** | Type-safe development |
| **Tailwind CSS 3** | Utility-first CSS framework |
| **Astro 7.4** | Static landing in `apps/landing` (EN/ES, responsive WebP) |
| **Redux Toolkit** | Client-side state management (auth, settings) |
| **React Query (TanStack)** | Server state management and caching |
| **React Router 7** | Client-side routing with lazy loading |
| **Recharts** | Composable charting library |
| **@animateicons/react** | Animated Lucide icons in the SPA |
| **@animateicons/vanilla** | Animated Lucide icons in the Astro landing |
| **Axios** | HTTP client with interceptors |

### Mobile (`apps/mobile`)
| Technology | Purpose |
|-----------|---------|
| **Capacitor 7** | Native wrapper for Android (and iOS) — wraps the Vite build output |
| **@capgo/capacitor-social-login** | Native Android Credential Manager plugin (replaces the older `@capacitor-firebase/authentication` flow which opened Chrome Custom Tabs — see `docs/changelog.md` v1.2.0) |
| **Android Gradle** | Build system for Android APK generation |

### DevOps & Infrastructure
| Technology | Purpose |
|-----------|---------|
| **Docker + Docker Compose** | Containerized development and deployment |
| **GitHub Actions** | CI/CD pipeline (test, build, deploy) |
| **Turbo** | Monorepo task orchestration |
| **pnpm** | Fast, disk-efficient package manager |
| **Firebase Hosting** | Landing + SPA hosting (production) |
| **Nginx Proxy Manager** | Public TLS entrypoint for the API; the API publishes no host port |
| **Resend** | Transactional and campaign email |
| **Docker PostgreSQL** | PostgreSQL 15 container on the production server |
| **Playwright** | End-to-end browser testing |
| **Jest** | Backend unit and e2e testing |

---

## ✨ Features

### 🔐 Authentication & Authorization
- Multi-provider auth: email/password, Google OAuth 2.0, Firebase ID tokens and native Android Google sign-in
- JWT access token, refresh token and cookie with a **7-day** lifetime; the refresh token is stored in Redis
- Rate limiting: 4 requests per 10 seconds per device
- Role-based access control (user / admin / superadmin); premium gating is not enforced in the current MVP

### 💰 Transaction Management
- Full CRUD operations on transactions
- Categorization and status tracking
- Date-based filtering and sorting
- Paginated transaction lists

### 📊 Budget Planning
- Create budgets with custom date ranges
- Category-based allocation tracking
- Real-time spending vs. allocated comparison
- Visual progress indicators

### 💳 Cards & scheduled payments
- Debit and credit cards with balances and limits (no bank connection)
- Recurring income and expenses with weekly, biweekly, monthly or yearly cadence
- A paid occurrence generates a ledger row and can move the linked card balance

### 📈 Reports & analytics
- Month, quarter, year and all-time ranges
- Accumulated balance and category breakdown
- Savings progress from savings budgets

### 🤖 AI Financial Assistant ("Finny")
- Context-aware financial advice
- Bilingual (English/Spanish) interaction
- Conversation history stored in Redis
- System prompt tailored to user's financial data
- Hide Finny on this device and call her back from the dashboard header; minimizing keeps the draggable avatar
- One contextual insight bubble at a time, silent while you chat or interact with her

### 🌐 Localization
- Currency, timezone, and locale preferences per user
- Bilingual AI responses

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** 22 LTS or higher (CI and the Docker images use Node 22)
- **pnpm** v12.23.0 (install: `npm install -g pnpm@12.23.0`; the exact version is pinned by `packageManager` in the root `package.json`)
- **Docker** & **Docker Compose** (for PostgreSQL and Redis)

---

### First-Time Setup

#### Option A: Quick Start with Bootstrap (Recommended)

This single command handles everything:

```bash
git clone <repository-url>
cd BudgetGenius
chmod +x scripts/bootstrap.sh
./scripts/bootstrap.sh
```

The bootstrap script automates:
1. ✅ Checks prerequisites (Node.js, pnpm)
2. ✅ Installs all workspace dependencies via `pnpm install`
3. ✅ Creates `.env.development` from templates with generated JWT secret
4. ✅ Starts Docker services (PostgreSQL + Redis) via `docker compose`
5. ✅ Builds and starts the development containers

#### Option B: Manual Setup

```bash
# 1. Install dependencies
pnpm install

# 2. Create environment files
cp apps/api/.env.example apps/api/.env.development
cp apps/webClient/.env.example apps/webClient/.env.development

# 3. Edit apps/api/.env.development with your values:
#    - Set JWT_SECRET (generate: openssl rand -hex 32)
#    - DB_HOST=localhost, DB_USER=postgres_admin_dev
#    - DB_PASS=dev_password, DB_NAME=budgetgenius_dev
#    - REDIS_HOST=localhost, REDIS_PORT=6379

# 4. Start Docker services (PostgreSQL + Redis only)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d database redis
```

---

### After Bootstrap — What's Next?

Once the bootstrap script finishes (or you start Docker manually), follow these steps in order:

#### 1. Verify Services are Running

```bash
# Check that PostgreSQL and Redis are healthy
docker ps --filter name='bg-'

# Expected output:
# bg-db-dev     ... (healthy)    ports: 5432
# bg-redis-dev  ... (healthy)    ports: 6379
```

#### 2. Run Database Migrations

Migrations create the required tables in the `bg_public` schema:

```bash
pnpm --filter api migration:run
```

> **Note:** If you used the full bootstrap (which starts all Docker containers), the Docker backend auto-runs migrations on startup — so they're already applied. Running this again locally is safe; it will simply report "no pending migrations." If you only started `database` and `redis` containers (without the backend), you'll need to run migrations manually here.
>
> ❗ **If this command fails with `EAI_AGAIN database` or `password authentication failed`**, your shell may have stale environment variables from an old root `.env` file. See the [Stale Environment Variables](#️-common-pitfall-stale-environment-variables) section below to fix it.

#### 3. Start the Development Servers

```bash
pnpm dev
```

This starts both the **NestJS backend** and the **Vite frontend** with hot reload via Turbo.

#### 4. Access the Application

| Service | URL (Mode A — local dev) | URL (Mode B — Docker) | Description |
|---------|--------------------------|----------------------|-------------|
| 🌐 **Frontend** | http://localhost:5173 (Vite) | http://localhost:3001 (nginx) | React SPA |
| 🚂 **Backend API** | http://localhost:5000 | http://localhost:3000 → container `5000` | NestJS REST API. The process always listens on **5000**; `docker-compose.dev.yml` publishes `3000:5000` |
| 📚 **Swagger Docs** | http://localhost:5000/docs | http://localhost:3000/docs → container `5000` | Interactive API documentation (development only) |
| 🐘 **PostgreSQL** | localhost:5432 | localhost:5432 (via Docker port mapping) | Schema `bg_public` (`user: postgres_admin_dev`, `pass: dev_password`, `db: budgetgenius_dev`) |
| 🔴 **Redis** | localhost:6379 | localhost:6379 (via Docker port mapping) | Cache, refresh tokens, throttle buckets |

> **Wave 1 [T1.6] reconciliation note:** the architecture diagram and this table show **both Mode A and Mode B** ports side-by-side. Mode A = `pnpm dev` (Vite + `nest start`, hot reload). Mode B = `docker compose up` (nginx + image-baked NestJS). The `.env.development` files always keep *Mode A* defaults (`localhost:5000` for backend); Docker overrides them to `redis`/`database` hostnames via `docker-compose.dev.yml`.

#### 5. Default Users (Auto-Seeded)

On first startup, the backend automatically creates two test users:

| Role | Email | Password | Premium? |
|------|-------|----------|----------|
| 👑 **Admin** | `admin@admin.com` | `#Password123` | ✅ Yes |
| 👤 **User** | `normal@normal.com` | `#Password123` | ❌ No |

You can log in with either account immediately.

#### 6. Optional: Load Demo Data

To populate the dev database with realistic data for the dashboard, charts, transaction list and budget progress bars:

```bash
pnpm seed
```

This creates (or resets) a demo account with the last three months of income/expense transactions plus a spending budget (€2,000 limit) and a savings goal (€1,000). It is safe to re-run: the existing demo data is replaced, not duplicated.

| Role | Email | Password |
|------|-------|----------|
| 🧪 **Demo** | `admin@budgetgenius.com` | `password123` |

---

## 💻 Web Development Workflow

### Daily Development Cycle

Each time you come back to work on the project:

```bash
# 1. Start Docker services (if not already running)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d database redis

# 2. Run any new migrations (if entities were changed)
pnpm --filter api migration:run

# 3. Start the dev servers
pnpm dev
```

### 🐳 Two Development Modes

The project supports two complementary workflows. Choose based on what you need:

#### Mode A: Docker for Data Services + Local Dev Servers (Recommended)

```bash
# Terminal 1 — Start only PostgreSQL and Redis in Docker
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d database redis

# Terminal 2 — Start backend and frontend with hot reload
pnpm dev
```

> **⚠️ Important:** In this mode, the backend runs on port **5000** (not 3000). Make sure your frontend `.env.development` has `VITE_API_URL=http://localhost:5000/api`. If you ran `pnpm bootstrap` and chose "Y" for Docker, it set `VITE_API_URL=http://localhost:3000/api` — edit it to port 5000 for Mode A.

**Why choose this?**
- ✅ Hot reload on code changes (NestJS watches for file changes)
- ✅ Faster iteration — no need to rebuild Docker images
- ✅ Full TypeScript debugging support
- ✅ Frontend served by Vite dev server on port 5173 or by nginx on port 3001

#### Mode B: Everything in Docker (CI/Production-like)

```bash
# Build and start all containers
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build

# View logs
docker compose logs -f
```

**Why choose this?**
- ✅ Exact replica of production environment
- ✅ Migrations run automatically on container start
- ✅ Useful for testing Docker-specific issues
- ❌ No hot reload — you must rebuild the image for each code change

---

### Stopping Everything

```bash
# Stop dev servers — press Ctrl+C in the terminal running pnpm dev

# Stop Docker services (data persists in named volumes)
docker compose -f docker-compose.yml -f docker-compose.dev.yml down

# Stop Docker services AND delete all data (reset database)
docker compose -f docker-compose.yml -f docker-compose.dev.yml down -v
```

---

### ⚠️ Common Pitfall: Stale Environment Variables

Docker Compose reads a `.env` file from the project root and injects its variables into your shell environment. If you previously had a root `.env` file with values like `DB_HOST=database`, `DB_USER=postgres_admin_prod`, or `DB_PASSWORD=<production-password>`, these will persist in your shell session and **override** the local `localhost` values in `apps/api/.env.development`.

**Symptoms:**
- `pnpm --filter api migration:run` fails with `EAI_AGAIN database` (can't resolve Docker hostname)
- Backend connects to wrong database or uses wrong credentials
- `password authentication failed` errors despite correct `.env.development`

**Fix:**

```bash
# 1. Remove the root .env file if it has conflicting vars
mv .env .env.bak

# 2. Clear the stale variables from your current shell (important!)
unset DB_HOST DB_PORT DB_USER DB_PASSWORD DB_PASS DB_NAME DB_URL
unset REDIS_HOST REDIS_PORT REDIS_URL REDIS_PASSWORD

# 3. Verify they're gone — all should be empty
echo $DB_HOST $DB_USER $DB_PASSWORD $REDIS_HOST
```

> **The bootstrap script no longer creates a root `.env` file** to avoid this issue.

---

### ⚠️ Common Pitfall: Root-Owned Build Artifacts (`EACCES` on `dist` / `.vite`)

Containers run as **root** by default. When a one-off container or a Compose service builds or starts the app over the bind-mounted checkout, it leaves files owned by `root` in your working tree. Your host user cannot replace or unlink them, and the next local run fails with:

```text
Error: EACCES: permission denied, unlink '.../apps/api/dist/jest.config.d.ts'
Error: EACCES: permission denied, unlink '.../apps/webClient/node_modules/.vite/deps/<hash>.js'
```

The usual offenders are `apps/api/dist` (written by `nest build` / `nest start`) and `apps/webClient/node_modules/.vite` (Vite's dependency cache).

**Fix (no sudo needed)** — remove or re-own the artifacts from a container:

```bash
# Delete the regenerable artifacts; the next build/dev run recreates them
docker run --rm -v "$PWD:/app" -w /app node:20-alpine \
  rm -rf apps/api/dist apps/webClient/node_modules/.vite

# ...or keep them and give them back to your host user
docker run --rm -v "$PWD:/app" -w /app node:20-alpine \
  chown -R "$(id -u):$(id -g)" apps/api/dist apps/webClient/node_modules/.vite
```

**Prevention:** avoid alternating root containers and host-side `pnpm dev` over the same working tree. If you need both, run the helper container as your user (`--user "$(id -u):$(id -g)"`), or clean the artifacts *before* switching back to the host. `dist` and `.vite` are build outputs, never source, so deleting them is always safe.

---

### Common Commands Reference

| Command | Description |
|---------|-------------|
| `pnpm bootstrap` | One-command first-time setup (deps + env + Docker) |
| `pnpm dev` | Start all services in development mode |
| `pnpm build` | Build entire workspace |
| `pnpm test` | Run all test suites |
| `pnpm --filter api dev` | Start backend only |
| `pnpm --filter frontend-web dev` | Start frontend only |
| `pnpm --filter mobile dev:android` | Sync Capacitor config for dev mode (hot reload) |
| `pnpm --filter mobile build` | Build webClient + sync APK assets |
| `pnpm --filter mobile build:android` | Sync + open Android Studio |
| `pnpm --filter mobile sync` | Sync Capacitor config only |
| `pnpm --filter api test` | Run backend tests (Jest) |
| `pnpm --filter frontend-web test` | Run frontend E2E tests (Playwright) |
| `pnpm --filter api lint` | Lint backend code |
| `pnpm --filter frontend-web lint` | Lint frontend code |
| `pnpm --filter api migration:run` | Run pending migrations |
| `pnpm --filter api migration:create` | Create new DB migration |
| `pnpm --filter api migration:revert` | Revert last migration |
| `pnpm seed` | Load demo data (test user, 3 months of transactions, budgets) |

### Database Migrations

When running in Docker (Mode B), migrations run automatically on container start.

When developing locally (Mode A), run migrations manually:

```bash
cd apps/api

pnpm run migration:show      # Show migration status
pnpm run migration:generate  # Auto-generate migration from entity changes
pnpm run migration:create    # Create empty migration file
pnpm run migration:run       # Apply pending migrations
pnpm run migration:revert    # Revert the last migration
```

### Docker Service Management

```bash
# Start all services
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d

# Start only data services (for local dev)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d database redis

# View logs
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs -f

# Rebuild a single service
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build backend

# Stop everything
docker compose -f docker-compose.yml -f docker-compose.dev.yml down

# Reset all data (deletes volumes)
docker compose -f docker-compose.yml -f docker-compose.dev.yml down -v
```

---

---

## 📱 Mobile Development

BudgetGenius runs as a **native Android APK** via [Capacitor 7](https://capacitorjs.com/), which wraps the existing Vite/React web app in a native WebView. This means **100% code reuse** — no rewrite needed.

### How It Works

```
[React App] → [Vite Build (dist/)] → [Capacitor] → [WebView Nativo] → [APK]
                    ↓
              Sin cambios en el código
```

- The Vite build is output to `apps/webClient/dist/`
- Capacitor serves these files from the native Android WebView
- In dev mode (`CAP_DEV=true`), the WebView loads directly from the Vite dev server at `http://10.0.2.2:5173` for **hot reload**
- Google Login uses a **Strategy Pattern**: `signInWithPopup` / `signInWithRedirect` in web, `@capgo/capacitor-social-login` plugin (Android Credential Manager bottom sheet) in native

### Prerequisites

In addition to the [base prerequisites](#-getting-started):

- **Java JDK 21** — Required for Android builds ([Adoptium Temurin](https://adoptium.net/temurin/releases/?version=21))
- **Android Studio** — For the Android SDK, emulator, and APK generation
- **ANDROID_HOME** env var pointing to your Android SDK (e.g., `/mnt/c/Users/User/AppData/Local/Android/Sdk` for WSL)

### 📱 Mobile App Structure

```
apps/mobile/
├── package.json           # Capacitor dependencies + build scripts
├── capacitor.config.ts    # Capacitor configuration (webDir, plugins, server.url)
├── tsconfig.json          # TypeScript config
└── android/               # Native Android project (generated by npx cap add android)
    ├── app/
    │   └── src/main/assets/  # ← Web assets copied here by cap sync
    ├── build.gradle
    └── gradlew            # Gradle wrapper for APK builds
```

### 🚀 Quick Start: Build & Run on Emulator

#### Step 1 — Start the Dev Servers

```bash
# Terminal 1 — Start PostgreSQL + Redis (Docker)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d database redis

# Terminal 2 — Start Vite + NestJS with hot reload
pnpm dev
```

Verify both are running:
| Service | Expected URL |
|---------|-------------|
| Vite dev server | `http://localhost:5173/` |
| NestJS API | `http://127.0.0.1:5000` (HTTP 200 on `/api`) |

#### Step 2 — Sync Capacitor Config for Dev Mode

```bash
cd apps/mobile
pnpm dev:android  # Sets CAP_DEV=true and runs npx cap sync
```

This writes the dev config (`server.url: http://10.0.2.2:5173`) to the Android project so the WebView loads from the Vite dev server.

#### Step 3 — Build & Install APK

```bash
cd apps/mobile/android
export JAVA_HOME=~/jdk-21.0.5+11   # Or your JDK 21 path
export ANDROID_HOME=/path/to/Android/Sdk
./gradlew assembleDebug

# Install on emulator
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

> **💡 Tip:** The first build takes ~3-4 min (Gradle downloads dependencies). Subsequent builds with no dependency changes take ~8s.

#### Step 4 — Open on Emulator

Open the **BudgetGenius** app in your Android emulator. The app loads from the Vite dev server with **hot reload** — any code change reflects instantly.

### 🔁 Development Cycle (Two Modes)

#### Dev Mode: Hot Reload (Recommended)

| Step | Command | Note |
|------|---------|------|
| 1 | `pnpm dev` | Start Vite + NestJS |
| 2 | `pnpm dev:android` | Sync config (needed once or after config changes) |
| 3 | Open app on emulator | Hot reload works automatically |

> **One-time setup only:** After `pnpm dev:android` + `adb install`, you only need `pnpm dev` and the emulator. Re-sync is only needed if you change `capacitor.config.ts`.

#### Production Mode: Static APK

```bash
# Build web assets with production API URL
export VITE_API_URL=https://api-budgetgenius.alkiory.com/api
pnpm --filter frontend-web build

# Sync + build APK (CAP_DEV is not set → uses local assets)
cd apps/mobile
pnpm build && cd android
./gradlew assembleDebug
```

This produces a self-contained APK that loads from local assets (no dev server needed).

### 🔌 Google Login Strategy

The app uses a **Strategy Pattern** that automatically selects the right auth method:

```
googleLogin()
  → Capacitor.isNativePlatform() = true  →  NativeGoogleLoginStrategy
  │     → @capgo/capacitor-social-login → signInWithGoogle()
  │     → idToken → POST /auth/firebase-login
  │
  → Capacitor.isNativePlatform() = false →  WebGoogleLoginStrategy
        → Firebase JS SDK → signInWithPopup()
        → idToken → POST /auth/firebase-login
```

- **Web:** Uses `signInWithPopup` / `signInWithRedirect` (Firebase JS SDK) — unchanged from the original behavior
- **Native:** Uses `@capgo/capacitor-social-login@7` plugin which delegates to Android's Credential Manager — shows an in-app bottom sheet (no Chrome Custom Tab, no deeplink round-trip). The selected Google account's signed `idToken` flows directly to `POST /auth/firebase-login` like the Web SDK path. See `docs/changelog.md` v1.2.0 for the incident postmortem that motivated the swap.

### 🔧 Troubleshooting

#### API calls fail on emulator

Ensure Vite dev server is running on **port 5173**. The APK's Capacitor config points to `http://10.0.2.2:5173` (the emulator's alias for the host). Vite proxies `/api` to `http://localhost:5000/api`.

If Vite is on a different port, update `capacitor.config.ts`:
```ts
server: { url: 'http://10.0.2.2:<NEW_PORT>', cleartext: true }
```
Then re-sync: `pnpm --filter mobile dev:android && adb install -r ...`

#### Gradle build fails (JAVA_HOME)

Ensure `JAVA_HOME` points to JDK 21 (not 17, not 11):
```bash
java -version  # Must show 21.x
```

#### Redis not available

If Redis isn't running, the API starts with a warning and operates without Redis — rate limiting and refresh tokens use safe defaults. To run Redis:
- **Docker:** `docker compose up -d redis`
- **Local:** Install Redis and run `redis-server`

#### CORS errors

If you see CORS errors in the emulator's WebView, make sure the backend's CORS allow-list includes the Capacitor dev server origin. The default dev origins already include `http://10.0.2.2:5173` in `apps/api/src/main.ts`.

---

### GitHub Actions Workflows

| Workflow | Trigger | Actions |
|----------|---------|---------|
| **CI** (`.github/workflows/ci.yml`) | Push to `main`/`dev`/`feature/**`, PR to `main`/`dev`, manual | API: migrations → tests → build. Web: typecheck → unit tests → landing + SPA build |
| **Deploy** (`.github/workflows/deploy.yml`) | Push to `main`, manual | Verify → landing + SPA → Firebase Hosting. The API is not deployed from CI: it is rebuilt on the self-hosted server (see *API deployment*) |
| **Build Android APK** | Push to `main`, PR to `main`/`dev` | Debug APK artifact |
| **Release Android** | Version tag | Signed APK on the GitHub Release |

> Los workflows todavía escuchan `dev`, no `develop`. La integración del repositorio es `develop`: el evento `pull_request` no se dispara para esa rama, aunque un push a `feature/**` sí ejecuta CI. Para ramas que no encajen en ese patrón, ejecuta el workflow manual o valida en local antes de mergear.

### Deployment Architecture

- **Frontend:** Firebase Hosting (primary); Vercel can serve the same `dist/`
- **Backend:** Docker container `bg-backend-prod` on the self-hosted Linux
  server. The server pulls `main`, builds `apps/api/Dockerfile` and starts the
  stack with `docker-compose.prod.yml`; no cloud VM and no image registry.
- **Database:** PostgreSQL 15 container `bg-db-prod` (volume `pgdata_prod`) /
  Docker PostgreSQL (development)
- **Cache:** Redis 7.2 container `bg-redis-prod`, password-protected /
  Docker Redis (development)

The earlier Google Cloud VM target (`docker-compose.gce.yml`,
`scripts/gce-setup.sh`) has been removed: this stack is the only supported
production deployment.

#### Domain and brand URLs

`brand.config.json` at the repository root is the single source of truth for
the public origin and the hosts that still redirect to it:

| Field | Consumers |
|-------|-----------|
| `origin` | Astro `site` (canonical, `og:url`, sitemap, robots, llms.txt), SPA fallbacks, API CORS defaults |
| `legacyOrigins` | Canonical-host redirect in the SPA and the landing, API CORS allow-list |

Changing the domain is one edit in that file. `VITE_PUBLIC_SITE_URL` (web
build) and `PUBLIC_SITE_URL` (API) remain per-deployment overrides.
`apps/api/src/config/brand.ts` mirrors the file because the API build cannot
reach the repo root; `apps/api/test/brand-config.spec.ts` fails if they drift.

Firebase evaluates `redirects`/`rewrites` per site, not per hostname, so the
old `*.web.app` host cannot be 301'd from `firebase.json` while it serves the
same site. Both hosts serve the same bundle: the SPA's
`resolveCanonicalRedirect` and the inline guard in the landing layout move the
legacy origin to the canonical one, preserving path, query and hash. A true
HTTP 301 would need a second Hosting site, which this project does not use.
Attaching `mykinyuu.alkiory.com` to the existing Hosting site, adding it to
Firebase Auth → Settings → Authorized domains, and the Namecheap DNS records
are console/DNS steps, not repository changes.

#### Required secrets and variables

The **Deploy** workflow publishes the web build only — the API credentials live
on the server. It does not check the values it consumes: Vite inlines whatever
it receives, so an empty `VITE_API_URL` still produces a bundle, and that bundle
sends every request to the hosting origin. Re-check the repository secrets after
rotating them and confirm the deployed app loads data before announcing a
release.

The API side fails earlier, but only on presence:

- `docker compose -f docker-compose.prod.yml up` aborts before starting anything
  when `REDIS_PASSWORD` is unset — the file interpolates it as
  `${REDIS_PASSWORD:?…}`.
- `DB_PASSWORD` has no such guard: it is passed straight into `POSTGRES_PASSWORD`,
  so an empty value leaves `bg-db-prod` unable to initialize and the backend
  never starts, because it waits for that healthcheck.
- A missing `RESEND_API_KEY` makes `ResendMailerService` throw while the
  container builds, so `bg-backend-prod` restart-loops instead of booting
  without mail.

None of that proves a rotated credential still works — only a real send, a real
login and a real query do.

| Scope | Where | Secrets / variables |
|-------|-------|--------------------|
| API (compose) | `.env.secrets` on the server | `DB_PASSWORD`, `REDIS_PASSWORD` |
| API runtime | `apps/api/.env.production` on the server | `JWT_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`, `PROVIDER_KEYS_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FRONTEND_URL`, `COOKIE_DOMAIN` |
| Web build | GitHub repository secrets | `VITE_API_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`, `FIREBASE_SERVICE_ACCOUNT_BUDGETGENIUSIA` |
| Variables | GitHub repository variables | `PUBLIC_APP_URL`, `PUBLIC_APK_URL` (optional) |

> `deploy.yml` only verifies the code and publishes the web build; it does not
> build or ship the API image, so no DockerHub or SSH secrets are needed.

Push to `main` publishes the web build automatically. To deploy the current
branch without merging, run **Actions → Deploy → Run workflow** and pick the ref.
The API is not part of that flow — redeploy it on the server (next section).

```bash
# Local production build (same artifact the deploy publishes)
pnpm --filter api build   # apps/api/dist
pnpm build:web             # dist/ → landing at /, SPA at /app/
```

#### API deployment (self-hosted server)

Run this on the server, from a checkout of this repository:

```bash
#!/usr/bin/env bash
set -euo pipefail            # a failed pull must stop the deploy, not build the old tree

cd ~/projects/BudgetGenius
set -a                       # export everything the file defines, so Compose sees it
. ./.env.secrets             # DB_PASSWORD, REDIS_PASSWORD
set +a

git pull --ff-only origin main
docker compose -f docker-compose.prod.yml up -d --build
docker image prune -f || true   # housekeeping must not mask a deploy failure
```

Without `set -a`, a file of plain `VAR=value` lines leaves the variables in the
shell but unexported, and Compose aborts on
`required variable REDIS_PASSWORD is missing a value`.

`.env.secrets` sits in the checkout but is ignored — `/.env.secrets` in the root
`.gitignore`, and no commit in the repository has ever contained it. On a fresh
server, confirm before your first staging:

```bash
git check-ignore -v .env.secrets   # must print the .gitignore rule, not nothing
```

- Use `docker-compose.prod.yml` alone: it declares the complete stack
  (`bg-migrate-prod`, `bg-backend-prod`, `bg-db-prod`, `bg-redis-prod`) and
  interpolates `DB_PASSWORD` / `REDIS_PASSWORD`. The stack refuses to start
  without `REDIS_PASSWORD` because Redis runs with `--requirepass`.
- `bg-migrate-prod` runs once per `up` (schema + pending migrations, compiled
  JavaScript) and exits; `bg-backend-prod` waits for it to finish successfully.
  Restarting or crash-looping the API does not re-run migrations. `Exited (0)`
  for `bg-migrate-prod` in `docker compose ps` is success, not a crash.
- The API listens on port 5000 inside `app-network`; NPM
  (nginx-proxy-manager, external `npm_network`) is the only public entry point,
  so no host port is published.
- `UPLOAD_DIR=/data` plus the `api_uploads` volume keep catalogue images across
  redeploys.
- The web build is served by Firebase Hosting, so an API-only deploy changes no
  frontend files; just reload the app after the container restarts.

#### Database operations (production)

Postgres is not published on the host, so query it inside the container:
container `bg-db-prod`, superuser `postgres_admin_prod`, database
`budgetgenius_prod`, schema `bg_public`. Use `docker exec` rather than
`docker compose exec`: compose interpolates the whole file first and aborts with
`required variable REDIS_PASSWORD is missing a value` when the shell has not
sourced `.env.secrets`.

```bash
# Inspect
# Login inside the container goes through the local socket, so no password.
docker exec -i bg-db-prod psql -U postgres_admin_prod -d budgetgenius_prod \
  -c "SELECT id, email, role FROM \"bg_public\".\"users\" ORDER BY id;"

# Grant the backoffice (Catálogos): only `superadmin` sees it.
# Promote by id, not by email. Sign in with the operator account first, copy the
# id it authenticated with, then run this: the email in the WHERE is a check,
# not the key, so a wrong id fails instead of promoting somebody else. The
# address must also be the one in SUPERADMIN_EMAIL, or RolesGuard returns 403.
docker exec -i bg-db-prod psql -U postgres_admin_prod -d budgetgenius_prod \
  -c "UPDATE \"bg_public\".\"users\" SET role='superadmin' WHERE id=<id> AND lower(email)='superadmin@example.com';"

# Revoke it from everybody else
docker exec -i bg-db-prod psql -U postgres_admin_prod -d budgetgenius_prod \
  -c "UPDATE \"bg_public\".\"users\" SET role='user' WHERE role='superadmin' AND lower(email)<>'superadmin@example.com';"
```

> ⚠️ **Promoting by email to an address nobody owns is a privilege hole.**
> The `id` form above closes it: the id comes from a session you signed in to, and
> the email is only cross-checked, so a wrong id fails instead of promoting
> somebody else.
>
> The role row is also not the whole gate. `RolesGuard` re-reads the account on
> every superadmin request and requires **both** `role='superadmin'` **and** an
> address equal to `SUPERADMIN_EMAIL`; promoting any other mailbox leaves the
> backoffice answering 403. So set `SUPERADMIN_EMAIL` to the account you control
> **before** the first deploy — or seed it with `SUPERADMIN_EMAIL` /
> `SUPERADMIN_PASSWORD` (see `apps/api/.env.production`), which creates that
> account on boot — instead of promoting an address after someone else registered
> it.

Use `-it` instead of `-i` for an interactive `psql` session. The SPA caches the
role until the profile is refetched, so reload the page (or wait up to five
minutes) after changing it. `pgdata_prod` is the only copy of production data:
back up the volume before hand-written `UPDATE`/`DELETE` statements.

---

## 🧪 Testing

### Backend Tests (Jest)

```bash
# Unit and integration tests
pnpm --filter api test

# E2E tests
pnpm --filter api test:e2e

# Coverage report
pnpm --filter api test:cov
```

### Frontend Tests (Playwright)

```bash
# Run all E2E tests
pnpm --filter frontend-web test

# Run with UI mode
pnpm --filter frontend-web test:ui

# Generate tests via codegen
pnpm --filter frontend-web test:codegen

# CI mode
pnpm --filter frontend-web test:ci
```

---

## 📐 RPI Development Framework

BudgetGenius integrates the **RPI (Research → Plan → Implement)** framework for structured, AI-assisted development. This framework ensures that all non-trivial changes are properly researched, planned with atomic tasks, and executed with quality gates at every step.

### How It Works

1. **Research Phase** — Analyze the problem, map affected code, gather context → validated with **FAR Scale** (Factual, Actionable, Relevant ≥ 4.00)
2. **Plan Phase** — Break solution into atomic, single-responsibility tasks → validated with **FACTS Scale** (Feasibility, Atomicity, Clarity, Testability, Size ≥ 3.00)
3. **Implement Phase** — Execute tasks sequentially with quality gates (Build → Lint → Test) before marking complete

Complete framework documentation is in [`docs/rpi/`](docs/rpi/README.md).

### Quick Start with RPI

To begin a new feature using RPI, create a directory `rpi/<task-name>/` and follow the templates in `docs/rpi/`. See [`docs/rpi_instructions.md`](docs/rpi_instructions.md) for exact AI agent prompts.

---

## 📂 Project Structure

```
BudgetGenius/
├── apps/
│   ├── api/                          # NestJS Backend
│   │   ├── src/
│   │   │   ├── domain/               # Entities & Repository Ports
│   │   │   │   ├── auth/             # Auth entities, repository interface
│   │   │   │   ├── user/             # User, UserSettings entities
│   │   │   │   └── dashboard/        # Transaction, Budget, Category, Overview entities
│   │   │   ├── application/          # Business Logic Services
│   │   │   │   ├── auth/             # Auth service, DTOs
│   │   │   │   ├── user/             # User service, seeder
│   │   │   │   ├── ai/               # Finny assistant service
│   │   │   │   └── dashboard/        # Budget, category, transaction services
│   │   │   ├── infrastructure/       # Technical Implementation
│   │   │   │   ├── config/           # Redis, Cookie, JWT strategy, throttling
│   │   │   │   ├── auth/             # Google OAuth, Firebase middleware
│   │   │   │   ├── dashboard/        # Dashboard module
│   │   │   │   ├── user/             # User modules
│   │   │   │   └── log/              # Winston logger
│   │   │   ├── adapters/             # Controller & Repository Implementations
│   │   │   ├── migrations/           # TypeORM migrations
│   │   │   └── main.ts               # Application bootstrap
│   │   ├── test/                     # Jest test files
│   │   └── Dockerfile
│   ├── webClient/                    # React Frontend
│   │   ├── src/
│   │   │   ├── domain/               # Entity types & Repository interfaces
│   │   │   ├── application/          # Auth & User services
│   │   │   ├── infrastructure/       # API config, Error boundary, Firebase
│   │   │   ├── adapters/             # HTTP repositories, Redux store, hooks
│   │   │   ├── presentation/
│   │   │   │   ├── pages/            # Page components
│   │   │   │   ├── components/       # Reusable UI components
│   │   │   │   ├── layouts/          # Layout components
│   │   │   │   ├── routes/           # Route config, auth guards
│   │   │   │   └── utils/            # Routes enum, colors, currency
│   │   │   └── main.tsx              # Entry point
│   │   ├── tests/                    # Playwright E2E tests
│   │   └── dockerfile
│   ├── landing/                      # Astro static landing (EN/ES)
│   │   ├── src/                      # Pages, components, i18n
│   │   └── public/                   # Static assets
│   └── mobile/                       # Capacitor Native Wrapper
│       ├── package.json              # Capacitor deps & scripts
│       ├── capacitor.config.ts       # Config (webDir, plugins, server.url)
│       └── android/                  # Native Android project
├── docs/
│   ├── arquitectura.md               # Services, deployment, flows
│   ├── base-de-datos.md              # ER model and table catalog
│   ├── emails.md                     # Resend, templates, DNS
│   ├── offline-queue.md              # Offline write queue
│   ├── changelog.md                  # Release history
│   └── rpi/                          # RPI Framework docs
├── scripts/
│   └── bootstrap.sh                  # Automated setup script
├── .github/workflows/                # CI/CD pipelines
├── docker-compose.yml                # Base Docker services
├── docker-compose.dev.yml            # Development config
├── docker-compose.prod.yml           # Production stack (self-hosted)
├── pnpm-workspace.yaml               # Workspace definition
└── turbo.json                         # Turbo pipeline
```

---

## 🔧 Environment Variables

### Backend (`apps/api/.env.development`)

```env
# Database (localhost for local dev; Docker overrides to 'database' via compose)
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres_admin_dev
DB_PASS=dev_password
DB_NAME=budgetgenius_dev
# DB_URL is kept in the root example for external tooling; the API reads DB_*.

# Server
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:3001
PUBLIC_API_URL=http://localhost:5000
COOKIE_DOMAIN=

# JWT (REQUIRED — app won't start without it)
JWT_SECRET=<generate-with-openssl-rand-hex-32>

# Password recovery email (Resend)
# Required for the API to boot; the sandbox sender only reaches the account owner.
RESEND_API_KEY=re_xxxxxxxxx
MAIL_FROM="My Kinyuu <no-reply@alkiory.com>"
MAILER_COUNTER_MILESTONE=

# Redis (localhost for local dev; Docker overrides to 'redis' via compose)
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_URL=redis://localhost:6379

# OAuth (optional)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Firebase (optional)
FIREBASE_PROJECT_ID=
FIREBASE_PRIVATE_KEY=
FIREBASE_CLIENT_EMAIL=
FIREBASE_API_KEY=
FIREBASE_AUTH_DOMAIN=

# Finny. Provider keys live in the backoffice; these are the fallback endpoint
# and the secret used to encrypt the stored keys.
PROVIDER_KEYS_SECRET=
OPENAI_BASE_URL=

# Superadmin backoffice (empty = skip the operator account)
SUPERADMIN_EMAIL=
SUPERADMIN_PASSWORD=
UPLOAD_DIR=
```

> **Note:** When running the backend inside Docker (`docker compose`), `DB_HOST`, `REDIS_HOST`, and `REDIS_URL` are automatically overridden to Docker service names (`database`, `redis`, `redis://redis:6379`) via `docker-compose.dev.yml`. The `.env.development` file always keeps `localhost` values for local `pnpm dev` usage.

### Frontend (`apps/webClient/.env.development`)

```env
# Mode A (pnpm dev): the API listens on 5000. Docker/Mode B publishes it on 3000.
VITE_API_URL=http://localhost:5000/api

# Google web client id (needed by the native Android flow)
VITE_GOOGLE_WEB_CLIENT_ID=

# Astro landing on its own port in local dev; empty in the assembled deploy
VITE_LANDING_URL=http://localhost:4321
VITE_PUBLIC_SITE_URL=

# Set true only for the Capacitor/APK build
VITE_CAPACITOR=false
VITE_APP_VERSION=

# Firebase (optional for Analytics)
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=
```

> **Analytics measurement ID.** The web build reads
> `VITE_FIREBASE_MEASUREMENT_ID`; the GitHub workflows fall back to the existing
> `FIREBASE_MEASUREMENT_ID` repository secret. If neither is set,
> `firebaseConfig.ts` leaves Analytics off and logs a warning instead of
> silently dropping events.
>
> With Analytics enabled, the SPA sends one `page_view` per screen after the
> full cookie consent. Paths are normalized to route patterns, so invitation
> codes, user ids and auth tokens are not sent.

### Complete Reference

See `.env.example` files in each app directory for the full list of available variables:
- [`apps/api/.env.example`](apps/api/.env.example)
- [`apps/webClient/.env.example`](apps/webClient/.env.example)
- [`apps/landing/.env.example`](apps/landing/.env.example)

---

## 🛡️ Superadmin backoffice

The app has an operator surface for running the product itself — not for
browsing accounts. It is gated by the `superadmin` role (`user` and `admin`
are both rejected by the API).

**Operator account.** Set `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD`; on boot
the seeder creates that account, or promotes an existing one whose password
matches `SUPERADMIN_PASSWORD` — the only proof of mailbox ownership available
without a provider. A Google account has no local password, so boot leaves it
alone and the role is granted on its next Google sign-in, where the provider
verifies the mailbox; that same session is issued with the role (the JWT
carries it), and every other superadmin is demoted in the same step, so a
handover leaves exactly one operator. Password logins never grant the role:
signup does not verify the address, so a password registered at that address
before the operator's first Google sign-in is deleted (and its refresh token
revoked) in the same step — the earlier registrant loses the credential instead
of sharing the account the provider just proved. The profile endpoint only edits name and
surname, so `role`, `email` and `authProvider` are not client-controlled. The
backoffice guard and the catalogue resolve the role from the database, and the
guard also requires the account address to be the configured one, so a demoted
account loses access immediately instead of keeping it until its token expires
— and a leftover `superadmin` row cannot use the backoffice even if the cleanup
failed. `/auth/refresh` re-reads the role too (the claim is only a snapshot
from sign-in time), and a demotion revokes the demoted account's refresh token,
so rotation cannot mint a `superadmin` access token for an account the row no
longer backs. Passwords are changed through `PUT /user/password` with the current
password, which revokes the stored refresh token **and** bumps the account's
session epoch: access tokens carry the epoch they were signed with,
`JwtStrategy` compares it with the stored counter, so every token already
issued — this device's included — stops working and each device signs in again
with the new password. The emailed reset revokes and bumps the same way, since
a reset is what you use when the account may be compromised; a wrong current
password answers 400 (a 401 would be read by the SPA as an expired session)
and counts against a per-account bucket of 5 attempts / 15 minutes, because the
global throttle keys on the client-chosen `X-Device-Id`. Rotation reads the
epoch *before* validating the stored refresh token, so a change racing a
refresh cannot mint a token that outlives it. `PUT /user/:id` only accepts name and
surname. In development a local fallback is used (`superadmin@admin.com` /
`#Password123`). Nothing is seeded when `SUPERADMIN_EMAIL` is empty.

**Schema.** The backoffice tables (`app_modules`, `app_api_keys`,
`app_notifications`) are created by migration `1800000000015`; migration
`1800000000016` stores the announcement windows as `timestamptz` so
"publish now" is timezone-safe:

```bash
pnpm --filter api migration:run
```

**Routes** (all `GET/POST/PUT/DELETE /api/superadmin/*`, JWT + role guard):

| Route | Purpose |
|---|---|
| `/superadmin/overview` | Aggregate usage: users, transactions, data volumes, 6-month activity |
| `/superadmin/modules` | Product module inventory (status, version, core flag) |
| `/superadmin/api-keys` | Issue keys (secret shown once, only its SHA-256 hash is stored), revoke, delete |
| `/superadmin/provider-keys` | Finny provider keys: create, reveal, reorder, disable, delete; used with failover |
| `/superadmin/notifications` | Announcements with level, audience, publish and expiry |

**In the app.** The sidebar shows a *Backoffice* entry for a superadmin at
`/app/superadmin`; the same role check protects the route client-side, but the
API is the real boundary.

### What each backoffice area actually does

- **Módulos** is the product catalogue. A row is `key` (stable machine id),
  `name`, `kind` (`module` = whole feature, `component` = reusable UI piece,
  `integration` = external service), `category`, `status`, `version` and
  `isCore` (cannot be disabled or deleted). Active and beta rows are served by
  `GET /api/modules` and shown to every user under **Módulos** in the sidebar;
  disabling a row removes it from that page on the next sync, and beta entries
  carry a badge. `isCore` blocks disabling/deleting on the write side.
- **API keys** issues machine credentials (`bg_live_…`). Only the SHA-256 hash
  is stored, so the secret is shown once. These are for machine clients, not
  Finny, and are not validated by any endpoint yet — they are the registry for
  future machine-to-machine access.
- **Claves de Finny** (inside the API keys tab) stores the provider
  credentials the assistant uses. They are sealed with AES-256-GCM at rest and
  the superadmin can reveal them again. Enabled keys are tried in `priority`
  order: when one is rejected, rate-limited or unreachable, the API records
  `lastError` on that row and retries with the next key. That table is the
  only source of credentials — the server environment is no longer read — so
  rotating a key never needs a deploy.
- **Avisos** publishes announcements to users. Leaving the schedule empty saves
  a draft; setting a date publishes it with that `publishedAt`, and the app
  reveals it on the first poll after that moment (no cron). `expiresAt` retires
  it automatically. Levels are presentational: `info` (neutral), `success`
  (positive/confirmation), `warning` (attention, app still healthy) and
  `critical` (something is broken or urgent). Audience filters by plan
  (`all`, `free`, `premium`).

### Finny's provider key

`FINNY_INVALID_KEY` means every configured credential was rejected by the
model provider. Keys are managed in **Backoffice → API keys → Claves de
Finny**, so rotating or adding contingency does not require a server change:

1. Add the new provider key with a label and a priority (lower runs first).
2. Pick its provider, base URL and model. Any OpenAI-compatible API works
   (OpenAI, OpenRouter, Groq, DeepSeek, a local gateway…): each row stores its
   own `baseUrl` and `model`, and the API builds an SDK client per endpoint.
   The form starts both fields empty and nothing is prefilled with OpenAI's
   values, so a key pasted for OpenRouter cannot silently keep calling OpenAI.
   Leaving the URL empty inherits the deployment endpoint; leaving the model
   empty then uses `gpt-4o-mini`. A row with its own URL must name that
   provider's model (for example `openai/gpt-4o-mini` on OpenRouter), because
   OpenAI's default is meaningless there; the API rejects the pair otherwise.
   The URL must be `https://` unless it points to a local or private host, and
   it cannot carry a query or fragment: the SDK appends `/chat/completions`.
3. Optionally disable the old one; the next prompt already uses the new list.
4. The list shows the last provider error per key, which is what `FINNY_INVALID_KEY`
   was reporting.

Selection happens on every prompt, in `AiService.resolveKeys()`: active
backoffice rows ordered by `priority` then `createdAt`. Each candidate is tried
in turn and the first answer wins; a rejection or provider failure records
`lastFailedAt`/`lastError` on the row and moves on inside the same request —
there is no cron and no separate rotation job. A success clears that failure,
so a key that recovers returns to the front of the chain by itself.

Expiry cannot be predicted: an API key carries no expiry date the API can read,
so an expiring key is only noticed when the provider starts rejecting it, and
the next key answers that same prompt. A key that failed stays out of the
healthy set for 15 minutes, which is what keeps Finny visibly asleep until a
different key answers.

`GET /api/ai/status` reports the resolved chain without calling the provider:
`{ available, reason, activeKeys, firstKey }`, where `reason` is
`FINNY_NOT_CONFIGURED`, `FINNY_INVALID_KEY` (every failure was an auth
rejection) or `FINNY_PROVIDER_ERROR`. The Finny rail reads it on open, so the
launcher shows Finny asleep (closed eyes, pink glow) instead of waiting for a
failed prompt, and the API keys tab shows the same snapshot above the list.

The key is stored encrypted with `PROVIDER_KEYS_SECRET` (falling back to
`JWT_SECRET`). If that secret is rotated, existing rows become undecryptable
and must be re-entered. With no active key in the backoffice, Finny reports
`FINNY_NOT_CONFIGURED`; `AGENT_API_KEY` in the API environment is ignored by
the assistant. No other endpoint builds an OpenAI client: `/reports/insights`
returns database metrics, and Finny is the only caller of a model provider.

A key is only ever sent to the endpoint of its own row. Putting an OpenRouter
key in a row still pointing at `api.openai.com` gets it rejected with
`FINNY_INVALID_KEY`: set that row's base URL to the provider's
(`https://openrouter.ai/api/v1`) and its model to the provider's slug
(`openai/gpt-4o-mini`). OpenRouter's `HTTP-Referer`/`X-Title` headers are
optional attribution and are not needed. A key row without its own endpoint
inherits the deployment's `OPENAI_BASE_URL` when one is set (the value the SDK
used to read on its own) and falls back to OpenAI otherwise; saving provider
settings in the row pins that endpoint for the row.

### Cross-device sync and announcements

- `GET /api/modules` returns the active/beta catalogue (modules, components,
  integrations) rendered on the app's **Módulos** page.
- `GET /api/sync/revision` returns a small revision string derived from the
  user's transactions, budgets, categories, settings, modules and live announcements.
  The SPA and the APK poll it (15 s, paused in background), and when it changes
  they invalidate the dashboard/report queries. That is what makes a
  transaction created on the phone appear on the desktop without a refresh.
- `GET /api/notifications` returns the live announcements for the signed-in
  user (audience + publish/expiry window). The app renders the newest one as a
dismissible banner.

Sessions last **7 days**: the access token, the refresh token and the cookie
max-age all use `7d`, so returning after more than an hour no longer forces a
re-login.

The overview's **Transacciones por mes** panel is the global count of ledger
rows per month for the last six months, scaled against the busiest month; the
`/superadmin/overview` response also exposes `activity[].amount` (sum of the
month's amounts) for future reporting. The module card breaks its count down by
kind instead of counting components as modules.

## 🌐 Web Surfaces & Password Recovery

Since 1.10 the web deploy is a **single tree with two surfaces**:

| Path | Served by | Notes |
|---|---|---|
| `/`, `/es/` | Astro landing (`apps/landing`) | Static HTML, no client framework |
| `/app/**` | React SPA (`apps/webClient`) | Built with `base: '/app/'`; deep links rewrite to `/app/index.html` |
| `/auth/**` | React SPA | Reset links point here, so they survive the split |
| `/privacy-policy`, `/terms-and-conditions`, `/cookie-policy` (and `/es/**`) | Astro landing | Static pages; exact rewrites to their own `index.html` |
| `/contact-sales` | React SPA | Rewritten to `/app/index.html` |
| `/changelog`, `/es/changelog` | Astro landing | Static; exact rewrite to `changelog/index.html` |

Commands:

```bash
pnpm --filter landing dev     # Astro on :4321
pnpm --filter frontend-web dev # SPA on :5173 (base "/" locally)
pnpm build:web                 # landing + SPA → dist/ (landing at /, SPA at /app/)
```

`pnpm dev` (Turbo) starts both. `firebase.json` and
`apps/webClient/nginx.conf` carry the same rewrite map; the Capacitor build
still uses `base: './'` and is not assembled into `dist/`.

### Password recovery with Resend

The reset flow is `POST /auth/forgot-password` → token (1 h TTL) → email with
`${FRONTEND_URL}/auth/reset-password?token=…` → `POST /auth/reset-password`.
Delivery goes through `ResendMailerService` ([Resend Node SDK docs](https://resend.com/docs/send-with-nodejs)):

1. **Verify a domain** at <https://resend.com/domains> (add the DKIM/SPF DNS
   records Resend shows). Without a verified domain, Resend only accepts
   `onboarding@resend.dev`.
2. **Create an API key** at <https://resend.com/api-keys> with *Sending access*
   and set `RESEND_API_KEY` in `apps/api/.env.*`.
3. **Set `MAIL_FROM`** to a sender on the verified domain, e.g.
   `MAIL_FROM="My Kinyuu <no-reply@alkiory.com>"`. The DNS record status and
   the transactional template API are documented in [docs/emails.md](docs/emails.md).
4. Keep `FRONTEND_URL` pointing at the origin users open (comma-separated
   origins are accepted; the first one builds the link).

> ⚠️ **Sandbox sender limitation:** mail sent from `onboarding@resend.dev` is
> delivered **only to the Resend account owner's own address**. Real users
> cannot receive a reset link until step 1 is done. The mailer logs a loud
> warning (error level in production) when it boots with a `@resend.dev`
> sender, and refuses to start at all without `RESEND_API_KEY`.

---

## 📚 API Documentation

When the backend is running, Swagger API documentation is available at:

- **Development (Mode A):** http://localhost:5000/docs
- **Docker (Mode B):** http://localhost:3000/docs (host `3000` → container `5000`)
- **Production:** not served. Since v1.10.0 `SwaggerModule` is registered only when `NODE_ENV !== 'production'`, so `/api/docs` returns 404 on the deployed API.

### Dashboard period and report scope

`GET /api/dashboard/overview` and `GET /api/dashboard/expense-breakdown`
accept optional `start` and `end` date-only parameters (`YYYY-MM-DD`, both
inclusive). Send both or neither: a partial, malformed or inverted range returns
`400`, never a server error. Without parameters, both endpoints use the current
calendar month in the user's profile timezone, and the frontend labels the
period as a month and year.

The dashboard default month and the historical range in **Reports** use the same
data scope: the caller's transactions plus the transactions relatives chose to
share, converted from each owner's profile currency into the reader's currency.
Private family rows stay out, and savings-goal deposits remain transfers rather
than expenses. This is why the accumulated balance in Reports agrees with the
figures the dashboard used to show.

---

## 📚 More Documentation

| Document | What it answers |
|---|---|
| [`knowledge.md`](knowledge.md) | The engineering guide: architecture, invariants and the traps that have already bitten this codebase |
| [`docs/arquitectura.md`](docs/arquitectura.md) | Services, deployment, auth, email and AI flows |
| [`docs/base-de-datos.md`](docs/base-de-datos.md) | ER model, table catalog and data rules |
| [`docs/offline-queue.md`](docs/offline-queue.md) | The queue model: identity, order, retries, and why a queued write cannot land in another account |
| [`docs/changelog.md`](docs/changelog.md) | Every release, with the reason behind the change |
| [`docs/auditoria-documentacion-2026-12-07.md`](docs/auditoria-documentacion-2026-12-07.md) | The documentation audit behind this pass |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Branches, environment, checks and PR flow |
| [`docs/rpi/`](docs/rpi/README.md) | The Research → Plan → Implement process this repository uses |
| [`DESIGN.md`](DESIGN.md) | Tokens, type scale and component patterns for the UI |
| [`apps/api/README.md`](apps/api/README.md) · [`apps/webClient/README.md`](apps/webClient/README.md) · [`apps/mobile/README.md`](apps/mobile/README.md) | Per-app setup, scripts and gotchas |

---

## 🤝 Contributing

### Development Process

1. All non-trivial changes follow the [RPI Framework](#-rpi-development-framework)
2. Create a feature branch from `develop`
3. Implement changes with quality gates (Build → Lint → Test)
4. Submit a PR to `develop`
5. Use the [Pull Request Template](.github/workflows/PULL_REQUEST_TEMPLATE.md)

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the full branch model, local setup and review checklist.

### Code Conventions

- **Imports:** Use path aliases (`@domain/`, `@application/`, etc.) — never relative paths
- **Architecture:** Respect layer boundaries — Domain never imports from outer layers
- **Naming:** kebab-case files, PascalCase classes, camelCase variables
- **Database:** All tables under `bg_public` schema; always create migrations for schema changes

### For AI Agents

If you're an AI coding agent working on this project, read the comprehensive [`knowledge.md`](knowledge.md) guide first. It provides the complete context needed to navigate and extend this codebase effectively.

---

## 📄 License

This project is proprietary and unlicensed. All rights reserved.

---

<p align="center">
  <strong>BudgetGenius</strong> — Smart money management, powered by AI.<br>
  Built with ❤️ by <a href="https://github.com/Alkiory">Alkiory</a>
</p>
