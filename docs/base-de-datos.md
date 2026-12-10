# Modelo de base de datos

> **Motor:** PostgreSQL 15 · **Esquema:** `bg_public` · **ORM:** TypeORM 0.3
> **Última migración:** `1800000000043-AiConsent.ts`
> **Fuente de verdad:** entidades en `apps/api/src/domain/` y migraciones en `apps/api/src/migrations/`.

---

## 1. Diagrama entidad-relación

```mermaid
erDiagram
  users ||--o{ user_settings : "configura"
  users ||--o{ transactions : "registra"
  users ||--o{ budgets : "planifica"
  users ||--o{ expense_categories : "define"
  users ||--o{ cards : "posee"
  users ||--o{ scheduled_payments : "programa"
  users ||--o{ overview : "resume"
  users ||--o{ transaction_import_receipts : "importa"
  users ||--o{ groups : "es dueño"
  users ||--o| group_members : "pertenece"

  budgets ||--o{ budget_categories : "contiene"
  budget_categories ||--o{ transactions : "atribuye"
  cards ||--o{ scheduled_payments : "carga"
  scheduled_payments ||--o{ transactions : "genera"
  scheduled_payments ||--o{ scheduled_payment_runs : "ejecuta"
  transaction_import_receipts ||--o{ transactions : "origina"

  groups ||--o{ group_members : "reúne"
  groups ||--o{ group_invites : "invita"

  users {
    int id PK
    string email UK
    string password
    string authProvider
    string role
    string refreshToken
    timestamp emailVerifiedAt
    boolean isPremium
    timestamp createdAt
  }

  user_settings {
    int id PK
    int userId FK
    string timezone
    enum currency
    string locale
    boolean hasCompletedOnboarding
    boolean emailNotifications
    boolean budgetAlerts
    boolean transactionAlerts
    boolean marketingEmails
    boolean aiConsent
    timestamptz aiConsentAt
    string aiConsentVersion
  }

  transactions {
    int id PK
    int userId FK
    int budgetCategoryId FK
    int importReceiptId FK
    int scheduledPaymentId
    date date
    string description
    string category
    numeric amount
    string recurrence
    boolean isSavingsDeposit
    text importSourceKey
  }

  budgets {
    int id PK
    int userId FK
    string name
    string period
    date startDate
    date endDate
    string type
    string goalKey
    numeric totalAllocated
    numeric totalSpent
  }

  budget_categories {
    int id PK
    int budgetId FK
    string name
    numeric allocated
    numeric manualSpent
    numeric spent
  }

  expense_categories {
    int id PK
    int userId FK
    string name
    numeric value
  }

  cards {
    int id PK
    int userId FK
    string name
    string type
    string last4
    numeric balance
    numeric creditLimit
    string color
  }

  scheduled_payments {
    int id PK
    int userId FK
    int cardId FK
    string name
    string direction
    numeric amount
    string category
    string frequency
    date nextDueDate
    boolean active
  }

  overview {
    int id PK
    int userId FK
    numeric balance
    numeric income
    numeric expenses
    date period
  }

  transaction_import_receipts {
    int id PK
    int userId FK
    string idempotencyKey
    string payloadHash
    int createdCount
    timestamp createdAt
  }

  groups {
    int id PK
    int ownerId FK
    string name
    string imageUrl
  }

  group_members {
    int id PK
    int groupId FK
    int userId FK
    string role
    boolean sharesTransactions
    boolean sharesBudgets
    timestamp joinedAt
  }

  group_invites {
    int id PK
    int groupId FK
    string code UK
    int createdByUserId
    timestamp expiresAt
    timestamp acceptedAt
    int acceptedByUserId
  }

  password_reset_tokens {
    int id PK
    string email
    string token
    timestamptz createdAt
  }
```

> El diagrama muestra las relaciones declaradas y las columnas de enlace. Las tablas de backoffice (`app_modules`, `app_api_keys`, `app_notifications`, `app_provider_keys`, `email_campaigns`) son globales y no tienen FK a `users`; se omiten del ER para no sugerir una relación que no existe.

