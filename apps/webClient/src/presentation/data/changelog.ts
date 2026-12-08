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
    version: "1.38",
    date: "2026-12-08",
    highlight: true,
    title: {
      en: "Your profile tells you when our email cannot reach you",
      es: "Tu perfil te avisa cuando nuestros correos no te llegan",
    },
    description: {
      en: "If an email we send to your address bounces back, your profile now shows it, with the date and whether the rejection was permanent or temporary, so a reset link that never arrives stops looking like a slow server. If you marked one of our emails as spam, the profile says that too and how to keep our notices out of the spam folder.",
      es: "Si un correo que te enviamos rebota, tu perfil te lo dice, con la fecha y si el rechazo fue permanente o temporal, para que un enlace de recuperación que nunca llega deje de parecer un servidor lento. Si marcaste uno de nuestros correos como spam, el perfil también lo indica y explica cómo evitar que nuestros avisos caigan en la carpeta de spam.",
    },
  },
  {
    version: "1.37",
    date: "2026-12-08",
    title: {
      en: "Your family now has its own panel",
      es: "Tu familia ya tiene su propio panel",
    },
    description: {
      en: "Your panel shows your numbers and only your numbers again: joining a family no longer mixes anyone else's movements into your totals, and Informes reads only your own ledger too. When you belong to a family, a Family panel appears in the menu with what its members share: every movement they marked, not just the latest three, and their budgets, which you can open to add an expense. Tick Share with family when you create a budget or a movement and it appears there, and only there; the switches in the family panel decide what that box starts as for new entries. You can also download the whole shared history as PDF or Excel from that panel, with a column that names the member each movement belongs to.",
      es: "Tu panel vuelve a mostrar tus números y solo los tuyos: entrar en una familia ya no mezcla los movimientos de nadie más en tus totales, e Informes también lee solo tus movimientos. Cuando perteneces a una familia, aparece un Panel de la familia en el menú con lo que comparten sus miembros: todos los movimientos que marcaron, no solo los tres últimos, y sus presupuestos, que puedes abrir para añadir un gasto. Marca «Compartir con la familia» al crear un presupuesto o un movimiento y aparecerá ahí, y solo ahí; los interruptores del panel de familia deciden con qué valor empieza esa casilla en lo nuevo. Además puedes descargar todo el historial compartido en PDF o Excel desde ese panel, con una columna que dice de qué miembro es cada movimiento.",
    },
  },
  {
    version: "1.36",
    date: "2026-12-07",
    title: {
      en: "Every movement says whether it is income or expense",
      es: "Cada movimiento dice si es ingreso o gasto",
    },
    description: {
      en: "The movements list and the recent movements card now label each line as Income or Expense, including the lines your family shares with you, so the type no longer depends on the colour or the plus sign. The month pace card also says what it measures: spending against the spending budgets that fall inside this month, yours or shared with you, and never your savings goals. Its info bubble opens with a tap as well as a mouse and links to the complete explanation in the Budgets page, where every rule is written out: which spending counts, how a yearly budget contributes its daily share, how the projected close is worked out, and what stays out.",
      es: "La lista de movimientos y la tarjeta de movimientos recientes ahora etiquetan cada línea como Ingreso o Gasto, también las que tu familia comparte contigo, así que el tipo ya no depende del color ni del signo. La tarjeta de ritmo del mes también aclara qué mide: el gasto frente a los presupuestos de gasto que caen en este mes, tuyos o compartidos contigo, y nunca tus metas de ahorro. Su nube informativa se abre con un toque además de con el ratón y lleva a la explicación completa en la página de Presupuestos, donde queda escrito cada criterio: qué gasto cuenta, cómo aporta un presupuesto anual su parte diaria, cómo se calcula el cierre estimado y qué queda fuera.",
    },
  },
  {
    version: "1.35",
    date: "2026-12-07",
    title: {
      en: "Finny gets out of your way",
      es: "Finny deja de estorbar",
    },
    description: {
      en: "Hide Finny from her chat panel and bring her back with the Call Finny button in the dashboard header; minimizing leaves only the avatar, which keeps its position. Her insights are no longer a permanent side card: one short bubble appears above the avatar after the dashboard has settled, and stays quiet while you chat, drag her, or leave the tab in the background. With reduced motion enabled, the panel opens without the wake animation.",
      es: "Oculta a Finny desde su panel y recupérala con el botón Llamar a Finny de la cabecera del panel; al minimizarla solo queda el avatar, que conserva su posición. Sus avisos ya no son una tarjeta fija al costado: una burbuja breve aparece sobre el avatar cuando el panel se ha asentado y se calla mientras chateas, la arrastras o dejas la pestaña en segundo plano. Si tienes activado el movimiento reducido, el panel se abre sin la animación de despertar.",
    },
  },
  {
    version: "1.34",
    date: "2026-12-07",
    title: {
      en: "Shared budgets respect who created them",
      es: "Los presupuestos compartidos respetan a quien los creó",
    },
    description: {
      en: "When a family member opens a budget someone else created, the app now explains who can edit or delete it, hides those actions, and keeps the contribution buttons available. If an edit is attempted anyway, the message says clearly that only the creator can change the structure, while you can still add expenses.",
      es: "Cuando un miembro de la familia abre un presupuesto creado por otra persona, la app ahora explica quién puede editarlo o eliminarlo, oculta esas acciones y mantiene disponibles los botones para aportar. Si aun así se intenta editar, el mensaje dice claramente que solo el creador puede cambiar la estructura, mientras tú puedes seguir añadiendo gastos.",
    },
  },
  {
    version: "1.33",
    date: "2026-12-06",
    title: {
      en: "Your dashboard now follows the month",
      es: "Tu panel ahora sigue el mes",
    },
    description: {
      en: "The dashboard now shows only the current month, so the cards and the category breakdown answer the question you ask every day: how is this month going? Your complete history is still one click away in Reports, where you can choose This month, This quarter, This year or All time and see the accumulated balance. If you share a family, both screens use the same shared movements and the same currency, so their totals agree, and when another member adds, edits or deletes a shared movement or budget, the screens you have open update without reloading. The new month pace card compares the month's spending with the part of your budgets that falls inside the month — yearly budgets included — and shows how many days are left and where the month will close, while the budget widget now puts the budgets closest to their limit first and shows the real overage instead of stopping at 100%. Destructive actions now ask in the app's own dialog, and notifications use the same surfaces as the rest of the app in both themes.",
      es: "El panel ahora muestra solo el mes en curso, para que las tarjetas y el desglose por categoría respondan a la pregunta de cada día: cómo va este mes. Tu histórico completo sigue a un clic en Informes, donde puedes elegir Este mes, Este trimestre, Este año o Todo el tiempo y ver el balance acumulado. Si compartes familia, ambas pantallas usan los mismos movimientos compartidos y la misma moneda, así que sus totales coinciden, y cuando otra persona añade, edita o borra un movimiento o un presupuesto compartido, las pantallas que tengas abiertas se actualizan sin recargar. La nueva tarjeta de ritmo del mes compara el gasto del mes con la parte de tus presupuestos que corresponde a este mes —también con presupuestos anuales—, muestra cuántos días quedan y dónde cerrará; el widget de presupuestos pone primero los que están más cerca de su límite y muestra el exceso real en lugar de quedarse en el 100%. Las acciones destructivas ahora se confirman en el diálogo de la app y los avisos usan las mismas superficies que el resto de la app en ambos temas.",
    },
  },
  {
    version: "1.32",
    date: "2026-12-06",
    title: {
      en: "Family money in your currency",
      es: "El dinero de tu familia, en tu moneda",
    },
    description: {
      en: "When a relative saves amounts in another currency, the dashboard, lists and budgets now show them converted into yours, with a short note explaining the conversion and where the public exchange rates come from. If the rate service is late, the app tells you whether it used the last available rate or an estimate, so a converted number never appears as if it were today's. The family owner can also remove someone from the family, and the privacy, cookie and terms pages now share the same website design.",
      es: "Cuando alguien de tu familia guarda importes en otra moneda, el panel, las listas y los presupuestos los muestran convertidos a la tuya, con una nota breve que explica la conversión y de dónde salen los tipos de cambio públicos. Si el servicio de tipos tarda, la app te dice si usó la última tasa disponible o una estimación, para que un importe convertido nunca parezca el de hoy. Además, el propietario de la familia puede eliminar a un miembro, y las páginas de privacidad, cookies y términos comparten ahora el diseño de la web.",
    },
  },
  {
    version: "1.31",
    date: "2026-12-06",
    title: {
      en: "Finny asks first, and your data is yours to take",
      es: "Finny pregunta primero y tus datos son tuyos",
    },
    description: {
      en: "Finny now stays off until you allow it in Profile → Privacy and consent. There you can see exactly what is sent, withdraw permission at any moment, and download up to three years of transactions, budgets and goals as CSV, PDF or Excel. We also rewrote the privacy policy and the landing cards so they describe what the app really does, with the legal basis for each use.",
      es: "Finny ahora permanece apagada hasta que la permitas en Perfil → Privacidad y consentimiento. Allí puedes ver exactamente qué se envía, retirar el permiso en cualquier momento y descargar hasta tres años de movimientos, presupuestos y metas en CSV, PDF o Excel. También reescribimos la política de privacidad y las tarjetas de la landing para que describan lo que la app hace de verdad, con la base legal de cada uso.",
    },
  },
  {
    version: "1.30",
    date: "2026-12-05",
    title: {
      en: "Your exports can also arrive by email",
      es: "Tus exportaciones también pueden llegarte por correo",
    },
    description: {
      en: "When you export your transactions or the yearly report, the file downloads as before and we also send you an email with a link to it, so you can open it later from another device. The link works for 7 days. If you turn off email notifications in your profile, we stop sending these messages and only the download remains.",
      es: "Cuando exportas tus movimientos o el informe anual, el archivo se descarga como siempre y además te enviamos un correo con un enlace al mismo archivo, para que puedas abrirlo más tarde desde otro dispositivo. El enlace funciona durante 7 días. Si desactivas las notificaciones por correo en tu perfil, dejamos de enviar estos mensajes y solo queda la descarga.",
    },
  },
  {
    version: "1.29",
    date: "2026-12-05",
    title: {
      en: "A welcome email that confirms your address",
      es: "Un correo de bienvenida que confirma tu dirección",
    },
    description: {
      en: "When you create an account with your email and password, we now send you a welcome message with a button to confirm that the address is yours. The link works for 24 hours, and opening it takes you back to the app with the confirmation already done. The message goes out once, when the account is created; if it does not arrive, your account keeps working as before.",
      es: "Cuando creas una cuenta con tu correo y contraseña, ahora te enviamos un mensaje de bienvenida con un botón para confirmar que la dirección es tuya. El enlace funciona durante 24 horas y, al abrirlo, vuelves a la app con la confirmación ya hecha. El mensaje se envía una sola vez, al crear la cuenta; si no llega, tu cuenta sigue funcionando igual.",
    },
  },
  {
    version: "1.28",
    date: "2026-12-03",
    title: {
      en: "New features, easier to find",
      es: "Nuevas funciones, más fáciles de encontrar",
    },
    description: {
      en: "Family, Cards and Scheduled payments now show a New label in the menu and on their page until you open them for the first time. After a visit, the label is remembered on that device and does not come back, so it only points to what you have not seen yet.",
      es: "Familia, Tarjetas y Pagos programados muestran ahora un distintivo Nuevo en el menú y en su página hasta que los abras por primera vez. Después de visitarlos, el distintivo se recuerda en ese dispositivo y no vuelve a aparecer, así que solo señala lo que aún no has visto.",
    },
  },
  {
    version: "1.27",
    date: "2026-12-03",
    title: {
      en: "A limit of four cards",
      es: "Un límite de cuatro tarjetas",
    },
    description: {
      en: "Your account can now hold up to four cards in total, whether they are debit or credit. When you reach that number, the add button tells you so. If you need to add another, remove cards until you are below four; cards you already have are never deleted for you.",
      es: "Tu cuenta puede tener ahora hasta cuatro tarjetas en total, sean de débito o de crédito. Cuando llegues a esa cifra, el botón de añadir te lo indica. Si necesitas añadir otra, elimina tarjetas hasta quedarte por debajo de cuatro; las que ya tengas nunca se borran solas.",
    },
  },
  {
    version: "1.26",
    date: "2026-12-03",
    title: {
      en: "Your notification choices now stay saved",
      es: "Tus preferencias de notificaciones ya se guardan",
    },
    description: {
      en: "The notification switches in your profile were forgetting what you chose every time the page reloaded. They are now stored in your account, so they will be respected in the emails we send. We do not send email alerts yet, and push notifications are shown as coming soon: the app does not deliver them yet, and we would rather not offer a switch that does nothing.",
      es: "Los interruptores de notificaciones de tu perfil olvidaban lo que elegías cada vez que la página se recargaba. Ahora se guardan en tu cuenta, así que se respetarán en los correos que enviemos. Todavía no enviamos alertas por correo, y las notificaciones push aparecen como próximamente: la app aún no las entrega y preferimos no ofrecer un interruptor que no hace nada.",
    },
  },
  {
    version: "1.25",
    date: "2026-12-03",
    title: {
      en: "A paid payment now shows up in your movements",
      es: "Un pago realizado ya aparece en tus movimientos",
    },
    description: {
      en: "When you mark a scheduled payment as done, My Kinyuu now records it as a movement with the date it was due and the category you chose for it. That means it counts in your transactions, your reports, your budgets and the balance on your dashboard, not only on the card. You pick the category when you create the payment, and marking the same one twice is no longer possible, so a double tap can never charge you twice.",
      es: "Cuando marcas un pago programado como realizado, My Kinyuu lo apunta ahora como un movimiento con la fecha que tocaba y la categoría que elegiste. Así cuenta en tus movimientos, tus informes, tus presupuestos y el balance de tu panel, no solo en la tarjeta. La categoría la eliges al crear el pago, y ya no se puede marcar dos veces el mismo, de modo que un doble toque nunca te cobra dos veces.",
    },
  },
  {
    version: "1.24",
    date: "2026-12-03",
    title: {
      en: "Take your transactions with you",
      es: "Llévate tus movimientos contigo",
    },
    description: {
      en: "The transactions list now has an Export button: it downloads what you are seeing, in PDF or Excel, with the dates, categories and amounts you had filtered. The file opens with the date, description, category, member and amount of every row, and in the app you can send it straight to Drive, your files or wherever you keep it.",
      es: "La lista de movimientos tiene ahora un botón Exportar: descarga lo que estás viendo, en PDF o Excel, con las fechas, categorías e importes que hayas filtrado. El archivo trae la fecha, la descripción, la categoría, el miembro y el importe de cada fila, y en la app puedes enviarlo directamente a Drive, a tus archivos o donde lo guardes.",
    },
  },
  {
    version: "1.23",
    date: "2026-12-02",
    featureKey: "payments",
    title: {
      en: "The payments that come back, with their date",
      es: "Los pagos que vuelven, con su fecha",
    },
    description: {
      en: "There is a new Scheduled payments section for everything that repeats: card bills, services, subscriptions and your payroll. You type in the concept, whether it is money going out or coming in, how much, how often and when it is next due, and you can attach one of your cards. When the day arrives, mark it as done: if a card is attached, its balance moves on its own, and the panel sets the next date for you and shows what is due in the next 30 days. Nothing connects to your bank.",
      es: "Hay una sección nueva de Pagos programados para todo lo que se repite: recibos de tarjeta, servicios, suscripciones y tu nómina. Escribes el concepto, si es dinero que sale o que entra, cuánto, cada cuánto y cuándo toca la próxima vez, y puedes asociar una de tus tarjetas. Cuando llega el día, márcalo como realizado: si tiene tarjeta asociada, su saldo se mueve solo, y el panel te pone la fecha siguiente y te enseña lo que toca en los próximos 30 días. No se conecta con tu banco.",
    },
  },
  {
    version: "1.22",
    date: "2026-12-02",
    featureKey: "cards",
    title: {
      en: "Your cards, with their balance in sight",
      es: "Tus tarjetas, con su saldo a la vista",
    },
    description: {
      en: "There is a new Cards section where you type in your debit and credit cards yourself: a name, the last four digits, what you have available and, on credit cards, the limit the bank approved. You can edit any of those figures whenever you like and remove a card when you stop using it. Nothing connects to your bank, so the numbers are yours to keep up to date.",
      es: "Hay una sección nueva de Tarjetas donde tú mismo añades tus tarjetas de débito y crédito: un nombre, los últimos cuatro dígitos, lo que tienes disponible y, en las de crédito, el límite que aprobó el banco. Puedes editar cualquiera de esos datos cuando quieras y quitar una tarjeta cuando dejes de usarla. No se conecta con tu banco, así que los números los mantienes tú al día.",
    },
  },
  {
    version: "1.21",
    date: "2026-12-02",
    title: {
      en: "Invite with a QR and make it yours with a photo",
      es: "Invita con un QR y ponle tu foto",
    },
    description: {
      en: "The family panel now turns every invitation into a QR and a link: the other person scans it or opens it, picks what they want to share and joins. Both devices see the new member and their choices right away, and changes made by anyone appear without reloading. Your profile also lets you add a photo, which shows next to your name across the app and next to your row in the family. The family itself can have a photo too, and whoever created it can change it from the panel.",
      es: "El panel de familia convierte ahora cada invitación en un QR y un enlace: la otra persona lo escanea o lo abre, elige qué quiere compartir y entra. Los dos dispositivos ven al instante al nuevo miembro y lo que comparte, y los cambios de cualquiera aparecen sin recargar. Además, en tu perfil puedes añadir una foto, que se muestra junto a tu nombre en toda la app y en tu fila de la familia. La familia también puede tener su propia foto, y quien la creó puede cambiarla desde el panel.",
    },
  },
  {
    version: "1.20",
    date: "2026-12-02",
    featureKey: "family",
    title: {
      en: "Your family, in one panel",
      es: "Tu familia, en un solo panel",
    },
    description: {
      en: "You can now create a family inside My Kinyuu and invite up to two more people with a one-use code. Each person decides separately whether to share their transactions and their budgets, sees what the others share, changes it whenever they like and can leave at any time. In the shared lists, every line now says whose it is.",
      es: "Ya puedes crear una familia dentro de My Kinyuu e invitar hasta a dos personas más con un código de un solo uso. Cada una decide por separado si comparte sus transacciones y sus presupuestos, ve lo que comparten los demás, lo cambia cuando quiere y puede salir en cualquier momento. En las listas compartidas, cada fila dice ahora de quién es.",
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
