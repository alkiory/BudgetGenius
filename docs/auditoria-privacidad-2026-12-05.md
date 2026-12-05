# Auditoría de privacidad — /privacy-policy frente al código

> **Fecha:** 2026-12-05 · **Versión auditada:** `develop` tras 1.30 (MYKIN-58)
> **Alcance:** qué datos recoge y trata realmente la app, qué dice la política de privacidad pública, y qué falta para que ambas cosas coincidan con GDPR.
> **Método:** lectura de entidades y migraciones, del borrado de cuenta, del mailer y sus plantillas, del servicio de IA, del consentimiento de cookies, del alta y de los catálogos legales (ES/EN).
> **Límites:** no se abrió el buzón real (la clave de Resend es de solo envío), no se revisaron contratos ni regiones de los proveedores, no se comprobó el cifrado del hosting ni de los backups, y ESLint no se puede ejecutar en este entorno (`eslint-plugin-local-rules` no resuelve). **No es asesoría legal:** las conclusiones jurídicas deben validarlas un abogado antes de publicar la nueva política.

---

## 1. Veredicto

| Área                        | Estado       | Comentario                                                                                                                                                               |
| --------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cobertura de la política    | **Rojo**     | No menciona correos transaccionales, marketing, fotos, familia/grupos, tarjetas, importaciones, cookies ni IA con proveedor externo.                                     |
| Exactitud de lo que dice    | **Rojo**     | Cuatro afirmaciones no se corresponden con el código: conexión bancaria, cifrado en reposo, entrenamiento de modelos y no compartir con terceros.                        |
| Base legal por finalidad    | **Rojo**     | No hay base legal declarada por finalidad; el alta usa una casilla única que no se registra.                                                                             |
| Derechos                    | **Amarillo** | Rectificación y supresión existen; acceso/portabilidad solo cubren movimientos e informe anual; limitación/oposición y reclamación ante autoridad no están descritas.    |
| Retención                   | **Rojo**     | La política no da plazos. El código solo tiene plazos técnicos: reset 1 h, verificación 24 h, invitaciones y exportaciones 7 días, hilo de Finny 1 h y caché 30 min.     |
| Correo                      | **Amarillo** | Marketing es opt-in real y los avisos de cuenta respetan preferencias, salvo seguridad; falta enlace de baja en el propio correo.                                        |
| IA                          | **Rojo**     | Finny envía datos financieros a un tercero en cada consulta sin consentimiento específico ni aviso en la UI.                                                             |
| Encargados y transferencias | **Rojo**     | Resend, Google/Firebase y el proveedor de IA no figuran; tampoco transferencias internacionales.                                                                         |
| Identidad del responsable   | **Rojo**     | «My Kinyuu Inc., 123 Financial Street, San Francisco» y `privacy@budgetgenius.com`: dirección y marca de relleno, sin datos fiscales ni contacto de protección de datos. |
| Vigencia                    | **Rojo**     | «Última actualización: 15 de mayo de 2023», anterior a prácticamente todo el producto actual.                                                                            |

**Conclusión:** la política es un texto genérico de 2023. Lo que la app hace hoy es más amplio en unas cosas (correo, IA, familia) y más limitado en otras (no hay conexión bancaria ni cifrado en reposo a nivel de aplicación). Antes de reescribirla hay que decidir la identidad real del responsable (razón social, NIF, dirección en la UE, contacto de privacidad) — 12.2 y 12.3 pueden avanzar en paralelo, pero la publicación no.

---

## 2. Inventario de datos que el código guarda hoy

