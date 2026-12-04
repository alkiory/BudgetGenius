/**
 * FamilyDemo (10.5) — the family panel controller.
 *
 * The owner creates an invitation and a third person joins, so the visitor sees
 * the whole feature: seats, members, what each one shares and the one-use code.
 * The cursor is simulated (the visitor is watching a demo, not operating the
 * panel); the animation pauses out of view and with reduced motion it paints
 * the final frame.
 *
 * Vanilla by decision (docs/epica-10-landing-interactiva.md §4): no React.
 */
export class FamilyDemo {
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly wrapper: HTMLElement | null;
  private readonly cursor: HTMLElement;
  private readonly inviteEl: HTMLElement;
  private readonly idleEl: HTMLElement;
  private readonly createdEl: HTMLElement;
  private readonly fullEl: HTMLElement;
  private readonly slotEl: HTMLElement;
  private readonly joinedEl: HTMLElement;
  private readonly seatsEl: HTMLElement;

  private readonly initialSeats: number;
  private readonly finalSeats: number;
  private running = false;
  private waiters: Array<() => void> = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.panel = root.querySelector<HTMLElement>(".fam__panel")!;
    this.wrapper = root.closest<HTMLElement>("[data-interactive-module]");
    this.cursor = root.querySelector<HTMLElement>("[data-fam-cursor]")!;
    this.inviteEl = root.querySelector<HTMLElement>("[data-fam-invite]")!;
    this.idleEl = root.querySelector<HTMLElement>("[data-fam-idle]")!;
    this.createdEl = root.querySelector<HTMLElement>("[data-fam-created]")!;
    this.fullEl = root.querySelector<HTMLElement>("[data-fam-full]")!;
    this.slotEl = root.querySelector<HTMLElement>("[data-fam-slot]")!;
    this.joinedEl = root.querySelector<HTMLElement>("[data-fam-joined]")!;
    this.seatsEl = root.querySelector<HTMLElement>("[data-fam-seats]")!;

    this.initialSeats = Number(root.dataset.famInitialSeats ?? 2);
    this.finalSeats = this.initialSeats + 1;

    this.wrapper?.classList.add("is-live");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.cursor.classList.add("is-out");
      this.createInvite();
      this.join();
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

    requestAnimationFrame(() => this.placeCursor(0.2, 0.85));
    void this.run();
  }

  private async run(): Promise<void> {
    for (;;) {
      await this.gate();
      this.reset();

      await this.wait(900);
      await this.gate();
      await this.moveTo(this.inviteEl);
      await this.click(this.inviteEl);
      this.createInvite();
      this.cursor.classList.add("is-out");

      await this.wait(3000);
      await this.gate();
      this.join();

      await this.wait(4200);
    }
  }

  private createInvite(): void {
    this.idleEl.classList.add("is-hidden");
    this.createdEl.classList.remove("is-hidden");
  }

  private join(): void {
    this.slotEl.classList.add("is-hidden");
    this.joinedEl.classList.remove("is-hidden");
    this.seatsEl.textContent = String(this.finalSeats);
    this.fullEl.classList.remove("is-hidden");
    this.root.classList.add("is-done");
  }

  private reset(): void {
    this.idleEl.classList.remove("is-hidden");
    this.createdEl.classList.add("is-hidden");
    this.fullEl.classList.add("is-hidden");
    this.slotEl.classList.remove("is-hidden");
    this.joinedEl.classList.add("is-hidden");
    this.seatsEl.textContent = String(this.initialSeats);
    this.root.classList.remove("is-done");
    this.cursor.classList.remove("is-out");
    this.placeCursor(0.2, 0.85);
  }

  private placeCursor(xRatio: number, yRatio: number): void {
    const x = this.panel.clientWidth * xRatio;
    const y = this.panel.clientHeight * yRatio;
    this.cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  private async moveTo(target: Element): Promise<void> {
    const rootBox = this.panel.getBoundingClientRect();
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
      [{ transform: "scale(1)" }, { transform: "scale(0.94)" }, { transform: "scale(1)" }],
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
