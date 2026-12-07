# BudgetGenius — AI Model Knowledge Guide

> **Purpose:** This document provides a comprehensive, structured understanding of the BudgetGenius codebase to enable AI coding agents (GitHub Copilot, Claude, Cursor, etc.) to effectively navigate, extend, and build upon this repository. It should be read before any development task begins.

---

## 1. Project Identity

**BudgetGenius** (visible product name: **My Kinyuu**) is a full-stack personal finance application. It allows users to track income and expenses, create spending and savings budgets, manage cards and scheduled payments, share selected money with a family group, and receive AI-powered financial insights from Finny.

- **Target Users:** Individuals and households managing their finances.
- **Business Model:** Free launch. `isPremium` exists as a legacy column and defaults to `true`; premium gating is not enforced in the current MVP.
- **Language Support:** English & Spanish (UI, landing and AI assistant).

---

## 2. High-Level Architecture

```
  Visitante / Navegador / APK
              │
   Firebase Hosting (landing /, SPA /app/)
              │  /api
   Nginx Proxy Manager (producción)
              │
   API NestJS 11 (:5000 interno)
     ├── PostgreSQL 15 (bg_public)
     ├── Redis 7.2 (refresh, throttle, caché)
     ├── Resend (correo)
     └── Proveedor OpenAI-compatible (Finny)
```

La vista detallada, incluidos los flujos de correo, auth, IA y los modos locales, está en [`docs/arquitectura.md`](docs/arquitectura.md).

### 2.1 Monorepo Structure

The project is a **pnpm workspace monorepo** orchestrated by **Turbo**:

```
BudgetGenius/
├── apps/
│   ├── api/              # NestJS backend
│   ├── webClient/        # React/Vite SPA
│   ├── landing/          # Astro static landing (EN/ES)
│   └── mobile/           # Capacitor Android wrapper
├── docs/
│   ├── arquitectura.md   # Services and deployment
│   ├── base-de-datos.md  # ER model and table catalog
│   └── rpi/              # RPI Framework (Research, Plan, Implement)
├── scripts/
│   └── bootstrap.sh      # One-command setup script
├── docker-compose.yml     # Base service definitions
├── docker-compose.dev.yml # Development overrides
├── docker-compose.prod.yml# Production stack (self-hosted)
├── turbo.json             # Turbo pipeline configuration
├── pnpm-workspace.yaml   # Workspace definition
└── package.json           # Root workspace scripts
```

### 2.2 Layered Architecture (Both Frontend & Backend)

Both apps follow a **Clean Architecture / Hexagonal** pattern with strict layer separation:

| Layer | Backend (`apps/api/src/`) | Frontend (`apps/webClient/src/`) |
|-------|--------------------------|----------------------------------|
| **Domain** | `domain/` — Entities, repository port interfaces, value objects | `domain/` — Entity types, repository interfaces |
| **Application** | `application/` — Service classes (business logic) | `application/` — Service functions |
| **Infrastructure** | `infrastructure/` — Modules, controllers, strategies, config, middleware | `infrastructure/` — API config, Firebase config, error boundary |
| **Adapters** | `adapters/` — Repository implementations, HTTP controllers, DTOs | `adapters/` — HTTP repository implementations, Redux store, hooks, context |

**Critical rule:** Dependencies point inward. Domain never imports from Application or Infrastructure.

---

## 3. Tech Stack

### Backend (`apps/api`)
| Category | Technology | Version |
|----------|-----------|---------|
| Framework | NestJS | 11.x |
| Language | TypeScript | 5.7 |
| ORM | TypeORM | 0.3.21 |
| Database | PostgreSQL | 15 |
| Cache/Sessions | Redis (ioredis) | 5.5 |
| Auth | Passport.js, JWT, bcryptjs, Firebase Admin | — |
| Rate Limiting | @nestjs/throttler + Redis | 6.4 |
| API Docs | Swagger/OpenAPI (@nestjs/swagger) | 11.x |
| AI | OpenAI-compatible SDK (per-key endpoint/model) | 4.x |
| Logging | Winston + Morgan | — |
| Package Manager | pnpm | 12.23.0 |

### Frontend (`apps/webClient`)
| Category | Technology | Version |
|----------|-----------|---------|
| Framework | React | 19.0 |
| Build Tool | Vite | 6.2 |
| Language | TypeScript | 5.7 |
| Styling | Tailwind CSS | 3.x |
| State Management | Redux Toolkit + React Query (TanStack) | — |
| Routing | React Router | 7.3 |
| Charts | Recharts | 2.x |
| Icons | AnimateIcons (Lucide) | 0.13 |
| Testing | Playwright | 1.51 |
| Auth | Firebase JS SDK | 11.x |

### Infrastructure
| Category | Technology |
|----------|-----------|
| CI/CD | GitHub Actions |
| Containerization | Docker + Docker Compose |
| Hosting (Frontend) | Firebase Hosting |
| Hosting (Backend) | Docker on self-hosted server (`docker-compose.prod.yml`) |
| DB Hosting | PostgreSQL container on the same server (`bg-db-prod`) |
| Monorepo Orchestration | Turbo |

---

## 4. Directory Structure & Layer Conventions

### 4.1 Backend: `apps/api/src/`

```
apps/api/src/
├── main.ts                         # Bootstrap — creates NestJS app
├── app.module.ts                   # Root module — all imports registered
├── app.service.ts                  # Root service
├── app.controller.ts               # Root controller (health, status)
├── data-source.ts                  # TypeORM CLI DataSource config
├── setup-db.ts                     # Database setup helper
├── domain/                         # ——— CORE BUSINESS LAYER ———
│   ├── index.ts
│   ├── auth/
│   │   ├── AuthRepository.ts       # Repository port (interface)
│   │   ├── auth.entity.ts          # Auth-related types
│   │   └── password-reset.entity.ts
│   ├── user/
│   │   ├── user.entity.ts          # User TypeORM entity
│   │   ├── user-settings.entity.ts # UserSettings TypeORM entity
│   │   ├── UserRepository.ts       # Repository port (interface)
│   │   ├── UserAuthProvider.ts
│   │   ├── UserEmail.ts
│   │   └── UserPassword.ts
│   └── dashboard/
│       ├── transaction.entity.ts
│       ├── budget.entity.ts
│       ├── budget-category.entity.ts
│       ├── expense-category.entity.ts
│       ├── goal.entity.ts
│       ├── saving-goal.entity.ts
│       ├── income.entity.ts
│       └── overview.entity.ts
├── application/                    # ——— BUSINESS LOGIC LAYER ———
│   ├── auth/
│   │   ├── auth.service.ts
│   │   └── dto/                    # Data Transfer Objects
│   ├── user/
│   │   ├── user.service.ts
│   │   ├── user-seeder.service.ts
│   │   ├── user-settings.service.ts
│   │   └── dto/
│   ├── ai/
│   │   └── ai.service.ts           # OpenAI "Finny" assistant
│   └── dashboard/
│       └── services/               # Transaction, Budget, Goal, etc.
├── infrastructure/                 # ——— TECHNICAL DETAILS LAYER ———
│   ├── database.module.ts
│   ├── core/core.module.ts         # Core middleware setup
│   ├── middleware/
│   │   └── user-settings.middleware.ts
│   ├── config/
│   │   ├── strategy/jwt.strategy.ts
│   │   ├── cookie.service.ts
│   │   ├── redis.service.ts
│   │   └── throttler-behind-proxy.guard.ts
│   ├── auth/
│   │   ├── google.strategy.ts
│   │   ├── firebase-auth.strategy.ts (middleware)
│   │   └── module/auth.module.ts
│   ├── log/logger.service.ts       # Winston wrapper
│   ├── dashboard/dashboard.module.ts
│   ├── user/user.module.ts
│   ├── user/user-settings.module.ts
│   └── ai/module/ai.module.ts
├── adapters/                       # ——— IMPLEMENTATION LAYER ———
│   ├── app.controller.ts           # Root + Test controllers
│   └── dashboard/
│       ├── http/                   # Controllers (Transaction, Budget, etc.)
│       └── persistence/           # Repository implementations
└── migrations/                     # TypeORM migration files
```

### 4.2 Frontend: `apps/webClient/src/`

```
apps/webClient/src/
├── main.tsx                        # Entry point
├── App.tsx                         # Root component (wraps with ErrorBoundary, Routes, Toaster)
├── index.css                       # Global styles + Tailwind directives
├── domain/                         # ——— CORE BUSINESS LAYER ———
│   ├── auth/
│   │   ├── AuthRepository.ts       # Repository interface
│   │   └── auth.entity.ts
│   ├── user/
│   │   ├── UserRepository.ts
│   │   ├── user.entity.ts
│   │   └── userSettings.ts
│   ├── dashboard/
│   │   ├── dashboard.entity.ts
│   │   ├── dashboard.repository.ts
│   │   └── ... (budgets, goals, etc.)
│   └── index.ts
├── application/                    # ——— BUSINESS LOGIC LAYER ———
│   ├── auth/auth.service.ts
│   └── user/user.service.ts
├── infrastructure/                 # ——— TECHNICAL DETAILS LAYER ———
│   ├── api.config.ts               # Axios instance
│   ├── firebaseConfig.ts
│   ├── errorBoundary.tsx
│   ├── request-queue.ts
│   └── toast.config.tsx
├── adapters/                       # ——— IMPLEMENTATION LAYER ———
│   ├── http/                       # Repository implementations (budget, transaction, etc.)
│   ├── store/rootStore.ts          # Redux store
│   ├── hooks/                      # Custom hooks (useMobile, themeContext, etc.)
│   ├── storage/cookie.util.ts
│   └── query/                      # React Query hooks
├── presentation/                   # ——— UI LAYER ———
│   ├── utils/
│   │   ├── routes.ts               # Route names + paths enums
│   │   ├── color.ts
│   │   ├── currencyService.ts
│   │   ├── localeInspector.ts
│   │   └── toast.tsx
│   ├── routes/
│   │   ├── route-config.tsx        # All route definitions
│   │   ├── protected-route.tsx     # Auth guard
│   │   └── premium-pages.tsx       # Premium feature guard
│   ├── layouts/
│   │   ├── landing.tsx             # Public landing layout
│   │   ├── auth.tsx                # Auth pages layout
│   │   └── main.tsx                # Dashboard layout (sidebar + header)
│   ├── pages/
│   │   ├── cta.tsx                 # Homepage/landing
│   │   ├── auth/                   # Login, Signup, Forgot/Reset Password
│   │   ├── dashboard/              # Dashboard, Transactions, Budgets, Goals, etc.
│   │   ├── upgrade/                # Premium upgrade page
│   │   ├── contact/                # Privacy, Terms, Contact Sales
│   │   ├── demo/                   # How It Works
│   │   └── user/                   # Profile, User List
│   └── components/
│       ├── ui/                     # Reusable UI primitives (Button, Card, Input, Modal, etc.)
│       ├── dashboard/              # Dashboard-specific (sidebar, header, main-content)
│       ├── profile/                # Profile-specific components
│       └── logo.tsx, loader.tsx, etc.
└── tests/                          # Playwright E2E tests
```

### 4.3 Import Aliases (tsconfig paths)

**Backend (`apps/api/tsconfig.json`):**
```
@domain/*       → src/domain/*
@application/*  → src/application/*
@infrastructure/* → src/infrastructure/*
@adapters/*     → src/adapters/*
```

**Frontend (`apps/webClient/vite.config.ts`):**
```
@domain/*       → src/domain/*
@application/*  → src/application/*
@infrastructure/* → src/infrastructure/*
@adapters/*     → src/adapters/*
@presentation/* → src/presentation/*
```

> **Always use these aliases** in imports. Never use relative paths like `../../domain/...`.

---

## 5. Domain Model

### 5.1 Entity Relationship Diagram

```
User (1) ──────< Transaction (N)
User (1) ──────< Budget (N) ──────< BudgetCategory (N)
User (1) ──────< Goal (N)
User (1) ──────< SavingGoal (N)
User (1) ──────< Income (N)
User (1) ──────< Overview (N)       # Monthly snapshots
User (1) ──────< ExpenseCategory (N)
User (1) ──────< UserSettings (N)
                   # note ①
```

> **Note ①:** UserSettings is `@ManyToOne` on User with no `OneToMany` inverse declared on the User entity — it exists in the database schema but is not navigable from User via TypeORM relations.

### 5.2 Entity Details

| Entity | Table | Key Fields | Notes |
|--------|-------|-----------|-------|
| **User** | `users` | id, name, surname, email, password (nullable), authProvider ('email'\|'google'), role, isPremium, refreshToken | bcrypt hashing via `@BeforeInsert`/`@BeforeUpdate` hooks. Emails are used as login identifiers. |
| **Transaction** | `transactions` | id, date, description, category, amount, budgetCategoryId, importReceiptId, scheduledPaymentId, isSavingsDeposit, userId FK | Core financial record. `budgetCategoryId` is frozen at write time; savings deposits are transfers, not expenses. |
| **Budget** | `budgets` | id, name, period, startDate, endDate, type, goalKey, totalAllocated, totalSpent, userId FK | One budget has many BudgetCategories (cascade). `type` is `spending` or `savings`; there is no separate goals table. |
| **BudgetCategory** | `budget_categories` | id, name, allocated, manualSpent, spent, budgetId FK | Belongs to a Budget. CASCADE delete from budget. Effective spending is `manualSpent + transactionSpent`. |
| **Card** | `cards` | id, name, type, last4, balance, creditLimit, userId FK | Debit/credit card typed in by the user; no bank connection. |
| **ScheduledPayment** | `scheduled_payments` | id, name, direction, amount, category, frequency, nextDueDate, cardId, userId FK | Recurring income/expense; a paid occurrence can generate a transaction. |
| **GroupMember** | `group_members` | id, groupId FK, userId FK, role, sharesTransactions, sharesBudgets | One family per user; sharing starts off. |
| **Overview** | `overview` | id, balance, income, expenses, period, userId FK | Monthly financial snapshots/aggregates. |
| **ExpenseCategory** | `expense_categories` | id, name, value, userId FK | User-defined expense categorization. |
| **UserSettings** | `user_settings` | id, timezone, currency, locale, userId FK | Per-user localization preferences. |
| **PasswordReset** | `password_reset_tokens` | id, email, token, createdAt | Temporary tokens for password reset flow. |