| Superficie        | Datos                                                                                                                    | Dónde                             | Finalidad                                     | Base legal propuesta                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | --------------------------------------------- | --------------------------------------- |
| Cuenta            | Nombre, apellidos, email, foto (ruta), proveedor de acceso, rol, `emailVerifiedAt`, fechas                               | `users`                           | Alta, sesión, identificación                  | Contrato                                |
| Credenciales      | Contraseña (bcrypt), refresh token (bcrypt, rotado en cada sesión)                                                       | `users`                           | Autenticación                                 | Contrato / interés legítimo (seguridad) |
| Preferencias      | Idioma, zona horaria, moneda, onboarding, 4 interruptores de correo                                                      | `user_settings`                   | Personalización y comunicaciones              | Contrato + consentimiento (marketing)   |
| Finanzas          | Fecha, descripción libre, categoría, importe, recurrencia, marca de ahorro, clave de fila importada                      | `transactions`                    | Registro y análisis del dinero                | Contrato                                |
| Presupuestos      | Nombre, tipo, importes, ventana, categorías                                                                              | `budgets`, `budget_categories`    | Control de gasto                              | Contrato                                |
| Resumen           | Totales agregados por periodo                                                                                            | `overview`                        | Panel y Finny                                 | Contrato                                |
| Tarjetas          | Nombre, tipo, **últimos 4 dígitos**, saldo, límite                                                                       | `cards`                           | Seguimiento manual (no hay conexión bancaria) | Contrato                                |
| Pagos programados | Nombre, dirección, importe, categoría, frecuencia, próxima fecha, tarjeta                                                | `scheduled_payments`              | Recordatorio y generación de movimientos      | Contrato                                |
| Importaciones     | Clave de idempotencia, hash del payload, contadores y marca de seguimiento de filas                                      | `transaction_import_receipts`     | Evitar duplicados al reimportar               | Contrato                                |
| Familia           | Nombre del grupo, foto, propietario, rol, qué comparte cada miembro                                                      | `groups`, `group_members`         | Función de grupo                              | Contrato + consentimiento del miembro   |
| Invitaciones      | Código, caducidad, quién la creó/aceptó, fechas                                                                          | `group_invites`                   | Unirse a un grupo                             | Contrato                                |
| Recuperación      | Hash del token y caducidad (1 h)                                                                                         | `password_reset_tokens`           | Seguridad de la cuenta                        | Interés legítimo                        |
| Archivos          | Avatares y fotos de familia (`UPLOAD_DIR`), servidos en `/api/media/<nombre aleatorio>` sin sesión                       | disco                             | Mostrar imágenes                              | Contrato                                |
| Exportaciones     | Copia del PDF/XLSX en `UPLOAD_DIR/exports`, 7 días                                                                       | disco                             | Enlace de descarga del correo                 | Contrato                                |
| IA                | Pregunta, últimos 10 mensajes del hilo y respuesta                                                                       | Redis, 1 h (`ai_history`)         | Continuidad de la conversación                | Consentimiento (pendiente)              |
| IA (caché)        | Respuesta por pregunta + contexto, 30 min                                                                                | Redis (`ai_answer`)               | Evitar pagar dos veces la misma consulta      | Consentimiento (pendiente)              |
| Límites de uso    | Contadores en Redis: por IP (límite global de 4 rps), por email (intentos de login) y por usuario (cambio de contraseña) | Redis                             | Antiabuso                                     | Interés legítimo                        |
| Logs              | Email en líneas de envío de correo y en bloqueos de login, errores del proveedor                                         | Winston                           | Operación y diagnóstico                       | Interés legítimo                        |
| Backoffice        | Claves de proveedor IA (cifradas), API keys de apps, campañas, módulos, avisos                                           | tablas `app_*`, `email_campaigns` | Operar el producto                            | Contrato (operador)                     |

**Datos que la política no menciona en absoluto:** foto de perfil, foto y nombre del grupo familiar, últimos 4 dígitos de tarjeta, importaciones de extractos, historial de conversación con Finny, cookies y Analytics, correos transaccionales y de marketing, y los encargados que reciben datos.

---

## 3. Correo: qué sale y con qué base

| Plantilla        | Datos que viajan                               | Se envía cuando             | Respeta preferencias                                                             |
| ---------------- | ---------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------- |
| `welcome`        | Nombre + email + enlace de confirmación (24 h) | Alta con email              | Sí (es parte del alta)                                                           |
| `password-reset` | Email + enlace (1 h)                           | Solicitud de reset          | No consulta `emailNotifications` — correcto para seguridad, pero no está escrito |
| `export-ready`   | Email + nombre del archivo + enlace (7 días)   | Exportación terminada       | Sí: `emailNotifications === false` no envía ni guarda copia                      |
| Campaña          | Email + idioma                                 | Envío manual del backoffice | Sí: solo `marketingEmails === true`                                              |

- El remitente y el proveedor son **Resend**; cada envío le pasa el email del destinatario y el HTML, que en la bienvenida incluye el nombre. Es un tercero fuera del control del usuario y no aparece en la política; falta confirmar su país y la base de la transferencia.
- La campaña incluye una nota («puedes desactivarlos en tu perfil») pero **no un enlace de baja directo ni `List-Unsubscribe`**. GDPR pide que la oposición sea tan fácil como el alta; hoy exige entrar, iniciar sesión y buscar el interruptor.
- `privacy@budgetgenius.com` no coincide con la marca del producto (`mykinyuu`), lo que hace dudar de que el buzón exista y se lea.
- Ya corregido en MYKIN-57: la URL de reset con token dejó de escribirse en el log fuera de desarrollo.

