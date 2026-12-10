// ────────────────────────────────────────────────────────────────────
//  HOW TO ADD A NEW CHANGELOG ENTRY (read this first)
//
//  1. Copy the entry at the BOTTOM of this array (the "Where we started"
//     one is the neutral template — copy that one for fresh-from-scratch
//     entries).
//  2. Set `version` to the new minor (e.g. "1.7").
//  3. Set `date` to today's ISO date (YYYY-MM-DD).
//  4. Write `title` and `description` in BOTH English and Spanish.
//     description MUST be user-language: "what you can now do", never
//     implementation jargon. No "GitHub", no "API", no "parity", no
//     "locale" — describe the benefit.
//  5. PUT YOUR NEW ENTRY AT THE TOP of the array — newest first.
//  6. Set `highlight: true` ONLY on the most recent material change.
//     On the next release, move the flag to the new top entry and
//     remove it from the previous one — only one highlighted at a time.
//     The "new" pill is per visitor: /changelog marks every version
//     newer than the one they last saw, and uses `highlight` only as
//     the first-visit announcement.
//
//  Save the file. The /changelog page updates automatically — no JSX
//  edits, no i18n JSON edits, no extra wiring.
// ────────────────────────────────────────────────────────────────────

import type { FeatureKey } from "@presentation/utils/featureSeen";

/**
 * A string pre-translated for both supported languages. The
 * `/changelog` page picks the right field at render time using the
 * `i18n.language` value (`en` or anything starting with `es`).
 */
export type LocalizedString = {
  en: string;
  es: string;
};

/**
 * One release entry. The page renders a vertical timeline ordered by
 * array index (newest first). Date is ISO so the page can format it
 * through `Intl.DateTimeFormat(i18n.language, …)` for locale-accurate
 * display — never pre-format the date string in this file, otherwise
 * Spanish users would see English month abbreviations.
 */
export interface ChangelogEntry {
  /** Semantic version — displayed as `v{version}` in the timeline pill. Use major.minor only. */
  version: string;
  /** ISO date YYYY-MM-DD. Drives the `<time dateTime>` attribute for SEO + a11y. */
  date: string;
  /** Short, plain-language title. ≤ 60 chars if you can. */
  title: LocalizedString;
  /** One short paragraph describing the BENEFIT, not the implementation. Jargon-free. */
  description: LocalizedString;
  /** Feature badge key introduced by this release, when it has one. */
  featureKey?: FeatureKey;
  /**
   * Marks the release announced to first-time visitors. The "new" pill is
   * per visitor: `/changelog` also badges every version newer than the one
   * they last saw. Keep it on the newest entry only.
   */
  highlight?: boolean;
}

/**
 * Source of truth for the public `/changelog` timeline. Newest first.
 * Adding an entry is a single-block edit at the top of this array —
 * see the comment block above.
 */