### 5.3 Database Schema

All tables live under the **`bg_public`** PostgreSQL schema (not `public`). Entity decorators don't explicitly set schema — it's configured at the TypeORM connection level.

---

## 6. Key Patterns & Conventions

### 6.1 Authentication Flow

1. **Email/Password Login:** User sends credentials → `AuthService.login()` validates bcrypt → JWT access token + refresh token (both `7d`) issued → refresh token stored in Redis.
2. **Google OAuth:** Redirect to Google → callback → `GoogleStrategy` → `AuthService.validateOAuthUser()` (transactional upsert) → JWT tokens returned via postMessage to opener window.
3. **Firebase Login:** Frontend sends Firebase ID token → `FirebaseAuthMiddleware` verifies with Firebase Admin SDK → user attached to request.
4. **Token Refresh:** Client sends refresh token → `AuthService.refreshToken()` validates against Redis → new access token issued.
5. **Token Extraction:** JWT strategy tries cookies first (`accessToken` cookie), then `Authorization: Bearer <token>` header.
6. **Rate Limiting:** 4 requests per 10 seconds per device/client IP, stored in Redis.

### 6.2 Repository Pattern

Every domain aggregate has a **port interface** in `domain/` and an **implementation** in `adapters/`.

**Backend example:**
```typescript
// domain/auth/AuthRepository.ts — interface
export interface AuthRepository {
  findByEmail(email: string): Promise<User | null>;
  // ...
}

// adapters/auth/persistence/auth.repository.ts — implementation
@Injectable()
export class AuthRepositoryImpl implements AuthRepository { ... }
```

**Frontend example:**
```typescript
// domain/dashboard/budgets/budget.repository.ts — interface
export interface BudgetRepository {
  getAll(): Promise<Budget[]>;
  // ...
}

// adapters/http/budget.repository.ts — implementation using axios
export const HttpBudgetRepository: BudgetRepository = { ... }
```

### 6.3 Controller → Service → Repository Flow

```
HTTP Request → Controller (adapters/dashboard/http/*.controller.ts)
            → Service (application/dashboard/services/*.service.ts)
            → Repository (adapters/dashboard/persistence/*.repository.ts)
            → TypeORM Entity → PostgreSQL
```

Controllers handle HTTP concerns (validation, status codes). Services handle business logic. Repositories handle data access.

### 6.4 Naming Conventions

- **Files:** kebab-case (`transaction.service.ts`, `saving-goal.entity.ts`)
- **Classes/Interfaces:** PascalCase (`TransactionService`, `AuthRepository`)
- **Variables/Functions:** camelCase (`findByEmail`, `userId`)
- **Constants:** UPPER_SNAKE_CASE for environment-related only
- **Enums:** PascalCase (`RoutePaths`, `UserRole`)
- **Database tables:** snake_case (configured via TypeORM defaults)
- **Database columns:** camelCase in entities, snake_case in database (via `name` option in `@Column`)

### 6.5 Import Organization

Imports are grouped in this order (separated by blank lines):
1. Third-party libraries
2. NestJS-specific modules
3. Project internal modules (using aliases)

### 6.6 Module Registration Pattern (Backend)

All modules are registered in `app.module.ts`. New features follow this pattern:
1. Create entity in `domain/`
2. Add to TypeORM `forFeature()` in the module
3. Create repository port interface
4. Create repository implementation
5. Create service in `application/`
6. Create controller in `adapters/`
7. Register all in the module's `providers` and `controllers`
8. Import the module in `app.module.ts`

### 6.7 Route Registration Pattern (Frontend)

All routes use the `RoutePaths` enum from `presentation/utils/routes.ts`. New routes:
1. Add path to `RoutePaths` enum
2. Add route definition to `route-config.tsx`
3. Place under `ProtectedRoute` for authenticated, `PremiumRoute` for premium

### 6.8 Redux Selector + Router Guard Pitfalls (read before touching any `useSelector` or guarded `<Route>`)

Two production-blocking pitfalls surfaced during the Android APK dev audit, 2026-06. Both are subtle enough that lint cannot catch them; codification here is the only line of defense.

#### 6.8.1 react-redux combined-slice `useSelector` trap

**The bug class.** React-Redux v9 (`useSelector`) is backed by React 19's
`useSyncExternalStore`, which compares the selector's current result to the
previous one via `Object.is`. If the selector returns a fresh reference on
every call (a new object, array, or anything `!==` the prior value),
React's "getSnapshot should be cached" guard fires and the component falls
into a render loop (or renders nothing under StrictMode). This bug bit us
in `apps/webClient/src/presentation/routes/protected-route.tsx` on 2026-06
after a rewrite that combined three auth slice fields into one selector —
production symptom was that `/app/*` routes simply stopped painting on
hard refresh.

**Rule of thumb.** When you need more than one field from the same slice,
default to one leaf selector per field. Only fall back to a single object
select when you genuinely cannot split it, and in that case pass
`shallowEqual` as the second argument to `useSelector`.

```tsx
// ❌ WRONG — returns a fresh object every render; trips StrictMode.
const { isAuthenticated, user, authReady } = useSelector(
  (state: RootState) => state.auth,
);

// ❌ WRONG — inline object literal; same "new ref every render" failure.
const view = useSelector((state: RootState) => ({
  user: state.auth.user,
  locale: state.userSettings.settings.locale,
}));

// ✅ RIGHT — three leaf selectors; each is `===`-stable until its own
// field mutates, so unrelated dispatches don't trigger re-renders.
const isAuthenticated = useSelector(
  (state: RootState) => state.auth.isAuthenticated,
);
const user = useSelector((state: RootState) => state.auth.user);
const authReady = useSelector((state: RootState) => state.auth.authReady);

// ✅ ALSO RIGHT — when grouping > ~3 fields is unavoidable, opt in to
// shallow comparison so a value-equality update triggers re-render.
import { shallowEqual, useSelector } from "react-redux";
const view = useSelector(
  (state: RootState) => ({
    user: state.auth.user,
    locale: state.userSettings.settings.locale,
    currency: state.userSettings.settings.currency,
  }),
  shallowEqual,
);
```

**What is *not* a bug.** Whole-slice selectors like
`useSelector((state) => state.userSettings)` followed by a destructure
(`const { settings } = userSetting`) are safe in this codebase because
Redux Toolkit uses Immer, which preserves a slice's reference until a
mutation actually touches that path. The ~15 call sites in
`apps/webClient/src/presentation/components/**` that read
`userSettings` and pull out `.settings` (then `.currency`, `.locale`,
etc.) follow this pattern and are fine — they re-render only when
something inside that slice genuinely changes.

**Lint hook (TODO).** There is no ESLint rule yet that flags inline
object literals inside `useSelector`. Adding `react-redux/no-new-object-selectors`
(or a hand-rolled `no-restricted-syntax` AST rule) would catch this in CI
before it ships — see the open follow-up.

#### 6.8.2 React Router self-redirect in guarded `<Route>` subtrees (Android APK audit, 2026-06)

**The bug class.** When a `<Route element={Guard}>` component contains BOTH a `<Navigate>` redirect predicate AND the `<Route>` that matches the redirect target, React Router aborts the self-redirect after a small threshold and leaves the DOM empty. No console error, no Suspense fallback, no ErrorBoundary trigger — just an empty `#root`. Production symptom: `/app/onboarding` rendered a completely blank page in the Capacitor Android dev environment, with the React tree refusing to mount at all.

The trap, in the original combined-guard shape (deleted in this fix):

```tsx
// ❌ WRONG — `/app/onboarding` lives INSIDE the same guard that
// redirects to it. A fresh user hitting any /app/* route triggers
// an infinite <Navigate> to self → DOM emptied silently.
<Route path={RoutePaths.App} element={<ProtectedRoute />}>
  <Route
    path={RoutePaths.Onboarding}
    element={<OnboardingPage />}
  />
  <Route path={RoutePaths.Dashboard} element={<DashboardPage />} />
  ...
</Route>

// ProtectedRoute (deleted) internally:
//   if (settings?.hasCompletedOnboarding === false)
//     return <Navigate to={RoutePaths.Onboarding} replace />;
```

Trace of the loop, for `settings.hasCompletedOnboarding === false`:

1. User navigates to `/app/dashboard`.
2. `<Route element={<ProtectedRoute />}>` mounts. Predicate fires `=== false` → `<Navigate to="/app/onboarding" replace />`.
3. Router matches `/app/onboarding` which is INSIDE the same `<Route element={<ProtectedRoute />}>`. The guard re-mounts.
4. Same `=== false` predicate fires again → `<Navigate to="/app/onboarding" replace />`.
5. After ~3 loops, React Router aborts the cycle. `#root` stays empty.

**The rule.** Any guard that can `<Navigate>` to a target path MUST NOT also be the layout element for that target's `<Route>`. Split into two guards: an outer `AuthGuard` that owns the parent layout, and an inner **sibling** `OnboardingGuard` that EXCLUDES the target path so the wizard itself never re-enters the freshness check.

```tsx
// ✅ RIGHT — `/app/onboarding` is a direct SIBLING of the
// OnboardingGuard layout route, NOT a child. Same `=== false`
// predicate never re-evaluates against itself → no loop.
// AuthGuard owns auth; OnboardingGuard owns freshness; both
// render an <Outlet /> (or a layout component that owns its own
// internal <Outlet />) so matched child routes still mount.
<Route path={RoutePaths.App} element={<AuthGuard />}>
  {/* Direct sibling — NO OnboardingGuard around this one. */}
  <Route
    path={RoutePaths.Onboarding}
    loader={LoadingPage}
    element={<OnboardingPage />}
  />
  {/* Layout-level guard for every other /app/* route. */}
  <Route element={<OnboardingGuard />}>
    <Route path={RoutePaths.Dashboard} element={<DashboardPage />} />
    ...
  </Route>
</Route>
```

**Three pre-merge questions.** If you can answer YES to any of these before shipping a route refactor, you're at risk of re-introducing the loop:

1. Does the top-level `<Route element={...}>` of a guarded path ALSO wrap the `<Route>` for the redirect target?
2. Does the redirect predicate (e.g. `!== true` / `=== false`) re-fire on the same dataset the second time the guard evaluates?
3. Does the target page's URL equal the redirect source (e.g. both are `/app/onboarding`)?

If YES to any — split the guard. The rule generalizes beyond onboarding: any "freshness" or "first-run" gate with a redirect-to-wizard path is at risk. Other guards in this codebase (e.g. `premium-pages.tsx`) should be re-audited against this rule on next touch.

**Defense-in-depth invariants preserved by both new guards** (do not regress on future refactors):

- **§6.8.1 invariant.** Each guard uses three leaf `useSelector` calls (one per field) for the auth slice. Do NOT collapse them into a single object selector — that re-introduces the §6.8.1 trap.
- **Original `&&` predicate preserved.** `AuthGuard` keeps `if (!isAuthenticated && !user)` — the same condition the original combined `ProtectedRoute` used. Changing it to `||` would alter the half-warmed state semantics.
- **No `<MainLayout>` children prop.** `OnboardingGuard` returns `<MainLayout />` directly because `MainLayout` owns its own internal `<Outlet />` and ignores the children prop. Wrapping `<MainLayout><Outlet /></MainLayout>` creates a dead React element with no rendered children.
- **Gate predicate calibration.** OnboardingGuard's settings check uses `!== true` (positive-confirmation) paired with the wizard's own symmetric inverse `=== true` bounce-back to `/app/dashboard`. See §6.8.3 below for the strict-positive-vs-strict-negative tradeoff.

**Files in this fix (delete-and-create pattern, not in-place edit):**

- DELETED `apps/webClient/src/presentation/routes/protected-route.tsx` — combined auth + onboarding gate; the source of the loop.
- DELETED `apps/webClient/src/presentation/routes/OnboardingRoute.tsx` — lazy wrapper, made obsolete once `OnboardingPage` became lazy directly.
- NEW `apps/webClient/src/presentation/routes/auth-guard.tsx` — auth-only, three leaf `useSelector`s, renders `<Outlet />`.
- NEW `apps/webClient/src/presentation/routes/onboarding-guard.tsx` — settings + `=== false` redirect, renders `<MainLayout />`.
- MODIFIED `apps/webClient/src/presentation/routes/route-config.tsx` — `<Route path={RoutePaths.App} element={<AuthGuard />}>` parent; `/app/onboarding` direct sibling; rest under `<Route element={<OnboardingGuard />}>`.
- NARRATIVE CLEANUP in `apps/webClient/src/adapters/slices/user-settings/settingsSlice.ts` — swapped the `protected-route.tsx` reference for `OnboardingGuard` in the comment explaining the `hasCompletedOnboarding: false` default.

**Lint hook (TODO).** No static rule yet catches a `<Route element={Guard}>` whose guard redirects to a `<Route>` inside its own subtree. A custom ESLint rule walking React Router's JSX tree (resolve the `Route element` prop chain into a redirect-predicate AST map; flag any guard component whose return is `<Navigate to={x}>` where `x` is matched by a `<Route>` in the same parent) would catch this in CI. See the open follow-up.

#### 6.8.3 Strict-negative vs strict-positive gate predicates — the v1.7.0 fresh-user regression (must read before editing any `<Navigate>` predicate on a freshness gate)

