/**
 * DashboardDemo (10.4) — the live dashboard controller.
 *
 * The dashboard receives a deterministic pair of events, an expense and a
 * salary, and every KPI counts to its new value through the landing's
 * `animateNumber`. The recent list keeps a fixed number of rows (one enters,
 * one leaves) and the monthly budget advances inside a fixed track, so the
 * panel never reflows the page (CLS).
 *
 * It runs on its own instead of listening to the transaction demo: the two
 * modules are never on screen together, and 10.4's acceptance explicitly allows
 * an independent loop. When the epic composes them in the Hero (10.7), both can
 * share this controller.
 *
 * Vanilla by decision (docs/epica-10-landing-interactiva.md §4): no React.
 */
import { animateNumber } from "./animate-number";

type EventCopy = {
  concept: string;
  category: string;
  amount: number;
};

type State = {
  balance: number;
  income: number;
  expenses: number;
  budgetSpent: number;
  budgetLimit: number;
};

type Kind = "expense" | "income";

const ROW_LIMIT = 5;
const EXPENSE_ICON = "utensils";
const INCOME_ICON = "trending-up";

export class DashboardDemo {
  private readonly root: HTMLElement;
  private readonly wrapper: HTMLElement | null;
  private readonly currency: Intl.NumberFormat;
  private readonly money: Intl.NumberFormat;
  private readonly initial: State;
  private readonly copy: Record<Kind, EventCopy>;
  private readonly balanceEl: HTMLElement;
  private readonly incomeEl: HTMLElement;
  private readonly expensesEl: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly budgetFillEl: HTMLElement;
  private readonly budgetMetaEl: HTMLElement;
  private readonly locale: string;

  private state: State;
  private running = false;
  private waiters: Array<() => void> = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.wrapper = root.closest<HTMLElement>("[data-interactive-module]");
    this.locale = root.dataset.dbLocale ?? "es-ES";

    this.currency = new Intl.NumberFormat(this.locale, {
      style: "currency",
      currency: "EUR",
    });
    this.money = new Intl.NumberFormat(this.locale, {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 0,
    });

    const read = (key: string, fallback: number): number => {
      const value = Number(root.dataset[key]);
      return Number.isFinite(value) ? value : fallback;
    };

    this.initial = {
      balance: read("dbInitialBalance", 5151),
      income: read("dbInitialIncome", 10050),
      expenses: read("dbInitialExpenses", 4899),
      budgetSpent: read("dbInitialBudgetSpent", 1588),
      budgetLimit: read("dbBudgetLimit", 2000),
    };
    this.state = { ...this.initial };

    this.copy = {
      expense: {
        concept: root.dataset.dbExpenseConcept ?? "",
        category: root.dataset.dbExpenseCategory ?? "",
        amount: read("dbExpenseAmount", 42.5),
      },
      income: {
        concept: root.dataset.dbIncomeConcept ?? "",
        category: root.dataset.dbIncomeCategory ?? "",
        amount: read("dbIncomeAmount", 2150),
      },
    };

    this.balanceEl = root.querySelector<HTMLElement>("[data-db-balance]")!;
    this.incomeEl = root.querySelector<HTMLElement>("[data-db-income]")!;
    this.expensesEl = root.querySelector<HTMLElement>("[data-db-expenses]")!;
    this.listEl = root.querySelector<HTMLElement>("[data-db-list]")!;
    this.budgetFillEl =
      root.querySelector<HTMLElement>("[data-db-budget-fill]")!;
    this.budgetMetaEl =
      root.querySelector<HTMLElement>("[data-db-budget-meta]")!;

    this.wrapper?.classList.add("is-live");