export const changelog: ChangelogEntry[] = [
  {
    version: "1.24",
    date: "2026-12-10",
    highlight: true,
    title: {
      en: "Budgets and sign-in explain themselves",
      es: "Presupuestos y acceso se explican solos",
    },
    description: {
      en: "When you add your own money to a budget category, the amount now shows up in your movements and counts for the dates of that budget, even if those dates have already passed. The delete button on a category now says what it deletes, so it no longer looks like it removes your contribution. When sign-in fails, you read one sentence that says what happened instead of a long technical message, and the emails My Kinyuu sends you (welcome and password reset) open it at its current address. Each card can now also pick one of its own colors (cyan, purple, blue, green, orange or pink) instead of the debit/credit default.",
      es: "Cuando añades tu propio dinero a una categoría de un presupuesto, el importe aparece en tus movimientos y cuenta para las fechas de ese presupuesto, aunque esas fechas ya hayan pasado. El botón de borrar de una categoría ahora dice qué borra, así que ya no parece que elimina tu aporte. Cuando el acceso falla, lees una sola frase que explica qué pasó en lugar de un mensaje técnico largo, y los correos que te envía My Kinyuu (bienvenida y restablecer contraseña) lo abren en su dirección actual. Cada tarjeta también puede tener un color propio (cian, púrpura, azul, verde, naranja o rosa) en lugar del color por defecto del tipo.",
    },
  },
  {
    version: "1.23",
    date: "2026-12-10",
    title: {
      en: "Your contributions are easy to correct",
      es: "Tus aportes se corrigen fácil",
    },
    description: {
      en: "Open a budget category and tap “Show your contributions” to see the money you put in, newest first. Edit one and the difference leaves your card, or comes back to it when you lower it, and the budget moves with it. If the card cannot cover the new amount, the change is refused whole, so the card and the budget always agree.",
      es: "Abre una categoría de un presupuesto y pulsa «Ver tus aportes» para ver el dinero que pusiste, del más reciente al más antiguo. Edita uno y la diferencia sale de tu tarjeta, o vuelve a ella si lo bajas, y el presupuesto se mueve con él. Si la tarjeta no cubre el nuevo importe, el cambio se rechaza entero, así que la tarjeta y el presupuesto siempre cuadran.",
    },
  },
  {
    version: "1.22",
    date: "2026-12-10",
    title: {
      en: "Saving now leaves your account",
      es: "Ahorrar ahora sale de tu cuenta",
    },
    description: {
      en: "When you add money to a savings goal, you now choose which card pays it: the amount leaves that card, the goal grows, and the movement is saved with the card and the date you picked. This also works in a shared budget: what you add comes out of your own card and counts for everyone. If you later edit or delete that movement, the money goes back to the card. If the card cannot cover it, nothing is charged and the goal stays as it was, so you can pick another card or add money first.",
      es: "Cuando añades dinero a una meta de ahorro ahora eliges con qué tarjeta pagarlo: el importe sale de esa tarjeta, la meta crece y el movimiento queda guardado con la tarjeta y la fecha que elegiste. También funciona en un presupuesto compartido: lo que aportas sale de tu tarjeta y cuenta para todos. Si después editas o borras ese movimiento, el dinero vuelve a la tarjeta. Si la tarjeta no lo cubre, no se cobra nada y la meta se queda como estaba, para que elijas otra tarjeta o añadas dinero primero.",
    },
  },
  {
    version: "1.21",
    date: "2026-12-10",
    title: {
      en: "Scheduled payments run on their own",
      es: "Los pagos programados se ejecutan solos",
    },
    description: {
      en: "Bills, subscriptions and payroll set up as scheduled payments now go through on their due date without you pressing anything: the amount is added to your movements and the card you linked moves with it, and the next date is set for the following period. If you did not open My Kinyuu for a while, each missed date is applied in order. When the card cannot cover a payment, nothing is charged: the payment stays pending and the list tells you that funds are missing for that day.",
      es: "Las facturas, suscripciones y la nómina que programas ahora se ejecutan en su fecha sin que pulses nada: el importe se apunta en tus movimientos, la tarjeta que elegiste se actualiza y la próxima fecha queda puesta para el siguiente periodo. Si no abriste My Kinyuu durante días, cada fecha pendiente se aplica en orden. Cuando la tarjeta no cubre un pago no se cobra nada: la programación sigue pendiente y la lista te avisa de que falta saldo para ese día.",
    },
  },
  {
    version: "1.20",
    date: "2026-12-08",
    featureKey: "family",
    title: {
      en: "Family, cards, payments and exports, all at once",
      es: "Familia, tarjetas, pagos y exportaciones, todo a la vez",
    },
    description: {
      en: "Everything that grew on develop now ships together. Create a family and invite up to two people with a QR code, decide what each member shares, add photos, convert shared amounts into your currency, and export the shared history. Add your debit and credit cards and set up recurring payments that post to your movements. The dashboard now follows the current month, with a pace card and budgets ordered by urgency. Export transactions as PDF or Excel and receive them by email too, download up to three years of data, and get a welcome email to confirm your address. Finny stays off until you allow it and can be hidden or summoned; cookie and notification choices are remembered; and your profile warns you if our email cannot reach you.",
      es: "Todo lo que creció en develop ahora se publica junto. Crea una familia e invita hasta a dos personas con un código QR, decide qué comparte cada miembro, añade fotos, convierte los importes compartidos a tu moneda y exporta el historial compartido. Añade tus tarjetas de débito y crédito y programa pagos recurrentes que se apuntan en tus movimientos. El panel ahora sigue el mes en curso, con tarjeta de ritmo y presupuestos ordenados por urgencia. Exporta movimientos en PDF o Excel y recíbelos también por correo, descarga hasta tres años de datos y recibe un correo de bienvenida para confirmar tu dirección. Finny permanece apagada hasta que la permitas y se puede ocultar o llamar; las preferencias de cookies y notificaciones se recuerdan; y tu perfil te avisa si nuestros correos no te llegan.",
    },
  },
  {
    version: "1.19",
    date: "2026-12-02",
    title: {
      en: "You choose which cookies stay",
      es: "Tú eliges qué cookies se quedan",
    },
    description: {
      en: "The first time you open My Kinyuu you now see a short cookie notice, on the website and inside the app, with links to the privacy, cookie and terms pages. Accept everything or only what is essential: either way you stay signed in, your answer is remembered on that device, and with the essential choice Analytics stays off. If you change your mind, the cookie policy page has a “Review my cookie choice” button that brings the notice back.",
      es: "La primera vez que abres My Kinyuu ves ahora un aviso breve de cookies, tanto en la web como dentro de la app, con enlaces a privacidad, cookies y términos. Puedes aceptarlo todo o solo lo esencial: en ambos casos la sesión sigue funcionando, tu respuesta se recuerda en ese dispositivo y con la opción esencial Analytics queda apagado. Si cambias de opinión, la política de cookies tiene un botón «Revisar mi elección de cookies» que vuelve a mostrar el aviso.",
    },
  },
  {
    version: "1.18",
    date: "2026-12-02",
    title: {
      en: "A new name: My Kinyuu",
      es: "Un nombre nuevo: My Kinyuu",
    },
    description: {
      en: "The app you use for your money is now called My Kinyuu. Everything stays where it was — your transactions, your budgets, your goals and Finny — and nothing about how it works changes; only the name moves on to the app’s next step.",
      es: "La app que usas para tu dinero ahora se llama My Kinyuu. Todo sigue donde estaba — tus transacciones, tus presupuestos, tus metas y Finny — y no cambia nada de cómo funciona; solo el nombre avanza con el siguiente paso de la app.",
    },
  },
  {
    version: "1.17",
    date: "2026-12-01",
    title: {
      en: "Finny’s answers are easier to read",
      es: "Las respuestas de Finny se leen mejor",
    },
    description: {
      en: "When you ask Finny something, the parts of the answer now arrive as real headings, with the key figures in bold and short lists you can scan, instead of the asterisks and dashes of the raw text; a one-line answer stays one line. The conversation also uses a larger typeface, so the panel reads comfortably on a phone as well as on a wide screen.",
      es: "Cuando le preguntas algo a Finny, las partes de la respuesta llegan como títulos de verdad, con las cifras clave en negrita y listas cortas que se leen de un vistazo, en lugar de los asteriscos y guiones del texto sin formato; una respuesta de una línea sigue siendo una línea. La conversación además usa una letra más grande, así que el panel se lee cómodo tanto en el móvil como en una pantalla grande.",
    },
  },
  {
    version: "1.16",
    date: "2026-12-01",
    title: {
      en: "Your bank statements come in as they are",
      es: "Tus extractos del banco entran tal cual",
    },
    description: {
      en: "You can now import a sheet with only the date, the establishment or concept, and the amount, like the exports your bank gives you: those amounts are recorded as expenses, land in the Other category, and you can reassign them whenever you like. Headers that join two names with a slash are also recognised.",
      es: "Ya puedes importar una hoja con solo la fecha, el establecimiento o concepto y el importe, como los extractos que te da el banco: esos importes se registran como gastos, entran en la categoría «Other» y los reclasificas cuando quieras. También se reconocen los encabezados que unen dos nombres con una barra.",
    },
  },
  {
    version: "1.14",
    date: "2026-11-28",
    title: {
      en: "Your edits wait for the connection",
      es: "Tus cambios esperan a la conexión",
    },
    description: {
      en: "Saving while offline no longer loses anything: the change waits and goes out when the connection returns, and your edits to the same record always arrive in the order you made them. An import you send twice still counts once, and the app waits its turn instead of insisting on a server that is struggling.",
      es: "Guardar sin conexión ya no pierde nada: el cambio espera y sale cuando vuelve la conexión, y los cambios sobre un mismo registro llegan siempre en el orden en que los hiciste. Una importación enviada dos veces sigue contando una sola vez, y la app espera su turno en lugar de insistirle a un servidor que está teniendo problemas.",
    },
  },
  {
    version: "1.13",
    date: "2026-11-27",
    title: {
      en: "The Android app updates itself",
      es: "La app de Android se actualiza sola",
    },
    description: {
      en: "When we publish a version, BudgetGenius tells you inside the app and installs it with Android's own installer, so you no longer download it from the browser or look for it in your Downloads folder. Changing your password now also ends access on your other devices, and signing out clears whatever was left half finished.",
      es: "Cuando publicamos una versión, BudgetGenius te lo dice dentro de la app y la instala con el instalador de Android, así que ya no tienes que descargarla desde el navegador ni buscarla en Descargas. Además, cambiar la contraseña ahora cierra el acceso en tus otros dispositivos y cerrar sesión borra lo que quedaba a medias.",
    },
  },
  {
    version: "1.12",
    date: "2026-11-26",
    title: {
      en: "A guide for every screen, and savings you can watch grow",
      es: "Una guía para cada pantalla y ahorros que ves crecer",
    },
    description: {
      en: "The category picker now offers only the usual categories, so you stop scrolling, and the guided tour explains every page. The new catalogue brings guided modules such as the Emergency fund: its calculator reads your real expenses, and every contribution becomes a dated savings transaction. Edit or delete one and the goal follows, while savings stay out of your spending totals.",
      es: "El selector de categorías ahora muestra solo las habituales, así dejas de hacer scroll, y el recorrido guiado explica cada página. El nuevo catálogo trae módulos guiados como el Fondo de emergencia: su calculadora lee tus gastos reales y cada aporte queda como una transacción de ahorro con su fecha. Edítalo o bórralo y la meta se ajusta, mientras el ahorro no cuenta como gasto.",
    },
  },
  {
    version: "1.11",
    date: "2026-11-25",
    title: {
      en: "A livelier interface, down to the details",
      es: "Una interfaz más viva, hasta en los detalles",
    },
    description: {
      en: "Icons across the app and the site now animate when you hover or focus the card, button, or link that holds them, and the new typeface makes every screen easier to read. The creator’s name in the footer also answers your cursor with a small animated coffee cup.",
      es: "Los iconos de la app y de la web ahora se animan al pasar el cursor o enfocar la tarjeta, el botón o el enlace que los contiene, y la nueva tipografía hace que cada pantalla se lea mejor. El nombre del creador en el pie de página también responde a tu cursor con una pequeña taza de café animada.",
    },
  },
  {
    version: "1.10",
    date: "2026-11-24",
    title: {
      en: "Every expense lands in the right budget",
      es: "Cada gasto cae en el presupuesto correcto",
    },
    description: {
      en: "Expenses are linked to a budget category automatically, and when a row can’t be matched you get a short review list to assign it yourself, so totals never drift. Importing the same file twice no longer duplicates anything. The dashboard also wears a calmer new look with clearer loading states.",
      es: "Los gastos se vinculan automáticamente a una categoría del presupuesto y, cuando una fila no se puede asociar, aparece una breve lista de revisión para asignarla tú, así los totales no se desvían. Importar el mismo archivo dos veces ya no duplica nada. El panel también estrena un look más sereno, con estados de carga más claros.",
    },
  },
  {
    version: "1.9",
    date: "2026-11-23",
    title: {
      en: "Your account and data, better protected",
      es: "Tu cuenta y tus datos, mejor protegidos",
    },
    description: {
      en: "On the web, your session no longer keeps tokens in local storage — it relies on secure cookies instead. Account responses only include the fields the app needs, every request passes stricter security rules, and emails are stored in a single normalised form so signing in works regardless of capitalization.",
      es: "En la web, tu sesión ya no guarda tokens en el almacenamiento local — usa cookies seguras. Las respuestas de tu cuenta solo incluyen los campos que la app necesita, cada petición pasa reglas de seguridad más estrictas y los correos se guardan en una única forma normalizada, así que iniciar sesión funciona sin importar las mayúsculas.",
    },
  },
  {
    version: "1.8",
    date: "2026-11-13",
    title: {
      en: "Clearer numbers, simpler forms, and budgets that fit",
      es: "Números más claros, formularios más simples y presupuestos a tu medida",
    },
    description: {
      en: "Everything works in your own currency (€, $ or COP) without external conversions, and dashboard figures always show two decimals. Transaction forms now include a date field and keep your data when you switch types. You can choose between a spending budget and a savings goal, bring in transactions from your finance exports, and read reports for the period you select.",
      es: "Todo funciona en tu propia moneda (€, $ o COP) sin conversiones externas, y las cifras del panel muestran siempre dos decimales. Los formularios de movimientos incluyen fecha y conservan tus datos al cambiar de tipo. Puedes elegir entre un presupuesto de gasto y una meta de ahorro, importar movimientos desde tus archivos financieros y consultar informes del período que selecciones.",
    },
  },
  {
    version: "1.7",
    date: "2026-07-01",
    title: {
      en: "A smoother start and safer account deletion",
      es: "Un comienzo más fluido y una eliminación de cuenta más segura",
    },
    description: {
      en: "When you create your account, BudgetGenius asks for your timezone, your preferred currency, and your language — so everything is ready from your first session. The delete-account confirmation button also responds the moment you type the phrase — capitalization or stray spaces no longer block it.",
      es: "Al crear tu cuenta, BudgetGenius te pregunta tu zona horaria, tu moneda preferida y tu idioma — así todo está listo desde tu primera sesión. Además, el botón de confirmación para eliminar tu cuenta responde en cuanto escribes la frase — mayúsculas iniciales o espacios extra ya no lo bloquean.",
    },
  },
  {
    version: "1.6",
    date: "2026-06-30",
    title: {
      en: "Android app is now available",
      es: "La app para Android ya está disponible",
    },
    description: {
      en: "You can now install BudgetGenius on your Android phone. Get the same BudgetGenius you use on the web, optimized for your phone. The iOS version is on the way.",
      es: "Ahora puedes instalar BudgetGenius en tu teléfono Android. Disfruta de la misma experiencia que ya conoces en la web, ahora optimizada para tu móvil. La versión para iOS viene en camino.",
    },
  },
  {
    version: "1.4",
    date: "2026-06-27",
    title: {
      en: "Easier amounts and mixed currencies",
      es: "Montos más fáciles y monedas combinadas",
    },
    description: {
      en: "Type your amounts however you naturally write them — a comma or a period for decimals is understood and saved correctly. You can also use different currencies in different categories, so each one reflects the money you actually spend.",
      es: "Escribe tus montos como los escribes normalmente — la coma o el punto decimal se entienden y se guardan correctamente. También puedes usar distintas monedas en tus categorías, para que cada una refleje el dinero que realmente gastas.",
    },
  },
  {
    version: "1.3",
    date: "2026-06-26",
    title: {
      en: "Stay signed in on your phone",
      es: "Mantente conectado en tu teléfono",
    },
    description: {
      en: "Sign in once and you're set. Your session stays active when you reopen the app, even if you've been offline for a few minutes.",
      es: "Inicia sesión una vez y listo. Tu sesión sigue activa cuando vuelves a abrir la app, incluso si estuviste sin conexión por unos minutos.",
    },
  },
  {
    version: "1.2",
    date: "2026-06-26",
    title: {
      en: "Sign in with Google in one tap",
      es: "Entra con Google en un toque",
    },
    description: {
      en: "Sign in with your Google account directly from the app — quick, in just a couple of taps, with no extra steps.",
      es: "Entra con tu cuenta de Google directamente desde la app — rápido, en un par de toques, sin pasos extra.",
    },
  },
  {
    version: "1.0",
    date: "2026-06-25",
    title: {
      en: "Where we started",
      es: "Donde empezamos",
    },
    description: {
      en: "Track income, plan budgets, hit your goals, and chat with Finny — all in one place, 100% free, no card required.",
      es: "Registra ingresos, planifica presupuestos, alcanza tus metas y conversa con Finny — todo en un mismo lugar, 100% gratis, sin tarjeta.",
    },
  },
];