---

## 4. Finny: qué se envía a la IA y a quién

En cada consulta, `AiService` construye el prompt con:

- el **nombre** del usuario;
- el `context` que manda el panel: balance, ingresos, gastos, categoría con más gasto, total gastado y **todos los presupuestos** (nombre, tipo, gastado, asignado);
- la pregunta y los **últimos 10 mensajes** del hilo.

El prompt también interpola `user.overviews`, pero `findById` solo carga `budgets` y `transactions`: esa relación llega como `undefined` y el modelo recibe la cadena «undefined» en esa línea. Es un bug de la plantilla, no una fuga adicional, y conviene quitarlo al tocar el consentimiento.

Eso viaja a un endpoint **compatible con OpenAI configurable por el operador** (base URL y modelo en el backoffice, clave cifrada con `secret-box`). No hay filtro por consentimiento, no hay aviso en la UI de qué se manda, y la política afirma justo lo contrario («nunca se comparten con terceros sin tu consentimiento explícito»). 12.4 y 12.6 son la corrección; el texto de la política debe esperar a que existan para no volver a mentir.

Además, la política dice «entrenamos nuestros modelos con datos anónimos y agregados». **No entrenamos nada**: se delega la inferencia en un tercero. Esa frase debe desaparecer, no matizarse.

---

## 5. Discrepancias entre la política y el código

| #   | Lo que dice la política                                                                              | Lo que hace el código                                                                                                                                                                      | Gravedad | Se corrige en                         |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------- |
| 1   | «Conectas tus cuentas financieras»                                                                   | No hay conexión bancaria: tarjetas y pagos se escriben a mano                                                                                                                              | Alta     | 12.2 (copy)                           |
| 2   | «Utilizamos cifrado de nivel industrial para datos en tránsito y en reposo»                          | TLS en tránsito; en reposo solo están cifradas las claves de proveedor y con bcrypt las contraseñas y refresh tokens. La BD y los archivos dependen del hosting, sin cifrado de aplicación | Alta     | 12.2 + confirmar hosting              |
| 3   | «Procesar y completar transacciones»                                                                 | La app registra movimientos; no mueve dinero ni procesa pagos                                                                                                                              | Media    | 12.2                                  |
| 4   | «Detectar y prevenir actividades fraudulentas»                                                       | No existe antifraude; solo límites de tasa                                                                                                                                                 | Media    | 12.2                                  |
| 5   | «Entrenamos nuestros modelos de IA con datos anónimos y agregados»                                   | No se entrena; se envía el contexto a un proveedor externo                                                                                                                                 | Alta     | 12.2 + 12.6                           |
| 6   | «Tus datos financieros individuales nunca se comparten con terceros sin tu consentimiento explícito» | Finny los envía en cada consulta sin consentimiento; Resend recibe email y nombre                                                                                                          | Alta     | 12.4 / 12.6                           |
| 7   | Silencio sobre correo, fotos, familia, cookies y Analytics                                           | Todo eso existe y trata datos personales                                                                                                                                                   | Alta     | 12.2                                  |
| 8   | Retención «el tiempo necesario», sin plazos                                                          | Plazos reales solo para reset (1 h), exportaciones (7 días) y Finny (1 h); el resto, indefinido                                                                                            | Alta     | 12.2 + job de limpieza                |
| 9   | Derecho de acceso y portabilidad                                                                     | Hay exportación de movimientos (PDF/XLSX) e informe anual, pero nada estructurado de la cuenta: presupuestos, tarjetas, familia o perfil                                                   | Alta     | 12.3                                  |
| 10  | Derecho de supresión                                                                                 | Existe `DELETE /user/:id`, con huecos (ver §6)                                                                                                                                             | Media    | 12.3                                  |
| 11  | Derecho a restringir u oponerse                                                                      | Solo interruptores de correo y de compartir; no hay mecanismo general ni texto que lo explique                                                                                             | Media    | 12.2                                  |
| 12  | No menciona autoridad de control                                                                     | Falta el derecho a reclamar ante la AEPD (o la autoridad que corresponda)                                                                                                                  | Media    | 12.2                                  |
| 13  | Responsable: «My Kinyuu Inc.» en San Francisco, correo `@budgetgenius.com`                           | Producto operado desde España/UE; sin razón social, NIF, dirección real ni contacto de protección de datos                                                                                 | Alta     | Decisión de negocio                   |
| 14  | Alta: «Acepto la política y los términos»                                                            | Una sola casilla enlazando ambos; no se guarda versión, fecha ni aceptación                                                                                                                | Alta     | 12.4 (mismo patrón de consentimiento) |
| 15  | «Última actualización: 15 de mayo de 2023»                                                           | El producto cambió por completo desde entonces                                                                                                                                             | Alta     | 12.2                                  |
| 16  | Cookies: la política de privacidad no las menciona                                                   | Hay política de cookies propia y Analytics es opt-in real (solo con «aceptar todo»)                                                                                                        | Baja     | 12.2 (enlace cruzado)                 |