---

## 2. Tablas principales

### Identidad y preferencias

| Tabla | Propósito | Claves y reglas |
|---|---|---|
| `users` | Cuenta, credenciales y rol. | `email` único por `LOWER(email)`; `password` nullable para cuentas Google; `refreshToken` es el token vigente; `emailVerifiedAt` lo sella el enlace de bienvenida. `isPremium` es legado y siempre `true` en el MVP. |
| `user_settings` | Zona horaria, moneda, idioma, preferencias y consentimiento de IA. | `currency` es el único lugar donde vive la moneda de la cuenta; no hay moneda por categoría. `aiConsent` empieza en `false`. |
| `password_reset_tokens` | Tokens de recuperación. | Guarda el **SHA-256** del token, nunca el valor del enlace; `createdAt` es `timestamptz`; caduca en 1 h. No tiene FK a `users`: se busca por email y el token es la credencial. |

### Dinero y planificación

| Tabla | Propósito | Claves y reglas |
|---|---|---|
| `transactions` | Libro de movimientos. | `userId` es la frontera de tenencia. `budgetCategoryId` se congela al escribir y es `NULL` si no se pudo atribuir; al borrar la categoría queda `NULL`. `cardId` guarda la cuenta de la que salió (o entró) el dinero en un aporte a ahorro; al borrar la tarjeta queda `NULL`. `isSavingsDeposit` distingue aportes de ahorro de gastos. `importReceiptId` y `scheduledPaymentId` enlazan el origen sin borrar el histórico. Solo el autor edita su fila: la escritura filtra por `userId` y responde 404 al resto, incluido el creador del presupuesto compartido. |
| `budgets` | Presupuesto con rango de fechas. | `type` es `spending` o `savings`; las **metas de ahorro son presupuestos savings**, no una tabla aparte. `goalKey` identifica metas del sistema (por ejemplo `emergency-fund`) sin depender del nombre. |
| `budget_categories` | Límites o metas por categoría. | `allocated` es el objetivo; `manualSpent` es lo añadido a mano; `spent` es el valor persistido y la API lo enriquece con `transactionSpent`. Único por `(budgetId, name)`. `ON DELETE CASCADE` desde el presupuesto. |
| `expense_categories` | Catálogo de categorías del usuario. | `value` es el importe de referencia de la categoría. No hay FK directa desde `transactions`; la atribución presupuestaria usa `budgetCategoryId`. |
| `overview` | Resumen mensual materializado por usuario y periodo. | `period` es una fecha; `balance`, `income` y `expenses` son numéricos. |
| `cards` | Tarjetas introducidas a mano. | `type` es `debit` o `credit`; `last4` nunca guarda el número completo; `creditLimit` solo aplica a crédito. `color` es opcional y guarda el color explícito de la tarjeta; null mantiene el color por defecto del tipo. `balance` es dinero disponible en débito y deuda pendiente en crédito: un gasto **baja** el saldo de débito y **sube** el de crédito; un ingreso hace lo contrario. |
| `scheduled_payments` | Ingresos o gastos recurrentes. | `direction` (`expense`/`income`), `frequency` (`weekly`, `biweekly`, `monthly`, `yearly`), `nextDueDate`; `cardId` es opcional y `ON DELETE SET NULL`. |
| `scheduled_payment_runs` | Registro de cada ejecución automática. | `occurrenceDate`, `amount`, `cardId`, `status` (`paid`/`failed`) y `reason` (`insufficient_funds`). `lastAttemptAt` es el último intento y decide el reintento diario; `createdAt` es solo cuándo apareció la fila. Único por `(scheduledPaymentId, occurrenceDate)`: es la garantía de idempotencia del proceso. `transactionId` enlaza la fila generada; borrar la programación deja `NULL`. |

### Importaciones