**The bug class.** A predicate that checks a SINGLE negative state (`x === false`) silently fails-open when the data source returns `undefined` or `null` (transient fetch failure, cache miss, in-flight race). The user bypasses the gate. Conversely, a predicate that checks a SINGLE positive state (`x !== true`) silently fails-open only in the much rarer scenario where the source returns a wrong, truthy-but-not-actual value (e.g., a previous user's stale cache entry).

The v1.7.0 production regression — fresh Capacitor APK users landing on `/app/dashboard` instead of `/app/onboarding` — came from the strict-negative side of this tradeoff. The fix is **strict-positive on the gate, strict-positive on the symmetric inverse check, paired together**. Neither half works alone.

```tsx
// ❌ WRONG — strict-negative gate. `undefined === false` is false,
// so transient fetch failures / cache misses pass through and the
// fresh user lands on /app/dashboard silently.
const OnboardingGuard = () => {
  const { data: settings, isLoading } = useGetSettings();
  if (isLoading) return <LoadingPage />;
  if (settings?.hasCompletedOnboarding === false) {
    return <Navigate to={APP_PATHS.onboarding} replace />;
  }
  // undefined-or-null slips past the strict-negative gate → dashboard.
  return <MainLayout />;
};

// ❌ ALSO WRONG — truthy (not strict) inverse check. The wizard
// bounces `hasCompletedOnboarding === true` users back to dashboard,
// but a finished user with a transient /user-settings failure
// sees the wizard for 1 frame and on the next "Submit" their
// timezone/currency/locale get overwritten by detected defaults.
const OnboardingPage = () => {
  const { data: settings, isLoading } = useGetSettings();
  if (!isLoading && settings?.hasCompletedOnboarding) {
    return <Navigate to={APP_PATHS.dashboard} replace />;
  }
  ...
};

// ✅ RIGHT — strict-positive on BOTH sides. Fresh user with no
// data → onboarded check fails on BOTH gates → wizard shows.
// Finished user with no data → gate sends them to wizard, wizard's
// own strict-positive bounce-back sends them home in ≤1 render.
// The latency cost is one extra render cycle, never a user-visible
// detour, and the user's saved settings NEVER get overwritten by
// detected defaults because the wizard's bounce-back fires before
// any submit-PATCH.
const OnboardingGuard = () => {
  const { data: settings, isLoading } = useGetSettings();
  if (isLoading) return <LoadingPage />;
  if (settings?.hasCompletedOnboarding !== true) {
    return <Navigate to={APP_PATHS.onboarding} replace />;
  }
  return <MainLayout />;
};

const OnboardingPage = () => {
  const { data: settings, isLoading } = useGetSettings();
  if (!isLoading && settings?.hasCompletedOnboarding === true) {
    return <Navigate to={APP_PATHS.dashboard} replace />;
  }
  ...
};
```

**The dual antipattern in `splash.tsx`.** The cold-start loader had the exact same shape on the splash side:

```tsx
// ❌ WRONG — ternary routed null (transient /user-settings failure)
// to the wrong side. Same doc-comment-vs-code binary inversion
// as the OnboardingGuard fix.
const go = (onboardingComplete: boolean | null) => {
  ...
  target = onboardingComplete === false
    ? `${RoutePaths.App}/${RoutePaths.Onboarding}`
    : `${RoutePaths.App}/${RoutePaths.Dashboard}`;
  navigate(target, { replace: true });
};
```

The fix is to ask the **positive** question — "is onboarding DEFINITIVELY complete?" — and default to the wizard on any non-confirmed state. The wizard's symmetric inverse check (§6.8.3 above) sends finished users back to the dashboard in the same ≤1 render cycle.

```tsx
// ✅ RIGHT — positive-confirmation literal.
target = onboardingComplete === true
  ? `${RoutePaths.App}/${RoutePaths.Dashboard}`
  : `${RoutePaths.App}/${RoutePaths.Onboarding}`;
```

**The general rule.** For ANY one-shot onboarding-or-completed gate (onboarding, profile-completion, KYC step, beta-cohort enrollment, premium-upgrade prompt, etc.):

1. The **gate** uses `!== true` (positive-confirmation). A fresh user with transient failure lands on the wizard, never on the dashboard with hard-coded defaults.
2. The **wizard** uses `=== true` (strict-positive) on its own bounce-back. A finished user with transient failure bounces back to the dashboard in ≤1 render, NEVER overwrites per-user settings.
3. The gate's redirect target MUST NOT re-enter the same gate (see §6.8.2 for the structural rule). Both halves parse independently; together they prevent both directions of the strict-negative antipattern.

**Three pre-merge questions** (additive to §6.8.2's three):

1. Does the gate predicate use `=== false` instead of `!== true`? (Strict-negative antipattern.)
2. Does the wizard's inverse check use truthy match instead of `=== true`? (Strict-positive antipattern's mirror.)
3. Does the optional splash / cold-start ternary route `null` / undefined to the "skip gate" path? (Inverted ternary antipattern.)

If YES to any — flip the predicate, codify the symmetric inverse, add the regression spec. Do NOT reach for `|| short-circuit defaults` tricks; the documented pattern above has been audited end-to-end.

**Lint hook (TODO).** No static rule yet catches a strict-negative (`=== false`) `hasCompletedOnboarding` (or analogous freshness flag) gate paired with anything other than `!== true`. A custom ESLint rule flagging `if (settings?.<field> === false) { return <Navigate… />; }` outside the strictly documented exceptions (none currently exist) would catch this in CI.

**Defense-in-depth invariants preserved by the v1.7.0 fix** (do not regress on future refactors):

- **§6.8.1 invariant unchanged.** Each guard continues to use three leaf `useSelector` calls for the auth slice — not collapsible.
- **§6.8.2 structural invariant unchanged.** `/app/onboarding` remains a direct sibling of `OnboardingGuard` (NEVER a child) so the freshness check never re-enters itself.
- **Strict-positive on BOTH sides of the gate pair.** `OnboardingGuard` checks `!== true`; `OnboardingPage` checks `=== true` on its own bounce-back. Either side flipping back to strict-negative or truthy-match re-introduces the regression.
- **Positive-confirmation splash ternary.** `onboardingComplete === true ? Dashboard : Onboarding` (NOT the previous `=== false ? Onboarding : Dashboard`). Splash's doc-comment matches the code, both saying "default to wizard on non-definitive state".

**Regression spec.** `apps/webClient/tests/onboarding-fresh-user.spec.ts` pins the four-cell truth table (fresh×false → wizard; finished×true → dashboard NO DETOUR; fresh×transient-error → wizard; finished×transient-error → wizard bounces back to dashboard within 1 render). The spec mocks `/user-settings` to either `false`, `true`, or 3× 5xx (exhausting React Query's `retry: 3`); the fourth case additionally mocks the post-retry 200 with `true` so the wizard's symmetric bounce-back has the data it needs. Any future change that flips either predicate or inverts either ternary trips at least one cell of the spec.

**Files in this v1.7.0 fix (delete-and-create / surgical-edit pattern):**

- MODIFIED `apps/webClient/src/presentation/routes/onboarding-guard.tsx` — predicate `=== false` → `!== true`; verbose comment block rewritten.
- MODIFIED `apps/webClient/src/presentation/pages/splash.tsx` — ternary inverted to `=== true ? Dashboard : Onboarding`; comment block rewritten.
- MODIFIED `apps/webClient/src/presentation/pages/onboarding/onboardingPage.tsx` — inverse bounce-back tightened from truthy to strict `=== true` (the symmetric half of the calibration).
- NEW `apps/webClient/tests/onboarding-fresh-user.spec.ts` — four-cell Playwright truth-table regression spec; mocks `/auth/verify`, `/user/profile`, and `/user-settings` (3× 5xx or 200 with `false` / `true`).

#### 6.8.4 The marker contract for `nativegoogle:` producers (must read before adding ANY new `nativegoogle:`-prefixed throw)

**The bug class.** In `v1.7.x`, commit `f3b7b8d` added `isAccountReauthError` + `buildAccountReauthRethrow` to `apps/webClient/src/adapters/auth/native-google-login.strategy.ts:28-30,88-100`. The rethrow uses the substring `nativegoogle:` as a message prefix. The Hybrid dispatcher at the time (an earlier version of `apps/webClient/src/adapters/auth/index.ts`) maintained a **substring-grep fallback ladder** — `if (msg.includes("not implemented") || msg.includes("no credentials available") || msg.includes("nativegoogle"))` → fall back to `WebGoogleLoginStrategy`. **On native, that calls `signInWithRedirect(auth, provider)` and opens Chrome Custom Tab**, stranding the user in a hanging browser tab (no OAuth deep-link intent-filter on `apps/mobile/android/app/src/main/AndroidManifest.xml`). Every producer of an error with the substring `nativegoogle:` was therefore implicitly re-routed to the browser. The matcher was the **third** `nativegoogle:` producer after `web-google-login.strategy.ts:71` and `native-google-login.strategy.ts:128`, and adding it broke the APK login silently.

**The rule.** Two ingredients must be present for a non-recoverable native error (i.e., one that should NOT fall back to the Web SDK on native):

1. **A typed sentinel on the rethrown error**: `(err as Error & { isAccountReauth?: boolean }).isAccountReauth = true` (or a future-named sentinel property — codify under §6.8.5 before introducing one). The Boolean survives `JSON.stringify`-style round-trips that axios + React Query sometimes do for cache key derivation, where an `instanceof` class identity would be dropped.
2. **A pre-check in `HybridGoogleLoginStrategy.login()` BEFORE the substring ladder**: `if (isAccountReauthError(error)) { console.warn(...); throw error; }`. The substring ladder runs ONLY for errors where the sentinel is `undefined` — preserving legitimate fallback semantics for init failures, missing env vars, and `signInWithRedirect` failures.

The native strategy's `buildAccountReauthRethrow` sets the sentinel AFTER preserving the `nativegoogle:` text prefix (the prefix is kept for back-compat with the log greppers and Sentry breadcrumbs documented in `apps/mobile/README.md`).

**Why a substring-grep ladder existed in the first place.** Before the typed sentinel, the only signal a returned Error carried was its `.message`. Substring matching against `"not implemented"` / `"no credentials available"` allowed the dispatcher to recognize the "this plugin is not available here" case and degrade gracefully to the Web SDK sign-in flow. This pattern is fine for soft-availability failures; it is **NOT fine** for hard-non-recoverable failures like a SHA-1 fingerprint misregistration, which the Web SDK cannot fix in any way.

**Three pre-merge questions** (additive to §6.8.2 and §6.8.3):

1. Does the new producer / rethrow set `(err as Error & { isAccountReauth?: boolean }).isAccountReauth = true` (or a future-named sentinel property under §6.8.5)?
2. Does `HybridGoogleLoginStrategy.login()` check the sentinel BEFORE the substring ladder (NOT inside an `else` branch)?
3. If the sentinel is `undefined`, is the substring ladder still active for OTHER `nativegoogle:` producers (init failures at `native-google-login.strategy.ts:128`, signInWithRedirect failures at `web-google-login.strategy.ts:71`)?

If YES to all three — the new producer is safe. If NO to any — split the producer OR add the sentinel pre-check.

**Files in this fix (delete-and-create pattern, NOT in-place edit for the dispatcher):**

- EDITED `apps/webClient/src/adapters/auth/native-google-login.strategy.ts:88-100` — `buildAccountReauthRethrow` now sets `isAccountReauth = true` on the rethrown error after preserving the `nativegoogle:` prefix. Inline comment references §6.8.4.
- NEW `apps/webClient/src/adapters/auth/hybrid-google-login.strategy.ts` — `HybridGoogleLoginStrategy` extracted from module-local in `index.ts:66` into its own file. Class reads `error.isAccountReauth === true` FIRST; only if undefined does the substring ladder run.
- EDITED `apps/webClient/src/adapters/auth/index.ts` — removed the module-local class; re-exports `HybridGoogleLoginStrategy` from the new file. `createGoogleLoginStrategy()` factory's signature is unchanged.
- NEW `apps/webClient/src/presentation/components/auth/GoogleAccountReauthModal.tsx` — `createPortal`-based sticky Modal; i18n keys under `auth.accountReauth.{title, body, step1…step5, ctaClose, ctaRetry}`; renders the 5-step SHA-1 playbook inline.
- EDITED `apps/webClient/src/presentation/components/social-buttons-login.tsx` — `onError((error) => { if (isAccountReauth(error)) setReauthError(error); else errorToast(error.message); })`. Modal rendered conditionally on `reauthError` state.
- EDITED `apps/webClient/src/adapters/auth/__tests__/native-google-login.strategy.spec.ts` — 4 branches extended with `toMatchObject({ isAccountReauth: true/false })` assertions.
- NEW `apps/webClient/src/adapters/auth/__tests__/hybrid-google-login.strategy.spec.ts` — 5-branch vitest spec pinning the dispatcher behavior.
- EDITED `apps/webClient/src/infrastructure/i18n/locales/en.json` and `es.json` — `auth.accountReauth` block (9 keys per locale).

**Where else the sentinel could be extended.** The pattern in §6.8.4 is specifically about Google's native plugin. Future plugins added under `apps/webClient/src/adapters/auth/` (Apple, Facebook, Microsoft) can adopt the same contract by picking a new sentinel name (e.g. `isAppleSignInUnavailable`) and codifying under §6.8.5. Do not piggyback on `isAccountReauth` for non-Google paths.

**Lint hook (TODO).** No static rule yet catches:
- A `throw new Error(...)` construction where the message contains the literal `nativegoogle:` but does NOT set the typed sentinel in the next line.
- A `HybridGoogleLoginStrategy` catch block where the sentinel pre-check is missing OR placed AFTER the substring ladder.

A custom ESLint `no-restricted-syntax` AST rule walking `ThrowStatement` nodes whose argument is a `NewExpression` with callee `Error` (or any subclass) AND whose first argument contains the string `nativegoogle:` would catch the producer-end regression in CI. The rule would emit: "Throw statement contains `nativegoogle:` but does not set `isAccountReauth` on the same site" with a §6.8.4 link in the message. Implementable in a follow-up RPI.

**Defense-in-depth invariants preserved by the v1.7.1 fix** (do not regress on future refactors):

- **Sentinel set BEFORE substring ladder.** The check in `HybridGoogleLoginStrategy.login()` is the FIRST statement inside the catch block, before any message-string work. Moving it AFTER the substring ladder re-introduces the regression.
- **Substring ladder remains active for OTHER producers.** Branch 4 of `hybrid-google-login.strategy.spec.ts` is the load-bearing test: an Error from `native-google-login.strategy.ts:128` (init failure) without the sentinel STILL falls back to Web SDK. If a future refactor drops this branch behavior, init-failure UX breaks.
- **Sentinel value is `true`, not `1` or a string.** The check is `=== true`. A future typed-string sentinel would require renaming and codifying under §6.8.5 first; switching `isAccountReauth` to `isAccountReauth === 'true'` would silently false-negative every existing producer.
- **`nativegoogle:` text prefix preserved verbatim.** Back-compat with the existing log-greppers documented in `apps/mobile/README.md` and Sentry ingest. Removing the prefix while keeping the typed sentinel would orphan operator-side searches.
- **The sentinel must NOT survive `JSON.stringify`-style round-trips.** If a future axios-internal change strips own properties of the `Error` instance (e.g., a custom serialiseConfig), `isAccountReauth` becomes `undefined` and the substring ladder fires again. Pin against this by keeping the matcher contract intact at `native-google-login.strategy.ts:91` (typed property assignment is the production site) AND by adding a comment in `api.config.ts` if a global serializer is ever introduced.

#### 6.8.6 The `@Param() id: number` TS-lie invariant (v1.7.3 — must read before touching any URL-param-vs-JWT-claim comparison)

**The bug class.** NestJS extracts URL path segments as **STRINGS** at runtime regardless of any TypeScript annotation on the `@Param()` decorator. The previous `apps/api/src/adapters/user/http/user.controller.ts#deleteUser` declared `@Param('id') id: number` — a TS lie. The Bearer JWT, however, carries `id: 8` (NUMBER claim per `apps/api/src/application/auth/auth.service.ts:248` payload `{ id: user.id, email: user.email, role: user.role }`). The OWNERSHIP GUARD then ran `if (id !== user.id && user.role !== 'admin') { throw UnauthorizedException(...); }` — `"8" !== 8` is `true` in JavaScript, so the guard rejected every legitimate self-delete. Production symptom: APK users tapping "Eliminar Cuenta" on `/app/profile` got `401 ⛔ You do not have permission to delete this user` despite a valid Bearer token whose `id` claim matched the URL `:id` exactly.

**The rule.** Two valid patterns — pick ONE and be consistent across the controller:

1. **NestJS-idiomatic** — annotate `@Param('id', ParseIntPipe) id: number`. Malformed IDs (non-numeric, decimal, etc.) 400 BEFORE the auth check fires, so a malformed `:id` cannot leak whether the auth context is valid or not. The `id` variable is then guaranteed to be a `number` at runtime; comparisons against `user.id` (also a number from JWT) compare apples to apples.
2. **Inline coercion** — annotate `@Param('id') id: string` and use `Number(id)` at the use site AND `Number(user?.id)` on the comparison side. Defends against a future JWT strategy that signs `id` as a string (`Number("8") === 8` either way).

**Default to Option 1** — the `ParseIntPipe` sits at the framework boundary, so the controller body is purely about domain authorization, not type coercion. The optional-chaining (`user?.id` / `user?.role`) on the comparison side is defense-in-depth: a misconfigured JWT strategy cannot blow up with a TypeError before the explicit guard fires.

**Cross-check rule.** When comparing a `@Param('id')` (URL segment) against any JWT-claim-derived user id, ALWAYS coerce BOTH sides to the same primitive type. JWT claims can be either string or number depending on which signing code wrote them — `jsonwebtoken` library preserves the literal JSON type from the sign call. If the sign call used `{ id: user.id }` (number) and the comparison uses `id !== user.id` against a string `:id`, the comparison silently rejects. The v1.7.3 production regression grew out of this exact shape.

**Lint hook (TODO).** A custom ESLint rule (or a `no-restricted-syntax` AST rule) flagging `@Param('*[*]')` decorators with `: number` type annotations but no inline `ParseIntPipe` (or other numeric parsing pipe) argument. Targeted at `apps/api/src/adapters/**/http/*.controller.ts`. ESLint cannot detect the runtime mismatch today; AST patterns can. The `updateUser` method in the same `user.controller.ts` at line 53 is CORRECT because it uses `id: string` + `Number(id)` — the v1.7.3 omission on `deleteUser` was the symptom, not the rule.

**Files in this fix (delete-and-create pattern, minimal blast radius)**:

- MODIFIED `apps/api/src/adapters/user/http/user.controller.ts` — `: number` → `@Param('id', ParseIntPipe) id: number` (added `, ParseIntPipe`); `user.id` / `user.role` → `user?.id` / `user?.role` (defensive optional-chaining). Inline comment block reproduces the root-cause rationale citing this §6.8.6 entry.
- NEW `apps/api/test/user-delete-permission.spec.ts` — Jest e2e regression spec pinning both ends of the contract: (a) negative — User B's Bearer token CANNOT delete User A, User A's row persists; (b) positive — User A's Bearer token deletes User A, `userRepo.findById(userAId) === null` post-delete.
- NEW `rpi/delete-account-cleanup/postmortem.md` — captures how the v1.7.2 RPI missed this controller-level bug because manual device smoke confirmed the frontend stub broke BEFORE reaching the controller (the prior `setTimeout` placeholder ran for 2 seconds without calling the backend at all, masking the controller bug).

**Defense-in-depth invariants preserved by the v1.7.3 fix (do NOT regress on future refactors)**:

- **§6.8.5 invariant unchanged.** `clearAuthAndStateForLogout` is still the canonical post-logout/post-delete cleanup helper. The `ParseIntPipe` fix on the controller and the §6.8.5 cleanup helper on the frontend are independent — one doesn't replace the other.
- **`@Put(':id')` correctness.** `updateUser` at line 53 was ALREADY correct in the same controller — `id: string` + `Number(id)` for the ownership comparison and `Number(id)` for the call to `userService.updateUser`. v1.7.3 is the catch-up fix on `deleteUser`. A future refactor that switches one of these patterns should switch both for consistency.
- **Optional-chaining carries forward.** `user?.id` / `user?.role` reads cleaner than pre-flight (`if (!user) throw UnauthorizedException`). The optional-chain is defensive against a JWT strategy bug, not a happy-path input. Do NOT replace with non-defensive code.

#### 6.8.5 The "full-state-reset on logout / account-delete" invariant (v1.7.2 — must read before touching any logout-style code path)

**The bug class.** Three independent "leave the identity" paths in this codebase all have distinct recoveries — but as of v1.7.x, only `authSlice.logoutAction` was wired, leaving React Query cache + settings slice + localStorage tokens in place. The v1.7.2 production regression manifested as: deleting the account on the Android APK bounced the user to `/auth/login` with a white screen, then authenticating with the deleted user's email/Google authenticated as an existing user — no onboarding wizard, no per-user data cleanup. The same bug class applied to (a) sidebar logout, (b) session-expired modal "Sign in again" CTA, and (c) the profile-page "Eliminar Cuenta" destructive button.

The root causes were four, and ALL four needed to be addressed together:

1. **`handleDeleteAccount` was a 2-second `setTimeout` placeholder** — never called the backend DELETE. The user was not actually deleted.
2. **Logout paths only dispatched `authSlice.logoutAction`** — React Query cache (especially `useGetSettings`'s `hasCompletedOnboarding: true`) survived the redirect and let the next mount bypass §6.8.3 OnboardingGuard.
3. **`User` entity had no `@OneToMany` cascade + every FK was `ON DELETE NO ACTION`** — the backend `deleteUser` either tripped a FK violation or silently left orphan rows in `user_settings`, `transactions`, `budgets`, `expense_categories`, `overview`.
4. **`signup` existing-user branch skipped `eagerCreateUserSettingsRow(...)`** — even if the FK cascade succeeded, a stale `user_settings` row with `hasCompletedOnboarding: true` would survive if the user_settings row itself was orphaned from an incomplete delete cycle.

**The rule.** Three ingredients are required for any "leave the identity" path:

1. **A real backend delete call** — `userService.deleteUser(currentUser.id)` via `useMutation`. The destructive button `data-testid="delete-account-button"` MUST trigger this; a TODO/`setTimeout`-placeholder regression would silently bounce the user. Pin via `grep -r "setTimeout(resolve, 2000)" apps/webClient/src` returning 0 lines.
2. **A centralised `clearAuthAndStateForLogout(dispatch, queryClient)` helper** — the side-effect ORDER is load-bearing:
   ```
   1. window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY, REFRESH_TOKEN_STORAGE_KEY)  ← first: long-lived tokens in localStorage
   2. window.sessionStorage.removeItem("mobile.splash.shown")                              ← second: splash session flag
   3. queryClient.clear()                                                                  ← third: React Query
   4. dispatch(logoutAction())                                                              ← fourth and LAST: authSlice reducer
   ```
   Order matters because:
   - If a late-arriving `axios` response interceptor (see `apps/webClient/src/infrastructure/api.config.ts`) fires AFTER the helper runs, its `localStorage.setItem` would re-persist tokens. Cleaning them FIRST means even a delayed response lands on top of a clean state.
   - If any in-flight `useMutation.onSuccess` fires AFTER `dispatch(logoutAction)`, the `clearAuthAndStateForLogout` order ensures React Query is empty by the time the slice re-evaluates the redirect. Moving `dispatch(logoutAction)` BEFORE `queryClient.clear()` could leave a stale entry that the gate predicate reads as truthy.
3. **Hard reload on DESTRUCTIVE paths; soft navigate on regular logout** — `window.location.href = "/auth/login"` (every closure torn down) for `handleDeleteAccount.onSuccess`; `navigate(\`${RoutePaths.Auth}/${RoutePaths.Login}\`, { replace: true })` for sidebar / session-expired. Hard reload on a regular logout is over-kill and breaks the SPA navigation history.

For the backend, **Children-first cascade inside `manager.transaction`**:

```ts
async deleteUserTransactional(id: number): Promise<void> {
  await this.repo.manager.transaction(async (tx) => {
    await tx.delete(UserSettings,    { userId: id });
    await tx.delete(Transaction,     { userId: id });
    await tx.delete(Budget,          { userId: id }); // BudgetCategory via SQL ON DELETE CASCADE
    await tx.delete(ExpenseCategory, { userId: id });
    await tx.delete(Overview,        { userId: id });
    await tx.delete(User,            { id });         // LAST — transaction rolls back if any child fails
  });
}
```

FK column names verified against `@domain/dashboard/{transaction,budget,overview}.entity.ts` `@JoinColumn({ name: 'userId' })` declarations and `@domain/user/user-settings.entity.ts` many-to-one default (`'user' + Id`). TypeORM's entity-based delete `tx.delete(Entity, criteria)` honours the connection-wide `schema: 'bg_public'` config in `apps/api/src/data-source.ts:32` so the SQL resolves to `DELETE FROM "bg_public"."<table>" WHERE "userId" = $1` without manual schema prefixing.

**Why `<MainLayout>` doesn't need to be evicted from React Query.** Layout components (sidebar, header) are mounted under `OnboardingGuard` and `AuthGuard`, which re-evaluate against the cleared `authSlice` via leaf `useSelector` (§6.8.1 invariant). On the next mount after the helper runs, `isAuthenticated` is `false` so `<AuthGuard>` returns `<Navigate to="/auth/login" replace />`, and `useGetSettings`'s cleaned cache entry returns nothing so `<OnboardingGuard>` redirects to `/app/onboarding` instead of `/app/dashboard`. The fresh-user contract from §6.8.3 is preserved.

**Three pre-merge questions** (additive to §6.8.2 / §6.8.3 / §6.8.4):

1. Does the logout / delete path call `clearAuthAndStateForLogout(dispatch, queryClient)` once and ONLY once (no per-component local copy of the side-effects)?
2. Is the side-effect order preserved verbatim (localStorage → sessionStorage → queryClient → dispatch)? Swapping any two side-effects is a production regression candidate.
3. Is the destructive path using `window.location.href` (hard reload) and the regular logout path using `navigate(...)` (soft in-app)?

If YES to all three — the path is safe. If NO to any — refactor through `clearAuthAndStateForLogout`, codify the swap under a §6.8.X invariant, and run the regression spec.

**Where else the rule generalises.** ANY path that transitions the user out of an authenticated identity — including (a) future "Sign out everywhere" multi-device logout (planned v1.9.x), (b) social-account switch without browser refresh, (c) account-merger flows — must run `clearAuthAndStateForLogout` AT THE START of the transition. A future ticket that introduces these MUST NOT roll a custom multi-side-effect helper; the existing one is THE source of truth.

**Lint hook (TODO).** No static rule yet catches:
- A `useState(() => …)` initial literal inside `account-settings.tsx`'s `handleDeleteAccount` that DOES NOT route through `useMutation({mutationFn: () => deleteUser(user.id), …})`.
- A `dispatch(logoutAction())` followed by a `navigate(...)` that DOES NOT precede it with `clearAuthAndStateForLogout(dispatch, queryClient)`.
- A `new Promise((resolve) => setTimeout(resolve, 2000))` pattern whose sibling comment reads `// Simulate API call` — the v1.7.2 stub-fix anti-marker.

A custom ESLint `no-restricted-syntax` AST rule walking JSX `onClick` callbacks (in `apps/webClient/src/presentation/components/profile/account-settings.tsx`'s case) that match `setTimeout` calls would catch the stub regression in CI. The rule would emit: "setTimeout placeholder detected — replace with useMutation({mutationFn: deleteUser, ...})" with a §6.8.5 link in the message.

**Defense-in-depth invariants preserved by the v1.7.2 fix** (do not regress on future refactors):

- **`setTimeout(resolve, 2000)` placeholder is FORBIDDEN in delete paths.** A future contributor who replaces the real `useMutation` with a fake delay (or with `Promise.resolve()` to "unblock" the redirect during demo) would silently re-introduce the regression. `grep -r "setTimeout(resolve, 2000)" apps/webClient/src` must return 0 lines before merge.
- **`clearAuthAndStateForLogout` IS the only legitimate state-reset helper.** Future contributors must NOT introduce a parallel helper that names the side-effects differently. The exported function is typed `(dispatch: Dispatch, queryClient: QueryClient) => void` and lives at `@adapters/auth/clearAuthAndStateForLogout.ts` — codify the path in eslint if a parallel implementation appears.
- **Hard reload on destructive paths; soft navigate on regular logout.** Reversing the choice (hard-reload on sidebar logout OR soft-navigate on account delete) breaks one or the other UX contract.
- **Children-first cascade order is locked.** A future contributor who reverses the order or removes one of the `tx.delete` calls regresses §6.8.5 explicitly. The order is enumerated verbatim in `deleteUserTransactional` body comments.
- **`tx.delete(User, {id})` is LAST.** If the user-row delete is moved before any child delete, the FK constraint trips a `QueryFailedError` and the transaction rolls back. The user-row being last also means a wedged child FK cannot cascade-delete the user silently.
- **Defence-in-depth: `eagerCreateUserSettingsRow` on the existing-user branch.** A future refactor that removes this call in the interest of "skip the work if we know the user exists" would silently regress §6.8.3's strict-positive invariant. `getOrCreateSettings`'s SELECT-or-CREATE idempotency makes the call safe even when there is nothing to do.

#### 6.8.7 The `req.user.id` vs `req.user.userId` invariant (v1.7.4 — must read before touching any guard/middleware that reads `req.user.*`)

**The bug class.** `JwtStrategy.validate()` at `apps/api/src/infrastructure/config/strategy/jwt.strategy.ts:30-34` returns `{ userId, email, role }` — it does NOT return `{ id, email, role }`. The `id` claim DOES exist in some signing paths (`apps/api/src/application/auth/auth.service.ts` signs the JWT with `{ id, email, role }` so `passport-jwt` can read `payload.sub` semantics later), but the `validate()` callback drops it and projects ONLY `userId` into `req.user`. As a result, **`req.user.id` is ALWAYS `undefined` at runtime** in any controller, middleware, or guard.

This was the silent bug behind the v1.7.4 production regression: `apps/api/src/adapters/user/http/user.controller.ts#deleteUser` had its OWNERSHIP GUARD written as `if (id !== user?.id)` after v1.7.3 forced `id` (the URL segment via `ParseIntPipe`) to a `number`. The comparison `8 !== undefined` evaluates to `true` → every legitimate self-delete was rejected with `401 ⛔ You do not have permission to delete this account`. The v1.7.3 fix only patched the string-vs-number half of the problem; the deeper half (`req.user.id` is `undefined`) was missed because nobody read the JwtStrategy contract end-to-end during the PR review.

**The rule.** Every guard, controller, or middleware that wants the authenticated user's id reads `req.user.userId` — NEVER `req.user.id`. The downstream `req.user.email` and `req.user.role` are valid (they ARE projected by `validate()`); only `id` is dropped.

```ts
// ❌ WRONG — req.user.id is ALWAYS undefined at runtime. Silent 401.
async deleteUser(@Param('id', ParseIntPipe) id: number, @Req() req) {
  const user = req.user;
  if (id !== user?.id && user?.role !== 'admin') {
    throw new UnauthorizedException(
      '⛔ You do not have permission to delete this account',
    );
  }
  return this.userService.deleteUser(id);
}

// ❌ ALSO WRONG — same bug in middleware shape. `userId` check on the
// outer conditional is correct, but the inner call passes `req.user.id`
// (undefined) to getOrCreateSettings — silently inserting a settings row
// keyed to `undefined` for every authenticated request.
async use(req, res, next) {
  if (req.user?.userId) {           // ← CORRECT projected field
    req.user.settings = await this.settingsSvc.getOrCreateSettings(
      req.user.id,                  // ← WRONG projected field (undefined)
    );
  }
  next();
}

// ❌ ALSO WRONG — TS non-null assertions, type casts, and computed access
// do not save you. The runtime `id` is `undefined` regardless of TS syntax.
if (req.user!.id !== currentUserId) { /* always enters here */ }
if (req.user['id'] === undefined) { /* always true */ }
if ((req.user as AuthenticatedRequest).id === id) { /* always false */ }

// ✅ RIGHT — read req.user.userId. Field exists, NOT zero / empty-string.
async deleteUser(@Param('id', ParseIntPipe) id: number, @Req() req) {
  const user = req.user;
  if (id !== user?.userId && user?.role !== 'admin') {
    throw new UnauthorizedException(
      '⛔ You do not have permission to delete this account',
    );
  }
  return this.userService.deleteUser(id);
}

// ✅ RIGHT — same in middleware. Note the symmetric use of user.userId
// on BOTH sides of the gate.
async use(req, res, next) {
  if (req.user?.userId) {
    req.user.settings = await this.settingsSvc.getOrCreateSettings(
      req.user.userId,
    );
  }
  next();
}
```

**The pre-existing precedent.** `apps/api/src/adapters/ai/http/ai.controller.ts:11-17` had this exact bug shape pre-fix — its inline comment block documented the gotcha (`req.user.id was undefined because JwtStrategy.validate exposes the payload as { userId, email, role }`) and the fix swapped to `req.user.userId`. The AI controller was therefore ALREADY aligned with `userId`, leaving `user.controller.ts#deleteUser` and `user-settings.middleware.ts` as the two remaining outliers. The v1.7.4 commit catches both.

Why `userId` (and not `id`) survives round-trips: `JwtStrategy.validate()` reads `payload.id || payload.sub` and assigns it to a NEW variable name `userId` before projection. The literal string `id` never appears on the projected object — so no `(req.user as any).id` cast or `JSON.parse(JSON.stringify(req.user))` round-trip can resurrect it.

**Lint hook (now present — NOT a TODO).** Custom AST rule at `tools/eslint-rules/no-req-user-id.js`, wired into:

- `apps/api/.eslintrc.js` — `rulePaths: [path.resolve(__dirname, '../../tools/eslint-rules')]` plus `rules: { 'no-req-user-id': 'error' }`. ESLint scans the dir for `*.js` rule files; basename without extension becomes the rule id.
- `apps/webClient/eslint.config.js` — flat-config import via `import noReqUserIdPlugin from '../../tools/eslint-rules/no-req-user-id.js'` (Node CJS-ESM interop yields `module.exports` as the default export), registered under `plugins: { 'no-req-user-id': noReqUserIdPlugin }` and `rules: { 'no-req-user-id/no-req-user-id': 'error' }` in BOTH the main block AND the final-override block (so the merge-winner keeps the rule active even after `compat.config` re-merges flat-config defaults).

The rule catches, via a plain `MemberExpression` visitor traversal that automatically descends through `ChainExpression`, `TSNonNullExpression`, `TSAsExpression`, `TSTypeAssertion`, and `TSSatisfiesExpression` wrappers:

- `req.user.id`             → reported at the `.id` MemberExpression node.
- `req.user?.id`            → reported (inner `MemberExpression` visited through ChainExpression wrapper).
- `req.user!.id`            → reported (TSNonNullExpression wrapper).
- `(req.user as User).id`   → reported (TSAsExpression wrapper).
- `req.user['id']`          → reported (computed-property variant).
- `req['user']['id']`       → reported (computed-property on BOTH sides).
- `req?.user?.id`           → reported.

It does NOT report:

- `req.user.userId`                  → property is `userId`, not `id`.
- `req.user.email` / `req.user.role` → same (these ARE projected by validate()).
- `obj.user.id` or `someOther.user.id` → chain bottoms out at `obj` / `someOther` (not the literal identifier `req`).
- TS type-position uses like `: { id: number }` — `MemberExpression` is a runtime construct; type positions use `TSQualifiedName` / `TSTypeReference` which the rule does not visit.
- Local `req` variables in non-controller files (low false-positive risk; the param-name `req` is NestJS / Express conventional).

**Scope limitations (intentional, follow-up work).**

- Object destructuring patterns like `const { id } = req.user` or `const { user: { id } } = req` are NOT yet caught. Their AST shape is `VariableDeclarator` with an `ObjectPattern` → `Property` with `key.name === 'id'`, NOT a `MemberExpression`. **This is the load-bearing reason for a follow-up rule**, not a "nice to have" — the user explicitly asked the rule to "flag any new `req.user.id` write", and an unaware contributor could write `const { id } = req.user;` that the rule silently passes. Today the audit (`grep -rnE '\{\s*id\s*\}\s*=\s*req\.user|\{\s*user:\s*\{\s*id\s*\}\s*\}\s*=\s*req\b' apps/{api,webClient}/src`) returns zero matches, but the gap is real for FUTURE code. Codify before merge: extend `VariableDeclarator → ObjectPattern → Property` walk with a parent-chain check that walks `ObjectPattern.parents`/`init` and reuses `chainHitsReqUser` for the init shape. Pin any future contributor who introduces this shape to the follow-up rule via the reviewer's "Three pre-merge questions" gate below.
- We assume the canonical parameter name is `req`. If a future Express-style decorator renames it (e.g. `@Req() request: Request`), extend the bottom-identifier check to also accept `request`.

**Where else the rule generalises.** The codebase convention `req.user.userId` is already used 10+ places today:

- `apps/api/src/adapters/dashboard/http/transaction.controller.ts` — multiple `req.user.userId` reads.
- `apps/api/src/adapters/dashboard/http/expense-category.controller.ts` — `req.user.userId` for ownership guards + service calls.
- `apps/api/src/adapters/dashboard/http/budget.controller.ts` — same pattern.
- `apps/api/src/adapters/dashboard/http/reports.controller.ts` (formerly `overview`, `savings`, etc.) — same.
- `apps/api/src/adapters/ai/http/ai.controller.ts` — the precedent, post-fix.
- `apps/api/src/adapters/user/http/user.service.ts#deleteUser` — `currentUserUserId` style.
- `apps/api/src/infrastructure/middleware/user-settings.middleware.ts` — post-v1.7.4 fix.
- `apps/api/src/application/user/user-settings.service.ts#getOrCreateSettings` — accepts `userId: number`.

Any new auth-guarded route added AFTER v1.7.4 gets the rule's regression net for free. Future auth-related plugins (Apple, Firebase Admin, custom SAML) should adopt the SAME contract: `{ userId, email, role }` shape (NEVER `{ id, email, role }`).

**Three pre-merge questions** (additive to §6.8.2 / §6.8.3 / §6.8.4 / §6.8.6):

1. Does the new code read `req.user.id` (or `req.user['id']`, `req.user?.id`, `(req.user as X).id`) anywhere? If YES, the rule MUST fail the lint. Re-run `pnpm --filter api lint && pnpm --filter frontend-web lint` after the last edit — zero `no-req-user-id` warnings is the precondition for merge.
2. Does the code conditionally destructure `req.user` (`const { id } = req.user` or `const { user: { id } } = req`)? If YES, see the scope-limitation follow-up — audit manually because the rule does NOT cover this AST shape today.
3. Does the JwtStrategy contract need widening? If you find yourself adding an `id` field to validate()'s return shape (e.g. for backward compatibility with a legacy consumer), document that under a NEW §6.8.X entry BEFORE introducing it. Silently adding `id` while keeping `userId` would re-introduce silent-`undefined`-read risk on every existing legacy site.

If YES to any — fix it before merge. If NO to all — merge.

**Files in this fix (delete-and-create pattern, surgical additions):**

- NEW `tools/eslint-rules/no-req-user-id.js` — single source-of-truth rule (CJS-default `.js`). Exports `{ rules: { 'no-req-user-id': { meta, create } } }`. Single file referenced by both apps' eslint configs (CJS-via-rulePaths for the api, ESM-via-flat-config-import for the webClient).
- MODIFIED `apps/api/.eslintrc.js` — added `const path = require('path');` + `rulePaths: [path.resolve(__dirname, '../../tools/eslint-rules')]`; added `'no-req-user-id': 'error'` to `rules`. Reordered `ignorePatterns` after `rulePaths` (otherwise ESLint v8 schema parsing warns about unknown keys).
- MODIFIED `apps/webClient/eslint.config.js` — added `import noReqUserIdPlugin from '../../tools/eslint-rules/no-req-user-id.js';`; added `'no-req-user-id': noReqUserIdPlugin` to `plugins`; added `'no-req-user-id/no-req-user-id': 'error'` to `rules` in BOTH the main block AND the final-override block (so the merge-winner keeps the rule active after `compat.config` re-merges).
- MODIFIED `apps/api/src/adapters/user/http/user.controller.ts#deleteUser` — `user?.id` → `user?.userId`; preserved the `&& user?.role !== 'admin'` short-circuit (admin override). Comment block above the guard cites this §6.8.7 entry by anchor.
- MODIFIED `apps/api/src/infrastructure/middleware/user-settings.middleware.ts` — `req.user.id` → `req.user.userId` in the inner call. The conditional `req.user?.userId` was already correct, but the inner call was passing `req.user.id` (undefined) to `getOrCreateSettings`. Comment block cites this §6.8.7 entry.
- NEW `apps/api/test/eslint-rules/no-req-user-id.spec.cjs` — `RuleTester` self-check. 23 cases (20 valid + 9 invalid) across the 5 AST shapes documented above. Lives INSIDE the api workspace because pnpm isolates `eslint` + `@typescript-eslint/parser` under `apps/api/node_modules/` — from `tools/eslint-rules/`, a `require('eslint')` would walk the parent tree (no resolution found) and fail with `MODULE_NOT_FOUND` (verified in round-2 validation). The spec's `require('../../../tools/eslint-rules/no-req-user-id.cjs')` keeps the SINGLE source of truth in `tools/eslint-rules/` even though the spec itself lives under `apps/api/test/`. Run via `cd apps/api && node test/eslint-rules/no-req-user-id.spec.cjs`.

**Defense-in-depth invariants preserved by the v1.7.4 fix (do NOT regress on future refactors):**

- **§6.8.6 invariant unchanged.** The ParseIntPipe fix on `user.controller.ts#deleteUser` is independent of this §6.8.7 fix — one does NOT replace the other. v1.7.3 fixed the string-vs-number half; v1.7.4 fixes the user.userId-vs-user.id half. Together they form the complete contract: URL params are typed numbers (ParseIntPipe at the framework boundary), JWT claims are projected as `userId` (NOT `id` — JwtStrategy.validate drops `id`), comparisons use `userId`.
- **§6.8.5 invariant unchanged.** The full-state-reset on logout (`clearAuthAndStateForLogout`) is independent. The §6.8.7 fixes (controller + middleware) are orthogonal to the frontend state cleanup.
- **`req.user.userId` IS THE convention.** All existing sites use it (10+ call sites today, listed under "Where else the rule generalises" above). Any future code that introduces `req.user.id` is a regression. The new ESLint rule is the regression net.
- **The middleware conditional shape is symmetric.** Both sides of the `if (req.user?.userId)` gate use the SAME projected field. A future contributor who splits this into `if (req.user?.foo) await settingsSvc.getOrCreateSettings(req.user.id)` re-introduces the leak at a different layer.
- **TS non-null is NOT a save.** `req.user!.id` is the same undefined read as `req.user.id` — the assertion is a Promise to the type-checker that CANNOT physically stand. The rule catches both shapes; do NOT relax it.
- **Single source of truth in `tools/eslint-rules/`.** Both apps load the SAME file (api via `rulePaths`, webClient via ESM import). If a future refactor copies the rule per-app, the two copies WILL drift and one will silently forget a fix from the other.
- **`userId` is a NUMBER, never a coerced string.** `JwtStrategy.validate()` returns `payload.id || payload.sub` — both of which are numbers when this code signs them (`auth.service.ts` signs with `{ id: user.id, email, email, role }`). The runtime type of `req.user.userId` is `number`. Don't introduce a `Number(req.user.userId)` belt-and-braces unless you also introduce `Number(req.user.userId)` symmetrically on both sides of a comparison (mirror of §6.8.6's cross-check rule).
- **Object-destructuring gap is a known limitation, NOT a hidden risk.** A follow-up rule should walk `VariableDeclarator` → `ObjectPattern` → `Property` and verify the `init` chain hits `req.user`. Today's audit finds zero live examples; pin before merge via `grep -rnE '\{\s*id\s*\}\s*=\s*req\.user|\{\s*user:\s*\{\s*id\s*\}\s*\}\s*=\s*req\b' apps/{api,webClient}/src` returning zero matches. Future contributors who introduce this shape must add the follow-up rule BEFORE shipping.

#### 6.8.8 The `tx.delete(Entity, criteria)` relation-traversal invariant (v1.7.4.1 — must read before writing ANY `tx.delete(EntityClass, criteria)` call site)

**The bug class.** TypeORM's `manager.transaction`'s `tx.delete(EntityClass, criteria)` validates the criteria KEYS against the entity's property names — NOT its column names. The runtime shape `{ userId: <id> }` looks intuitive because the emitted SQL is `WHERE "userId" = $1`, but if the entity does not declare a literal `userId: number` PROPERTY (only an `@ManyToOne(() => User) user: User` relation), TypeORM throws:

```
EntityPropertyNotFoundError: Property "userId" was not found in "UserSettings".
Make sure your query is correct.
```

The v1.7.4.1 production regression exposed this on the Android APK debug build: tapping "Eliminar Cuenta" surfaced the error on the first iteration of the cascade (`tx.delete(UserSettings, { userId: id })`). The bug was *triple-masked* before surfacing:

1. **v1.7.3** fixed the string-vs-number ownership guard (`@Param('id', ParseIntPipe) id: number`), but the cascade was still unreachable because `id` (URL) and `user?.id` (JWT) compared `8 !== undefined` → `true` → controller 401'd BEFORE the cascade ran.
2. **v1.7.4** fixed `req.user.id` → `req.user.userId` per §6.8.7, finally unblocking the cascade.
3. **v1.7.4.1 then surfaced the EntityPropertyNotFoundError** that had been living in the code since v1.7.2 — three nested regressions stacked on top of each other.

The canonical fix is to USE THE CODEBASE'S RELATION-TRAVERSAL CONVENTION, verified in 10+ places (`transaction.repository.ts:42`, `budget.repository.ts:34`, `expense-category.repository.ts:20`, `overview.repository.ts`, etc.):

**Git bisect pointer.** The first commit to introduce `{ userId: id }` in a `tx.delete(Entity, …)` block is the v1.7.2 children-first cascade shipped under `rpi/delete-account-cleanup/`. Run `git log --reverse --oneline --diff-filter=A -- apps/api/src/adapters/user/persistence/user.repository.ts` and grep the diffs for the first occurrence of `tx.delete(<EntityName>, { userId:` to pinpoint the exact historical commit. If anyone reading §6.8.8 needs to audit WHEN this bug class was born, the bisect lands in the v1.7.2 RPI PR — useful evidence if you ever need to write a postmortem or defend the cascade design.

```ts
// ❌ WRONG — `{ userId: id }` is the literal-column shape. TypeORM
// compares keys against PROPERTY NAMES, and the child entities have
// no `userId` property — only `@ManyToOne(() => User) user: User`.
await tx.delete(UserSettings,    { userId: id });   // throws EntityPropertyNotFoundError
await tx.delete(Transaction,     { userId: id });   // throws on the FIRST iteration
await tx.delete(Budget,          { userId: id });   // ⇒ transaction roll-back; 500 controller response
await tx.delete(ExpenseCategory, { userId: id });
await tx.delete(Overview,        { userId: id });

// ✅ RIGHT — `{ user: { id } }` is the relation-traversal shape.
// TypeORM walks the relation chain at SQL generation time and emits
// `WHERE "userId" = $1` correctly, even though the entity has no
// literal `userId` PROPERTY. This is the codebase's universal pattern
// (verified in transaction.repository.ts:42, budget.repository.ts:34,
// expense-category.repository.ts:20, etc.) — use it consistently.
await tx.delete(UserSettings,    { user: { id } });
await tx.delete(Transaction,     { user: { id } });
await tx.delete(Budget,          { user: { id } });
await tx.delete(ExpenseCategory, { user: { id } });
await tx.delete(Overview,        { user: { id } });

// ✅ ALSO RIGHT — when the entity DOES declare a literal `userId` column
// alongside the relation (the rare case: entities with `@Column userId: number`
// in addition to `@ManyToOne(() => User) user: User`), the literal-column
// form is acceptable. NO entity in this codebase has that shape today.
// Verify via `grep -n 'userId:\\s*number' apps/api/src/domain/**/*.entity.ts`
// returning zero matches before assuming this branch is valid.
await tx.delete(SomeWeirdEntity, { userId: id });
```

**Where the SQL is emitted.** For the relation-traversal form, TypeORM's `FindOptionsWhere` builder resolves `{ user: { id } }` against the `@JoinColumn({ name: 'userId' })` (Transaction / Budget / ExpenseCategory / Overview) OR against the `@ManyToOne` default `'user' + Id` convention (UserSettings pre-v1.7.4.1). The v1.7.4.1 entity edit added `@JoinColumn({ name: 'userId' })` to `UserSettings` for codebase consistency, but the validation SUCCESS / FAILURE of the criteria shape does NOT depend on the @JoinColumn being explicit — the explicit `@JoinColumn` is for **documentary clarity**, not functional correctness.

**The general rule.** EVERY `tx.delete(EntityClass, criteria)` call site in the codebase uses the relation-traversal form. NEVER mix shapes between sibling entity deletes in the same transaction block — doing so leaves one of them silently broken at runtime.

**The pre-existing convention.** This codebase has been using `{ user: { id: userId } }` in plain `where:` clauses for years (verified in `transaction.repository.ts:80`, `budget.repository.ts:34`, etc.). The v1.7.2 cascade path was a *mistake* in not following this convention — likely because the FK column name (`userId`) was confused with the relation-traversal's resolved alias. Codify the rule so a future contributor writing a new `tx.delete` block uses the right shape from the start.

**Lint hook (TODO).** Custom ESLint `no-restricted-syntax` AST rule flagging:

```ts
// ❌ literal-column shape
`CallExpression[callee.object.property.name='delete'][callee.property.name='delete']
   > CallExpression[callee.property.name='delete']
   > ObjectExpression
   > Property[key.name=/^(userId|user_id)$/]`
```

The walks:
1. `CallExpression` whose callee is `Identifier.<delete>` (matches `tx.delete(…)` or `manager.delete(…)`).
2. Inside that, an `ObjectExpression` where the first or any key is one of `userId` / `user_id` (the camelCase column shape is the symptom).
3. Skip coverage for `tx.query(...)` (raw SQL is unaffected because `tx.query('DELETE … WHERE "userId" = $1', [id])` bypasses TypeORM's `FindOptionsWhere` criteria validator — Postgres receives the SQL directly, so the literal-column naming is BUG-FREE in this path). The existing cascade code at `apps/api/src/adapters/user/persistence/user.repository.ts:248-280` uses `tx.query(...)` for the legacy-tables pre-check (`incomes`, `goals`, `saving_goals`); those literal-column references are CORRECT and MUST NOT be flagged by the lint rule.
4. Skip coverage for `repo.update(...)` / `repo.save(...)` / etc. — only targeted at the entity-based delete path.

A pin from a CI-injected `pnpm --filter api lint` will catch every future contributor who tries to copy the v1.7.2-vintage cascade shape into a new `tx.delete` block. Implementable as a follow-up RPI.

**Future expansion (audit-relevant when extending the rule, NOT a blocker today):**
- **Computed keys**: `{ ['userId']: id }` is currently missed by the static `Property[key.name=/^(userId|user_id)$/]` selector. Extend to `Property.key.type === 'Literal' && Property.key.value === 'userId'` (and ditto for `Property.key.type === 'TemplateLiteral'` for `${...}` shapes).
- **Spread literals**: `{ ...other, userId: id }` — the static walk over `ObjectExpression.properties` skips keys introduced via `SpreadElement`. Rare in this codebase, but possible. AST walk would need to flag any `ObjectExpression` containing a `SpreadElement` AS WELL AS a tenant that resolves to a `tx.delete` call — multi-step walk, more expensive.
- **Nested second-level**: `{ owner: { userId: id } }` — different bug class (filtering an `owner` relation by literal `userId` rather than `{ owner: { id } }`). Same root cause as §6.8.8's literal-column shape; worth a second rule instance under a separate name (e.g. `no-nested-literal-userId`) to keep error messages crisp.

**Three pre-merge questions** (additive to §6.8.2 / §6.8.3 / §6.8.4 / §6.8.6 / §6.8.7):

1. Does the new `tx.delete(Entity, criteria)` block use the relation-traversal shape `{ user: { id } }` (NOT the literal-column `{ userId: id }` shape)? If NO, run `pnpm --filter api lint` and confirm zero `no-tx-delete-literal-column` warnings before merge.
2. Was the `@JoinColumn({ name: 'userId' })` decorator set on the child entity? If NO, add it for documentary clarity (it does NOT affect runtime correctness, but it prevents a future contributor from being confused by the bare `@ManyToOne(() => User)` shape). Verify via `grep -n '@JoinColumn\|@ManyToOne.*User' apps/api/src/domain/<entity>.entity.ts`.
3. Was the spec's pre-cascade precondition assertion added to the regression test? If NO, the cascade regressing to silent no-op would still trip the post-cascade `count(*) ... === 0` assertion green (because the rows were never there to delete in the first place). The precondition ensures the cascade has work to do, so a no-op cascade trips the new assertion.

If YES to all three — the call site is safe. If NO to any — fix and re-verify before merge.

**Files in this fix (surgical-edits pattern)**:

- MODIFIED `apps/api/src/adapters/user/persistence/user.repository.ts:288-292` — `tx.delete(Entity, { userId: id })` → `tx.delete(Entity, { user: { id } })` for all 5 child tables (UserSettings, Transaction, Budget, ExpenseCategory, Overview). 50-line comment block replaced with a focused ~10-line canonical-form pin citing the codebase convention sites.
- MODIFIED `apps/api/src/domain/user/user-settings.entity.ts` — `@JoinColumn({ name: 'userId' })` added to the existing `@ManyToOne(() => User) user: User` for codebase consistency with Transaction / Budget / ExpenseCategory / Overview (which all already declare it explicit). Metadata-only — the DB column already exists from the initial migration `1776510954066-InitialMigration.ts`. Inline comment block documents the FK-derivation invariant.
- MODIFIED `apps/api/test/user-delete-permission.spec.ts` — added a pre-cascade precondition assertion (`SELECT count(*) FROM user_settings WHERE userId = userAId` must be `>= 1` before the cascade) so a no-op cascade regression cannot silently pass. Existing post-cascade assertions extended to cover all 8 child tables (was only 2 of 8 before — incomplete cascade-coverage was itself a separate spec gap).

**Defense-in-depth invariants preserved by the v1.7.4.1 fix (do NOT regress on future refactors)**:

- **§6.8.7 invariant unchanged.** The `req.user.userId` shape is independent of this §6.8.8 fix. v1.7.4.1 changed only the criteria SHAPE inside `tx.delete(...)`; it did NOT touch JWT projection or any guard's userId read. The two fixes are orthogonal — together they form the complete contract for account deletion: (1) URL params are numbers (§6.8.6), (2) JWT claims project as `userId` (§6.8.7), (3) cascade criteria use relation-traversal (§6.8.8).
- **§6.8.5 invariant unchanged.** The full-state-reset on logout (`clearAuthAndStateForLogout`) and the `pre-cleanup` raw-SQL helper inside the spec are independent — both add their own existence-check guards. Do NOT collapse them into a single helper.
- **Children-first cascade order is locked** (carried over from §6.8.5). The 5 entity-based deletes MAY be reordered among themselves (no FK between them), but they MUST all precede the parent `tx.delete(User, { id })`. A future contributor who moves the parent delete first trips the FK constraint's `QueryFailedError`.
- **Relation-traversal is the project-wide convention.** Every existing `where:` clause in `apps/api/src/adapters/dashboard/persistence/*.repository.ts` uses `{ user: { id: userId } }`. The v1.7.2 cascade signup was the ONLY outlier. After v1.7.4.1, there are zero outliers — preserving this invariant is a code-review gate (NOT yet lint-enforced).
- **`@JoinColumn({ name: 'userId' })` is documentary, NOT functional.** It does NOT change criteria validation behavior in TypeORM. It's included for codebase consistency and to prevent future contributors from being confused by the bare `@ManyToOne(() => User) user: User` (which looks like "no FK column set"). Three corollary rules to disambiguate cleanup-vs-add:
  - **Removing `@JoinColumn` from EXISTING entities is fine** — criteria validation still passes via TypeORM's default `'user' + Id` join-column derivation (a bare `@ManyToOne(() => User) user: User` resolves to `userId` automatically at SQL generation time). Already runtime-correct.
  - **NOT adding `@JoinColumn` to NEW entities is acceptable** for runtime correctness — only the documented clarity benefit is lost. Adding it to NEW entities is RECOMMENDED for the consistency reason above, but not required.
  - **Adding `@JoinColumn({ name: '<other>' })` to an entity that already has a SEPARATE relation to `<other>` is BAD** — TypeORM would shadow the `'user' + Id` join derivation with whatever `<other>` was supplied at definition time. Pick exactly one explicit `@JoinColumn` per side of a relation; never sandwich two `@JoinColumn` decorators on the same property.
- **Pre-cascade precondition is load-bearing.** The new `expect(... >= 1)` assertion in the spec ensures the cascade has work to do. Without it, a future regression that makes the cascade silently no-op (e.g., someone reverts to raw SQL inside `deleteUserTransactional`) would still trip `assertChildCountIsZero` green at the post-cascade assertion because the rows were never there to delete in the first place — masking the bug.

#### 6.8.9 The offline queue invariants (v1.13.x — must read before touching `offline-queue*.ts`)

The offline queue stores mutations the API never received. Its rules live on their own page — [`docs/offline-queue.md`](docs/offline-queue.md) — because reading them out of the flush loop is how three rounds of regressions happened. Read it before changing either file.

The invariants that must survive any edit:

1. **Identity is derived, never stored.** `resourceKey` (method + URL + id) and `state` (from `nextAttemptAt`) are computed in `hydrateQueue`. A stored `resourceKey` once split two edits of the same transaction into different groups, letting the newer amount sync first and be overwritten by the older one.
2. **One writer for state and deadline.** `withDeadline(write, deadline, now)` is the only place that assigns `state` and `nextAttemptAt`; `isDue` reads `state` alone. A row cannot be `waiting` without a future deadline or `ready` with one.
3. **The shared store stays array-shaped and unkeyed.** `offline_queue` holds only rows an older bundle can replay faithfully. Rows with an `Idempotency-Key` or a custom `timeout` live in `offline_queue:replay`, which no older bundle reads — otherwise that tab replays an import without its key and inserts the batch twice.
4. **Nothing replays without an account.** `flushQueue` returns before touching storage when the account is unknown, a row replays only into the account that queued it, and a keyed row with no owner is never replayed. The interceptor reports `_offline` only when `enqueueRequest` returned `true`.
5. **Order is per resource, not per deadline.** A successor waits for the head of its `resourceKey` even when its own deadline is earlier; a successful head releases its successors in the same pass.
6. **A 429 spends no budget.** It waits for `Retry-After` with no cap. The retry budget (five) and the transport backoff (1 s → 30 s) apply to everything else; an `online` wake with nothing due does not reset that backoff.

The specs are `apps/webClient/src/infrastructure/__tests__/offline-queue.model.spec.ts` (rules, no browser) and `offline-queue.spec.ts` (storage and replay). When you touch a rule, mutate it on purpose once and confirm the suite goes red: every finding on this surface so far was a rule with no test that could fail.

---

## 7. Development Workflow

### 7.1 Quick Start

```bash
# One-command setup
chmod +x scripts/bootstrap.sh
./scripts/bootstrap.sh

# Or manual:
pnpm install
cp apps/api/.env.example apps/api/.env.development
cp apps/webClient/.env.example apps/webClient/.env.development
# Fill in env vars, then:
pnpm dev    # Starts both API + Frontend via Turbo
```

### 7.2 Individual Service Development

```bash
# Backend only
cd apps/api && pnpm run dev

# Frontend only
cd apps/webClient && pnpm run dev
```

### 7.3 Docker Development

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d
# Starts: PostgreSQL, Redis, Backend (3000), Frontend (3001)
```

### 7.4 Key Commands (from root)

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start all services in dev mode |
| `pnpm build` | Build entire workspace |
| `pnpm test` | Run all tests |
| `pnpm --filter api test` | Run backend tests only |
| `pnpm --filter frontend-web test` | Run frontend Playwright tests |
| `pnpm --filter api migration:run` | Run database migrations |
| `pnpm --filter api migration:create` | Create new migration |

### 7.5 Quality Gates (per RPI Implement Phase)

Before marking any task complete:
1. **Build** must pass (no compilation errors)
2. **Lint** must pass (no lint violations)
3. **Tests** must pass (no test failures)

---

## 8. Environment Configuration

### 8.1 Required Environment Variables

**Backend (`apps/api/.env.development`):**

```env
# Database
DB_HOST=database            # 'database' for Docker, 'localhost' for local
DB_PORT=5432
DB_USER=postgres_admin_dev
DB_PASS=dev_password
DB_NAME=budgetgenius_dev
DB_URL=postgresql://...

# Server
HOST=0.0.0.0
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:3001

# JWT (REQUIRED — app won't start without it)
JWT_SECRET=<generated-secret>

# Redis
REDIS_HOST=redis            # 'redis' for Docker, 'localhost' for local
REDIS_PORT=6379

# OAuth (optional)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Firebase (optional — multiple vars)
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
FIREBASE_API_KEY=
FIREBASE_AUTH_DOMAIN=
FIREBASE_STORAGE_BUCKET=
FIREBASE_MESSAGING_SENDER_ID=
FIREBASE_APP_ID=
FIREBASE_MEASUREMENT_ID=
```

**Frontend (`apps/webClient/.env.development`):**

```env
VITE_API_URL=http://localhost:3000/api
VITE_FRONTEND_URL=http://localhost:3001

# Firebase (optional)
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=
```

---

## 9. CI/CD & Deployment

### 9.1 GitHub Actions Workflows

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| `ci.yml` | Push to main, PR to main/dev | Backend migrations + tests + build; frontend typecheck + unit tests + assembled build |
| `deploy.yml` | Push to main, manual | Re-runs the checks and publishes the web build (landing + SPA) to Firebase Hosting. The API is deployed separately on the self-hosted server |
| `build-apk.yml` | Push/PR to main/dev | Debug APK artifact |
| `release-android.yml` | Push to main (auto-bump) / tag | Bumps the version, commits it, tags it and publishes the signed APK |

### 9.2 Deployment Targets

- **Frontend:** Firebase Hosting (primary) + Vercel (same `dist/`)
- **Backend:** Docker container `bg-backend-prod` on the self-hosted Linux
  server, built from `apps/api/Dockerfile` and started with
  `docker-compose.prod.yml` (no image registry, no cloud VM)
- **Database:** PostgreSQL 15 container `bg-db-prod` (volume `pgdata_prod`) /
  Docker PostgreSQL (dev)
- **Cache:** Redis 7.2 container `bg-redis-prod`, password-protected / Docker
  Redis (dev)

The API is deployed by pulling `main` on the server and running
`set -euo pipefail; set -a; . ./.env.secrets; set +a; docker compose -f docker-compose.prod.yml up -d --build`
(`set -a` is load-bearing: a file of plain `VAR=value` lines does not export
anything, and Compose aborts on the missing `REDIS_PASSWORD`. `set -euo` is the
other half: without it an unreadable `.env.secrets` is just a failed `.` and the
chain still reaches Compose, which then reuses whatever passwords happen to be
exported in the shell).
There is no second compose variant: the old GCE target was removed. DB queries
go through
`docker exec -i bg-db-prod psql -U postgres_admin_prod -d budgetgenius_prod`
(schema `bg_public`), because `docker compose exec` aborts when
`REDIS_PASSWORD` is not in the shell.

### 9.3 Docker Services

| Service | Container Name (dev) | Port Mapping | Purpose |
|---------|---------------------|-------------|---------|
| backend | bg-backend-dev | 3000:5000 | NestJS API |
| database | bg-db-dev | 5432:5432 | PostgreSQL 15 |
| redis | bg-redis-dev | 6379:6379 | Redis 7.2 |

The dev stack has no frontend container: the SPA runs on the Vite dev server
(`pnpm dev`).

---

## 10. Testing Strategy

### 10.1 Backend Tests (Jest)

- **Location:** `apps/api/test/`
- **Types:** unit tests for services, plus `*.e2e-spec.ts` files that boot the real `AppModule`
- **Config:** `jest.config.ts` for `pnpm test` (its `testRegex` does **not** match `*-e2e-spec.ts`), `test/jest-e2e.json` for `pnpm test:e2e`
- **CI:** `.github/workflows/ci.yml` starts PostgreSQL and Redis services, applies migrations and runs `pnpm --filter api test`. That suite is **not** database-free — `user-delete-permission.spec.ts` boots `AppModule` and deletes a real row — so a local `pnpm test` needs the dev stack up. The `*.e2e-spec.ts` files are the ones outside the pipeline: run `pnpm test:e2e` yourself before touching auth, CORS or the throttler.
- **Status:** Jest unit and integration specs live under `apps/api/test/` and run with `pnpm --filter api test`; the e2e suite uses `pnpm --filter api test:e2e`. CI runs them on every push
- **Key test files:**
  - `user-service.spec.ts`
  - `auth-service.spec.ts`
  - `transaction.service.spec.ts`
  - `user.e2e-spec.ts`
  - `app.e2e-spec.ts`

### 10.2 Frontend Tests (Playwright)

- **Location:** `apps/webClient/tests/`
- **Types:** E2E browser tests
- **Config:** `playwright.config.ts` (baseURL: `http://localhost:5173` — Vite dev server)
- **Status:** Playwright specs under `apps/webClient/tests/` run with `pnpm --filter frontend-web test` against the Vite dev server (baseURL `http://localhost:5173`)
- **Key test files:**
  - `home.spec.ts` — Landing page, theme toggle, and how-it-works navigation
  - `auth.spec.ts` — Login validation, successful authentication flow
  - `i18n.spec.ts` — Bilingual support (English/Spanish locale switching)
- **Mocks:** `tests/mocks/` directory

### 10.3 Running Tests

```bash
# All tests
pnpm test

# Backend only
pnpm --filter api test

# Frontend E2E only
pnpm --filter frontend-web test

# Frontend with UI
pnpm --filter frontend-web test:ui
```

---

## 11. RPI Framework Integration

This project integrates the **RPI (Research, Plan, Implement)** framework for structured, AI-assisted development. The framework is documented in `docs/rpi/`.

### 11.1 When to Use RPI

Use RPI for any non-trivial feature or change request. Do NOT use RPI for:
- Single-line bug fixes
- Typo corrections
- Trivially obvious changes

### 11.2 Phase Flow

```
Ambiguity → [Research] → [Plan] → [Implement] → Outcome
                ↓            ↓          ↓
             FAR Scale    FACTS Scale  Quality Gates
             (Mean≥4.00)  (Mean≥3.00)  (Build→Lint→Test)
```

### 11.3 Creating a New RPI Task

1. Create a subdirectory: `rpi/<task-name>/`
2. Run Research phase → output `research.md` with FAR score ≥ 4.00
3. Run Plan phase → output `plan.md` with FACTS score ≥ 3.00
4. Run Implement phase → execute checkboxes sequentially with quality gates
5. Each task checkbox marked `[x]` only after Build → Lint → Test all pass

### 11.4 Artifacts

- `rpi/<task-name>/research.md` — Problem context, affected files, code examples, FAR score
- `rpi/<task-name>/plan.md` — Implementation overview, atomic tasks, FACTS score
- `rpi/<task-name>/implement-postmortem.md` — Only if catastrophic failure (3+ consecutive failures)

---

## 12. Anti-Patterns & Pitfalls

### 12.1 Do NOT:

- ❌ Skip the RPI framework for complex changes
- ❌ Mix layer concerns (e.g., put business logic in controllers)
- ❌ Use relative imports — always use `@domain/`, `@application/`, etc.
- ❌ Cast variables as `any` (TypeScript)
- ❌ Modify TypeORM entities without creating a migration
- ❌ Store secrets in code — use environment variables
- ❌ Proceed with failing tests to "make progress"
- ❌ Modify the `plan.md` task list except for checking completed tasks
- ❌ Write code before the Research phase is validated

### 12.2 Common Pitfalls:

- **SSL confusion:** Docker PostgreSQL does NOT use TLS. SSL must be `false` in TypeORM config for Docker. Only enable for external services like AWS RDS.
- **Redis host:** Uses `redis` in Docker (container name), `localhost` for local dev.
- **Database schema:** Always `bg_public`, not `public`.
- **Password hashing:** User entity has `@BeforeInsert`/`@BeforeUpdate` hooks that auto-hash passwords — do not hash manually.
- **Firebase initialization:** In dev mode (`NODE_ENV=development`), Firebase validation is skipped entirely.
- **Token extraction order:** JWT strategy checks cookies FIRST, then Authorization header.
- **Premium gating:** Reports, Savings, and Investments pages are behind `<PremiumRoute>` wrapper.

---

## 13. Current State & Architecture Decisions

### 13.1 What Exists

- ✅ Full authentication system (email/password, Google OAuth, Firebase)
- ✅ JWT with refresh token rotation (Redis-backed)
- ✅ Rate limiting (Redis-backed)
- ✅ Dashboard with transaction tracking
- ✅ Budget management with categories
- ✅ Spending and savings budgets (savings goals are `budgets.type='savings'`)
- ✅ Income and expense tracking with recurrence
- ✅ Cards and scheduled payments
- ✅ Family groups with per-member sharing
- ✅ Bank statement imports with idempotent receipts
- ✅ Monthly financial overviews and historical reports
- ✅ AI financial assistant ("Finny" via a configurable OpenAI-compatible provider)
- ✅ User settings (timezone, currency, locale) and AI consent
- ✅ Password reset and email verification
- ✅ Bilingual support (EN/ES) across the app
- ✅ Astro landing and Capacitor Android APK
- ✅ CI/CD with Docker deployment

### 13.2 Architecture Choices & Rationale

- **Clean Architecture layers** enforced by `eslint` import boundaries
- **TypeORM** chosen over Prisma for its decorator-based approach matching NestJS patterns
- **Redis** used for refresh tokens, rate limiting, and AI conversation history (not just cache)
- **React Query** for server state, Redux Toolkit for client state (auth, settings)
- **Playwright** over Cypress for cross-browser E2E testing
- **pnpm** over npm/yarn for strict dependency resolution and workspace support
- **Turbo** for parallel task orchestration in monorepo

### 13.3 Known Technical Debt / Improvement Areas

- Some files are large (e.g., `cta.tsx` landing page is ~300 lines of hardcoded preview UI)
- `auth.service.ts` has a `duummy()` method (typo) that should be removed
- Firebase config in `auth.service.ts` duplicates env vars already available via `ConfigService`
- `user.service.ts` has an artificial 1-second delay (`setTimeout`) in `createUser`
- `finance.entity.ts` is referenced in the project tree but no longer exists
- Test coverage is uneven: 32 API spec files and six web spec files run in CI; the Playwright suite is not part of it
- No database seed data for development (only a `UserSeederService` placeholder)
- **Protected-route infinite-render outage (2026-06):** a rewrite of `apps/webClient/src/presentation/routes/protected-route.tsx` collapsed three auth slice fields into a single `useSelector((s) => s.auth)` and React 19 + StrictMode tripped React's `getSnapshot should be cached` guard, leaving `/app/*` routes blank on hard refresh. Fixed by splitting into three leaf selectors; codified as §6.8 so the next combined-slice selector gets caught pre-merge.
- **Capacitor Android APK third-party cookie outage (2026-06, fixed in v1.3.0):** Android System WebView silently drops `Set-Cookie` from cross-origin responses, so the entire Capacitor mobile auth path — `/auth/firebase-login` → `/api/...` round-trip → `/auth/refresh` — was broken on real devices (cookies never reached the WebView's cookie jar; the backend's `req.cookies.refreshToken` reads returned undefined; users got 401s and were bounced back to `/auth/login`). The RPI-install path for `@capacitor-community/cookies` (`rpi/mobile-cookies-persistence/`) was not available on the npm registry at install time (E404 on both `@capacitor-community/cookies@^6.0.0` and `@capacitor-community/cookies@^7.0.0`), so the v1.3.0 fix shipped **without a native cookies plugin** and instead relied on the body-token + Authorization-header defense-in-depth: backend `/auth/{login,signup,firebase-login,refresh}` now returns `{accessToken, refreshToken, user, ...}` in the response body; `/auth/refresh` also reads the refresh token from `req.body.refreshToken` or `Authorization: Bearer ...`; webClient's `apps/webClient/src/infrastructure/api.config.ts` request interceptor attaches `Authorization: Bearer ${localStorage.accessToken}` and `X-Device-Id` on every request, and the response interceptor persists tokens to localStorage + `document.cookie` on every successful auth response. Backend also gained `@SkipThrottle()` on `/auth/refresh`, `cookieOptions.maxAge` bumped 15 → 30 minutes, and the cross-cutting watchdog spec `apps/api/test/auth-cookie-bridge.spec.ts` covers cookie+body+header input/output across all four auth routes. Full RPI artifacts + research + plan + FAR (4.67) / FACTS (4.80) scores at `rpi/mobile-cookies-persistence/`.
- **Budget cross-currency aggregation (Phase: Option B shipped in v1.4.1, see `rpi/budget-currency-coercion/`):** `Budget.totalAllocated` / `Budget.totalSpent` now FX-coerce at both read-time (`getBudgets` in-memory loop) and write-time (`recalculateBudgetTotalSpent` loop) via `CurrencyService.convert`. The persisted columns remain for backwards compatibility but are vestigial: `getBudget(id)` (single-budget fetch) still reads them without recompute, while `getBudgets` (list) updates in-memory on each request. Identity fast-path skips `CurrencyService` entirely when `from === target` (single-currency users pay zero latency penalty). Vestigial-column deletion is a follow-up migration — the column shape is part of the schema contract exported via Swagger, historical budget snapshots reference it via `overview` aggregations, and a clean drop needs an `overview`-consumer audit. The 31-test budget-service spec pins the cross-currency behavior (mixed USD+COP math correctness, identity fast-path zero-call assertion, `ServiceUnavailableException` graceful degradation, persisted-coercion correctness).

---

## 14. Quick Reference: Key Files

| When you need to... | Look at... |
|---------------------|-----------|
| Add a new page | `apps/webClient/src/presentation/routes/route-config.tsx` |
| Add a new route path | `apps/webClient/src/presentation/utils/routes.ts` |
| Add a new API endpoint | `apps/api/src/infrastructure/dashboard/dashboard.module.ts` |
| Add a new entity/table | `apps/api/src/domain/` → then add to module's TypeORM `forFeature()` → create migration |
| Change authentication | `apps/api/src/application/auth/auth.service.ts` |
| Change JWT behavior | `apps/api/src/infrastructure/config/strategy/jwt.strategy.ts` |
| Add env vars | Backend: `app.module.ts` ConfigModule validation; Frontend: `vite.config.ts` |
| Create a migration | `pnpm --filter api migration:create` |
| Deploy | `docker compose -f docker-compose.prod.yml up -d --build` on the server, with `.env.secrets` sourced |
| Query the production DB | `docker exec -i bg-db-prod psql -U postgres_admin_prod -d budgetgenius_prod` (schema `bg_public`) |

---

## 15. RPI Quick Start

To start a new feature using RPI:

```
Prompt for AI Agent:
"I need to work on a new requirement: [DESCRIBE].
We use the RPI (Research, Plan, Implement) framework. Please read `knowledge.md` and `docs/rpi/README.md` to understand our process.
Your first task is ONLY the Research phase. Analyze the codebase to clarify scope and map affected code. Generate the artifact at `rpi/[ticket-id]/research.md`. Include the FAR Scale output. Do not write any production code yet."
```

---

---

## 16. Release Workflow — Versioning & Changelog

> **Mandatory steps after every push to `main`** (or when a set of changes is ready for release).

### 16.1 When to bump the version

| Change type | Version bump | Example |
|-------------|-------------|---------|
| Bug fix / small tweak | Patch (`1.1.0` → `1.1.1`) | Hotfix, typo, CSS fix |
| New feature / refactor | Minor (`1.1.0` → `1.2.0`) | New page, new API endpoint, UI overhaul |
| Breaking API change / big rewrite | Major (`1.0.0` → `2.0.0`) | Database schema change, auth flow redesign |

The version lives in the **root `package.json`** (`"version": "1.1.0"`). Update only that field — the individual workspace `package.json` files are not consumed by the build pipeline.

**Automated since v1.13.0.** `scripts/version-bump.mjs` reads the commits since the last `v*` tag and derives the bump from the Conventional Commit type, so a push to `main` no longer needs a hand-written bump:

| Commits since the last tag | Bump |
|---------------------------|------|
| `feat!:`, or a `BREAKING CHANGE:` footer | Major (`1.4.2` → `2.0.0`) |
| `feat:` | Minor (`1.4.2` → `1.5.0`) |
| `fix:`, `perf:`, `refactor:`, `style:`, `build:`, `revert:` | Patch (`1.4.2` → `1.4.3`) |
| `docs:`, `chore:`, `ci:`, `test:` only | **None** — a docs-only push publishes nothing |

A subject without a type counts as a patch (it is a change, just not a declared one); merge commits are ignored. The script also prepends the generated `## [vX.Y.Z]` entry to `docs/changelog.md`, so the release body is never empty. Preview it with `node scripts/version-bump.mjs --dry-run`; running it without the flag bumps locally, and the workflow leaves an already-bumped `package.json` alone so a manual bump still wins.

### 16.2 Update `docs/changelog.md`

Every release must add a changelog entry **above** the previous entries (reverse chronological).

#### Template

```markdown
---

## [vX.Y.Z] — YYYY-MM-DD

### Added
- New feature X

### Fixed
- Bug Y

### Changed
- Refactor Z
```

#### Rules

1. **One entry per release.** If multiple changes shipped together, group them under one version header.
2. **Link to the git tag.** Use `[vX.Y.Z]` matching the tag name (e.g. `[v1.1.0]`).
3. **Date format:** `YYYY-MM-DD`.
4. **Categorise changes** under `### Added`, `### Fixed`, `### Changed`, `### Removed`.
5. **Reference files** when the change is in a specific module: `\`apps/webClient/src/…\`.`

### 16.3 Create and push the git tag

```bash
# Bump version in root package.json first, then:
git add package.json docs/changelog.md
git commit -m "chore: bump version to vX.Y.Z"

# Create an annotated tag (matches the version header in changelog)
git tag -a vX.Y.Z -m "vX.Y.Z — Brief description"

# Push everything (including the tag)
git push origin main --tags
```

> **Why annotated tags (`-a`)?** `git describe` ignores lightweight tags by default in some configurations. Annotated tags also carry a message for the release log.

> **Automated path:** `.github/workflows/release-android.yml` also runs on every push to `main` and publishes only when the root `package.json` version has no GitHub Release yet. It builds the APK, creates the annotated tag `vX.Y.Z` at that commit, uses the matching `## [vX.Y.Z]` section of `docs/changelog.md` as the release body, and attaches both `BudgetGenius-vX.Y.Z.apk` and the stable `BudgetGenius.apk` alias under the title `BudgetGenius vX.Y.Z`. The APK is the signed `assembleRelease` output: the workflow validates the `KEYSTORE_BASE64` keystore, signs with `KEYSTORE_PASSWORD` / `KEY_ALIAS` / `KEY_PASSWORD` through `BG_*` env vars, and fails if `apksigner` reports an unsigned or debug-signed artifact. Setting the optional `RELEASE_CERT_SHA256` secret pins the signing certificate: a release signed by any other keystore is refused instead of published. The landing download button points at `releases/latest/download/BudgetGenius.apk`, so it always serves the newest stable APK without an env change or redeploy; the landing probes that URL at build time and falls back to the release page while the alias does not exist yet, so an early deploy never ships a 404. The manual tag + push below still works and simply re-publishes that tag (`workflow_dispatch` forces it too).

### 16.4 CI auto-versioning reminder

`.github/workflows/ci.yml` validates every push/PR (API migrations + tests +
build, web typecheck + unit tests + assembled build). `.github/workflows/deploy.yml`
runs on `main` or manually: it re-runs the checks and publishes the web build to
Firebase Hosting. The API is not deployed by CI — it is rebuilt on the
self-hosted server with `docker-compose.prod.yml` (`bg-backend-prod`), which is
why the workflow no longer contains an `API → GCE` job. The web build takes its
version from the root `package.json` (`vite.config.ts` falls back to it whenever
`VITE_APP_VERSION` is unset, so the deployed bundle shows `1.13.x` instead of a
commit SHA), and `release-android.yml` derives `versionName`/`versionCode` from
the published tag (`v1.12.0` → `1.12.0` / `11200`), so both surfaces show the
release version.

### 16.5 Full release checklist

```markdown
- [ ] Push to `main` — `release-android.yml` bumps the version from the commit types (`scripts/version-bump.mjs`), commits `chore: bump version to vX.Y.Z`, updates `docs/changelog.md`, then creates the annotated tag and the GitHub Release with the APK
- [ ] A manual bump still works: set the version + changelog, commit `chore: bump version to vX.Y.Z`, push (the script detects the version is already ahead of the last tag and does not bump again)
- [ ] (Optional) `git tag -a vX.Y.Z -m "vX.Y.Z — ..."` + `git push origin main --tags` to release without a new commit
- [ ] Verify CI/CD completes successfully
- [ ] Confirm version badge in web UI shows the new version
```

---

## 17. Frontend design & animation references

Curated references for UI work in `apps/webClient` (loading states, motion and the navy/teal palette):

### 17.1 CSS & animation fundamentals

- **MDN — `transform`**: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/transform
  Compositor-friendly movement (`translate`, `scale`, `rotate`). Prefer transform/opacity over layout properties for loaders, drifts and hovers.
- **MDN — CSS reference**: https://developer.mozilla.org/en-US/docs/Web/CSS
  Canonical syntax for custom properties, `@keyframes`, `@media (prefers-reduced-motion: reduce)` and `color-mix()`.
- **web.dev — Learn CSS: Animations**: https://web.dev/learn/css/animations
  Keyframes, timing functions, fill modes, and how to keep UI motion accessible.

### 17.2 Motion inspiration (Codepen)

- **“Funny Candle” — pure CSS character animation**: https://codepen.io/kevin_David_k/pen/eYNeQVY
  Multi-part keyframe choreography on a single subject; useful for personality-driven loaders.
- **“Pure CSS cat” — blinking / look-around character**: https://codepen.io/johanmouchet/pen/OXxvqM
  Small, cheap loops (`blink`, `look-around`) that make a static mark feel alive; pair with `prefers-reduced-motion`.

### 17.3 House rules for BudgetGenius motion

- Every animation must read correctly in both themes: drive colours from the tokens in `src/index.css` (`rgb(var(--primary))`, `rgb(var(--accent))`, `rgb(var(--muted))`), never from fixed hex values.
- Keep brand loaders transform/opacity-only, and disable them under `prefers-reduced-motion`.
- Shared loading classes live in `src/index.css` (`brand-loader-*`, `skeleton`); the full-page loader is `presentation/pages/loading.tsx`. Every inline spinner must use `BrandDots` (exported from `presentation/components/loader.tsx`) instead of `animate-spin` / `Loader2`, so all loading states keep the same dot animation and inherit the palette through `currentColor`.
- Native `<select>` popups are painted by the OS and ignore the theme. Use the portal-based `presentation/components/ui/select.tsx` for any dropdown in the app.

---

*Last updated: 2026-11-24*
*Maintainers: Alkiory, Sergio Campbell*