---

## 6. Derechos: qué existe hoy, de verdad

| Derecho       | Mecanismo actual                                                                  | Estado                                                                      |
| ------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Acceso        | Exportación de movimientos (PDF/XLSX) e informe anual, además de verlos en la app | Parcial: sin presupuestos, tarjetas, familia ni perfil en un mismo archivo  |
| Portabilidad  | Los dos export anteriores, en PDF/XLSX                                            | Parcial: no hay formato estructurado ni cobertura de todos los datos (12.3) |
| Rectificación | Perfil (nombre, apellidos, foto) y ajustes                                        | OK                                                                          |
| Supresión     | `DELETE /user/:id` con cascada                                                    | Parcial, con huecos                                                         |
| Limitación    | —                                                                                 | **No existe**                                                               |
| Oposición     | Interruptores de correo y de compartir                                            | Parcial, sin explicación legal                                              |
| Reclamación   | —                                                                                 | **No descrito**                                                             |

### Qué borra hoy la supresión de cuenta

- Tablas: `user_settings`, `transactions`, `budgets` (con `budget_categories` por CASCADE), `expense_categories`, `overview` y las legacy (`incomes`, `goals`, `saving_goals` si existen).
- Por FK `ON DELETE CASCADE`: `cards`, `scheduled_payments`, `group_members`, `transaction_import_receipts`.
- `groups.ownerId` pasa a `NULL`; si quedan miembros, el siguiente que abra la familia hereda el rol (lo hace `getMine`).

### Qué **no** borra

- **Archivos en disco:** avatar del usuario y fotos de los grupos que administraba. `/api/media/<archivo>` se sirve además con `Cache-Control: immutable, 30d`, así que una copia puede seguir en cachés después del borrado.
- **Grupos huérfanos:** si era el último miembro, el grupo queda con nombre, foto y `ownerId` nulo. `getMine` borra familias vacías, pero solo lo ejecuta un miembro que ya no existe, así que la fila y su foto se quedan.
- **Invitaciones:** `group_invites` no tiene FK hacia `users`; sobreviven con `createdByUserId` / `acceptedByUserId` apuntando a un id que ya no existe.
- **Redis:** el hilo de Finny y las respuestas cacheadas viven hasta 1 h y 30 min después del borrado.
- **Exportaciones:** la poda corre al guardar la siguiente exportación de cualquiera; si nadie vuelve a exportar, la copia de la cuenta borrada se queda para siempre.
- **Logs:** las líneas con email no tienen plazo de borrado definido.

Ninguno de estos huecos es explotable por un tercero, pero contradicen el derecho de supresión que la política promete.

---

## 7. Encargados y transferencias que faltan en la política

| Tercero              | Qué recibe                                                                       | Dónde se configura                         |
| -------------------- | -------------------------------------------------------------------------------- | ------------------------------------------ |
| Resend               | Email, nombre y HTML del mensaje                                                 | `RESEND_API_KEY`, `MAIL_FROM`              |
| Google / Firebase    | Identidad en el acceso con Google; eventos de Analytics solo tras consentimiento | `firebaseConfig`, OAuth                    |
| Proveedor de IA      | Nombre, agregados, presupuestos, pregunta e historial                            | Backoffice (`app_provider_keys`, cifradas) |
| Hosting / BD / Redis | Todo el contenido de las tablas y archivos                                       | Infraestructura                            |

No consta registro de actividades de tratamiento ni cláusulas contractuales tipo, y la política no menciona transferencias internacionales. Falta confirmar el país de cada encargado (Resend y Google operan desde EE. UU.) y declarar la base de la transferencia.

---

## 8. Retención: lo que hay y lo que debería declararse