    // Reduced motion: the final frame, no loop and no counting. The shell
    // already reports the control as paused and disables it.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.commit("expense", false);
      this.commit("income", false);
      return;
    }

    this.running = this.wrapper?.dataset.moduleRunning === "true";

    this.wrapper?.addEventListener("module:state", (event) => {
      const detail = (event as CustomEvent<{ running: boolean }>).detail;
      this.running = Boolean(detail?.running);
      if (this.running) {
        const waiters = this.waiters;
        this.waiters = [];
        waiters.forEach((resolve) => resolve());
      }
    });

    void this.run();
  }

  private format = (value: number): string => this.currency.format(value);

  private async run(): Promise<void> {
    for (;;) {
      await this.gate();
      this.reset();

      await this.wait(1400);
      await this.gate();
      this.commit("expense");

      await this.wait(4400);
      await this.gate();
      this.commit("income");

      await this.wait(4400);
      await this.gate();
      await this.fadeReset();
    }
  }

  private commit(kind: Kind, animate = true): void {
    const event = this.copy[kind];
    const next =
      kind === "expense"
        ? {
            ...this.state,
            balance: this.state.balance - event.amount,
            expenses: this.state.expenses + event.amount,
            budgetSpent: this.state.budgetSpent + event.amount,
          }
        : {
            ...this.state,
            balance: this.state.balance + event.amount,
            income: this.state.income + event.amount,
          };

    this.write(next, animate);
    this.addRow(kind);

    if (!animate) return;

    if (kind === "expense") {
      this.pulse("expenses", `-${this.format(event.amount)}`, "out");
    } else {
      this.pulse("income", `+${this.format(event.amount)}`, "in");
    }
  }

  /** Writes a state; `animate` counts from what is currently on screen. */
  private write(next: State, animate: boolean): void {
    const from = this.state;

    if (animate) {
      animateNumber(this.balanceEl, next.balance, {
        from: from.balance,
        format: this.format,
      });
      animateNumber(this.incomeEl, next.income, {
        from: from.income,
        format: this.format,
      });
      animateNumber(this.expensesEl, next.expenses, {
        from: from.expenses,
        format: this.format,
      });
    } else {
      this.balanceEl.textContent = this.format(next.balance);
      this.incomeEl.textContent = this.format(next.income);
      this.expensesEl.textContent = this.format(next.expenses);
    }

    this.state = next;
    this.updateBudget();
  }

  private updateBudget(): void {
    const percent = Math.min(
      100,
      (this.state.budgetSpent / this.state.budgetLimit) * 100,
    );
    this.budgetFillEl.style.width = `${percent}%`;
    this.budgetMetaEl.textContent = `${this.currency.format(
      this.state.budgetSpent,
    )} / ${this.money.format(this.state.budgetLimit)}`;
  }

  private addRow(kind: Kind): void {
    const event = this.copy[kind];

    const row = document.createElement("li");
    row.className = "tx__row tx__row--new";

    const icon = document.createElement("span");
    icon.className = `tx__row-icon tx__row-icon--${
      kind === "expense" ? "food" : "income"
    }`;
    const glyph = document.createElement("animate-icons");
    glyph.setAttribute("name", kind === "expense" ? EXPENSE_ICON : INCOME_ICON);
    glyph.setAttribute("size", "12");
    glyph.setAttribute("is-animated", "false");
    icon.append(glyph);

    const text = document.createElement("span");
    const title = document.createElement("span");
    title.className = "tx__row-title";
    title.textContent = event.concept;
    const meta = document.createElement("span");
    meta.className = "tx__row-meta";
    meta.textContent = `${event.category} · ${this.today()}`;
    text.append(title, meta);

    const amount = document.createElement("span");
    amount.className = `tx__row-amount tx__row-amount--${
      kind === "expense" ? "out" : "in"
    }`;
    amount.textContent = `${kind === "expense" ? "-" : "+"}${this.format(
      event.amount,
    )}`;

    row.append(icon, text, amount);
    this.listEl.prepend(row);

    while (this.listEl.children.length > ROW_LIMIT) {
      this.listEl.lastElementChild?.remove();
    }
  }

  private pulse(key: string, text: string, tone: "in" | "out"): void {
    const badge = this.root.querySelector<HTMLElement>(
      `[data-db-delta="${key}"]`,
    );
    if (!badge) return;

    badge.textContent = text;
    badge.className = `db__delta db__delta--${tone} is-visible`;
    window.setTimeout(() => badge.classList.remove("is-visible"), 2000);
  }

  private today(): string {
    return new Date().toLocaleDateString(this.locale, {
      day: "numeric",
      month: "short",
    });
  }

  /** Back to the first frame, dropping the two rows the loop added. */
  private reset(): void {
    this.root.querySelectorAll(".tx__row--new").forEach((row) => row.remove());
    this.state = { ...this.initial };
    this.write(this.state, false);
  }

  /** A short fade hides the jump back to the initial numbers. */
  private async fadeReset(): Promise<void> {
    const windowEl = this.root.querySelector<HTMLElement>(".tx__window");
    windowEl?.classList.add("is-resetting");
    await this.wait(200);
    this.reset();
    windowEl?.classList.remove("is-resetting");
    await this.wait(240);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  /** Blocks the script while the module is out of view or paused. */
  private async gate(): Promise<void> {
    if (this.running) return;
    await new Promise<void>((resolve) => this.waiters.push(resolve));
  }
}
