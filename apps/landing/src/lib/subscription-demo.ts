/**
 * SubscriptionDemo (10.6) — the scheduled payments controller.
 *
 * The cursor marks the due subscription as done: the row turns paid, the card
 * balance counts down with `animateNumber`, the 30-day total shrinks and the
 * next date replaces the due label. Pauses out of view; reduced motion paints
 * the paid frame; no brand names or network calls.
 *
 * Vanilla by the 10.1 decision; amounts are handled in cents so the count never
 * drifts on decimals.
 */
import { animateNumber } from "./animate-number";

const INITIAL_BALANCE = 124_000;
const FINAL_BALANCE = 122_401;
const INITIAL_TOTAL = 3_599;
const FINAL_TOTAL = 2_000;

export class SubscriptionDemo {
  private readonly root: HTMLElement;
  private readonly wrapper: HTMLElement | null;
  private readonly cursor: HTMLElement;
  private readonly rowEl: HTMLElement;
  private readonly payEl: HTMLElement;
  private readonly pendingEl: HTMLElement;
  private readonly balanceEl: HTMLElement;
  private readonly totalEl: HTMLElement;

  private readonly format: (cents: number) => string;
  private readonly initialPending: string;
  private readonly pendingOne: string;

  private running = false;
  private waiters: Array<() => void> = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.wrapper = root.closest<HTMLElement>("[data-interactive-module]");
    this.cursor = root.querySelector<HTMLElement>("[data-sub-cursor]")!;
    this.rowEl = root.querySelector<HTMLElement>("[data-sub-row]")!;
    this.payEl = root.querySelector<HTMLElement>("[data-sub-pay]")!;
    this.pendingEl = root.querySelector<HTMLElement>("[data-sub-pending]")!;
    this.balanceEl = root.querySelector<HTMLElement>("[data-sub-balance]")!;
    this.totalEl = root.querySelector<HTMLElement>("[data-sub-total]")!;

    const locale = root.dataset.subLocale ?? "es-ES";
    const currency = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "EUR",
    });
    this.format = (cents) => currency.format(cents / 100);
    this.initialPending = this.pendingEl.textContent ?? "";
    this.pendingOne = root.dataset.subPendingOne ?? this.initialPending;

    this.wrapper?.classList.add("is-live");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.cursor.classList.add("is-out");
      this.pay();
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

    requestAnimationFrame(() => this.placeCursor(0.12, 0.9));
    void this.run();
  }

  private async run(): Promise<void> {
    for (;;) {
      await this.gate();
      this.reset();

      await this.wait(900);
      await this.gate();
      await this.moveTo(this.payEl);
      await this.click(this.payEl);
      this.pay();
      this.cursor.classList.add("is-out");

      await this.wait(4200);
    }
  }

  private pay(): void {
    this.rowEl.classList.add("is-paid");
    this.pendingEl.textContent = this.pendingOne;
    animateNumber(this.balanceEl, FINAL_BALANCE, {
      from: INITIAL_BALANCE,
      duration: 800,
      format: this.format,
    });
    animateNumber(this.totalEl, FINAL_TOTAL, {
      from: INITIAL_TOTAL,
      duration: 700,
      format: this.format,
    });
  }

  private reset(): void {
    this.rowEl.classList.remove("is-paid");
    this.pendingEl.textContent = this.initialPending;
    animateNumber(this.balanceEl, INITIAL_BALANCE, {
      duration: 0,
      format: this.format,
    });
    animateNumber(this.totalEl, INITIAL_TOTAL, {
      duration: 0,
      format: this.format,
    });
    this.cursor.classList.remove("is-out");
    this.placeCursor(0.12, 0.9);
  }

  private placeCursor(xRatio: number, yRatio: number): void {
    const x = this.root.clientWidth * xRatio;
    const y = this.root.clientHeight * yRatio;
    this.cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  private async moveTo(target: Element): Promise<void> {
    const rootBox = this.root.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    if (!box.width || !box.height) return;

    const clamp = (value: number, max: number) =>
      Math.min(Math.max(value, 0), Math.max(max - 12, 0));
    const from = this.cursor.style.transform || "translate3d(0px, 0px, 0)";
    const to = `translate3d(${clamp(
      box.left - rootBox.left + box.width * 0.55,
      rootBox.width,
    )}px, ${clamp(
      box.top - rootBox.top + box.height * 0.62,
      rootBox.height,
    )}px, 0)`;

    const animation = this.cursor.animate(
      [{ transform: from }, { transform: to }],
      {
        duration: 620,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      },
    );

    await animation.finished.catch(() => undefined);
    this.cursor.style.transform = to;
    animation.cancel();
  }

  private async click(target: Element): Promise<void> {
    target.animate(
      [
        { transform: "scale(1)" },
        { transform: "scale(0.94)" },
        { transform: "scale(1)" },
      ],
      { duration: 240, easing: "ease-out" },
    );
    await this.wait(160);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async gate(): Promise<void> {
    if (this.running) return;
    await new Promise<void>((resolve) => this.waiters.push(resolve));
  }
}