| Tabla | Propósito | Claves y reglas |
|---|---|---|
| `transaction_import_receipts` | Recibo idempotente de una importación. | Único por `(userId, idempotencyKey)`; guarda `payloadHash` para distinguir un reintento de una clave reutilizada con otro contenido. Se escribe en la misma transacción que las filas. |
| `transactions.importReceiptId` | Enlace entre fila y recibo. | `ON DELETE SET NULL`; permite reconciliar una importación reenviada después de que el usuario borrara parte de las filas. |

### Familia

| Tabla | Propósito | Claves y reglas |
|---|---|---|
| `groups` | Unidad familiar. | `ownerId` se duplica desde la membresía para lecturas rápidas; `ON DELETE SET NULL` y el servicio reasigna al miembro más antiguo. |
| `group_members` | Membresía y permisos de compartición. | Único por `(groupId, userId)` y, además, único por `userId`: una cuenta pertenece a una sola familia. `sharesTransactions` y `sharesBudgets` empiezan en `false`. |
| `group_invites` | Código de un solo uso. | `code` único; caduca a los 7 días; `acceptedAt`/`acceptedByUserId` marcan el uso. `createdByUserId` y `acceptedByUserId` no son FK. |

### Backoffice

| Tabla | Propósito | Notas |
|---|---|---|
| `app_modules` | Catálogo de módulos, páginas, componentes e integraciones. | `key` único; `isCore` impide deshabilitar; `content` JSONB guarda las secciones editadas. |
| `app_api_keys` | Credenciales máquina-máquina. | Solo se guarda `hashedKey` (SHA-256); el secreto se muestra una vez; `scopes`, `lastUsedAt`, `revokedAt`. |
| `app_notifications` | Avisos publicados a usuarios. | `published`, `publishedAt`, `expiresAt`; `audience` es `all`, `free` o `premium`. |
| `app_provider_keys` | Claves de Finny. | `encryptedKey` con AES-256-GCM; `baseUrl`/`model` por fila; `priority` y salud (`lastFailedAt`, `lastError`). |
| `email_campaigns` | Campañas de marketing. | `status` `draft` → `scheduled` → `sending` → `sent`; `sendingStartedAt` evita doble envío. |

---

## 3. Reglas que no se ven en el ER

1. **Tenencia:** toda consulta de datos de usuario se filtra por `userId` derivado de la sesión, nunca por un id enviado por el cliente.
2. **Ahorro:** no existe la tabla `goals`. Un presupuesto `type='savings'` contiene categorías que son metas; los aportes se registran como `transactions.isSavingsDeposit`.
3. **Atribución:** `budgetCategoryId` se fija al crear el movimiento. Si es `NULL`, los lectores usan la ventana del presupuesto y el nombre de categoría como fallback legado.
4. **Idempotencia:** una importación reenviada con la misma clave y payload devuelve el resultado original; la misma clave con otro payload responde `409`.
5. **Borrado:** las FK con `CASCADE` eliminan datos dependientes (por ejemplo, presupuesto → categorías); las que usan `SET NULL` conservan el histórico (categoría borrada, tarjeta borrada, recibo borrado).
6. **Moneda:** la moneda es única por cuenta (`user_settings.currency`); los movimientos compartidos se convierten a la moneda del lector.
7. **Consentimiento IA:** `aiConsent` es obligatorio antes de enviar contexto financiero a un proveedor externo; el estado y la versión del texto quedan registrados.

---

## 4. Operaciones

```bash
# Aplicar migraciones (crea bg_public si falta)
pnpm --filter api migration:run

# Ver aplicadas y pendientes
pnpm --filter api migration:show

# Revertir la última
pnpm --filter api migration:revert

# Generar una migración tras cambiar entidades
pnpm --filter api migration:generate
```

En producción las migraciones las ejecuta el servicio one-shot `bg-migrate-prod` antes de arrancar la API. No se publica PostgreSQL en el host: se consulta con `docker exec -i bg-db-prod psql ...` y las credenciales salen de `.env.secrets`/`.env.production`.

> `migration:generate` compara contra la base configurada. Revisa siempre el SQL generado: una diferencia de tipos o un índice implícito puede convertirse en una migración destructiva.