| Dato                       | Hoy                                         | Propuesta a declarar                               |
| -------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Cuenta y datos financieros | Indefinido mientras exista                  | Mientras la cuenta esté activa + 30 días de gracia |
| Token de reset             | 1 h                                         | 1 h (igual)                                        |
| Confirmación de email      | 24 h                                        | 24 h (igual)                                       |
| Invitaciones de grupo      | 7 días                                      | 7 días (igual)                                     |
| Exportaciones              | 7 días, podadas en la siguiente exportación | 7 días con limpieza programada, no oportunista     |
| Hilo de Finny / caché      | 1 h / 30 min                                | 1 h / 30 min (igual)                               |
| Logs con PII               | Sin plazo                                   | 30 días, y dejar de incluir el email completo      |
| Backups                    | Sin plazo declarado                         | 30 días, documentado                               |

Un job diario que borre exportaciones y archivos huérfanos cierra a la vez el hueco de retención y el de supresión.

---

## 9. Plan de corrección

### P0 — decisiones que bloquean la publicación

1. **Identidad del responsable:** razón social, NIF, domicilio real, país, correo de privacidad y, si aplica, representante en la UE y DPO. Sustituir la dirección de San Francisco y decidir si el correo sigue en `budgetgenius.com` o pasa a `mykinyuu`.
2. **Retirar afirmaciones falsas** antes de tocar el diseño: conexión bancaria, cifrado en reposo a nivel de aplicación, entrenamiento de modelos, antifraude y «nunca compartimos».

### P1 — 12.2 (landing + reescritura de la política)

- Reescribir `/privacy-policy` con: responsable, finalidades y bases legales (tabla), datos por categoría, encargados y transferencias, retención con plazos, derechos y cómo ejercerlos, autoridad de control, menores, cambios y fecha.
- Añadir secciones específicas de **correo** (transaccional vs marketing, cómo darse de baja) e **IA** (qué se envía, a quién, cómo retirar el consentimiento), enlazando a la UI cuando 12.4/12.5 existan.
- Enlazar la política de cookies y explicar Analytics como opt-in.
- Landing: máximo 4–5 tarjetas concisas, con base legal cuando aplique y sin promesas que el código no cumpla (EN y ES).

### P2 — 12.3 (derechos)

- Exportación de cuenta por rango (máx. 3 años) con transacciones, presupuestos y metas: cubre acceso y portabilidad.
- Borrado completo: archivos de avatar y grupo, grupos huérfanos, invitaciones por usuario, claves de Redis y exportaciones de la cuenta; job diario de limpieza.
- Enlazar ambos desde el perfil.

### P3 — 12.4 / 12.5 / 12.6 (IA)

- Registrar consentimiento con fecha, versión del texto y retirada; bloquear el envío al proveedor sin consentimiento y devolver un error claro (el rail ya sabe mostrar estados).
- Mostrar en la UI exactamente qué datos salen (nombre, agregados, presupuestos, pregunta e historial) y quitar del prompt la línea `user.overviews`, que hoy llega como `undefined`.
- Guardar la aceptación de términos/privacidad del alta con versión y fecha, reutilizando el mismo patrón.

### P4 — correo y operación

- Enlace de baja de un clic (o al menos directo al interruptor) en las campañas y cabecera `List-Unsubscribe`.
- Documentar que los avisos de seguridad no dependen de las preferencias.
- Dejar de escribir el email completo en los logs (envíos de correo y bloqueos de login) y fijar su retención.
- Tabla de encargados con país y base de transferencia.

---

## 10. Evidencia y límites

**Leído:** `user`, `user_settings`, `transaction`, `card`, `scheduled_payment`, `group*`, migraciones de grupos/importaciones/receipts, `deleteUserTransactional`, `email-templates.ts`, `AiService` y `ai.controller`, `cookie-consent.ts`, `firebaseConfig.ts`, catálogos `contact.privacy*` (ES), `signup.tsx`, `legal-page-links.tsx`, `MediaController` y el export de movimientos de `transaction.controller`.

**No comprobado:** entrega real en buzón (clave de Resend de solo envío), contratos/regiones de Resend, Google y el proveedor de IA, cifrado del hosting y de backups, y ejecución de ESLint. Las afirmaciones sobre obligaciones legales son propuestas de producto, no dictamen jurídico.

**Ya cerrado y no requiere acción:** URL de reset fuera de los logs (MYKIN-57), claves de proveedor cifradas, contraseñas y refresh tokens con bcrypt, solo últimos 4 dígitos de tarjeta, Analytics solo tras consentimiento explícito.
