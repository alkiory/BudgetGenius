import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';

/** Local date as `YYYY-MM-DD`, the format `nextDueDate` is stored in. */
export const todayIso = (date = new Date()): string =>
  date.toISOString().slice(0, 10);

export interface AutomationSummary {
  paid: number;
  failed: number;
  skipped: number;
  /** True when a previous sweep was still running and this one did nothing. */
  busy: boolean;
}

/**
 * 4.5 — runs scheduled payments and collections by itself.
 *
 * The sweep is a guard, not a source of truth: each occurrence is claimed in
 * the database before anything moves, so a second API instance (or a slow
 * sweep overlapping the next one) cannot charge twice. It catches up: a
 * schedule several days late is executed day by day, oldest first, until it
 * is current again, which covers users who did not open the app for a while.
 *
 * A payment that cannot be covered stops its own catch-up and keeps its due
 * date. It is retried once a day, not on every sweep: in between there is no
 * new information, only the same failing check.
 */
@Injectable()
export class ScheduledPaymentAutomationService
  implements OnModuleInit, OnModuleDestroy
{
  /** Fifteen minutes: short enough to feel automatic, cheap enough per user. */
  static readonly SWEEP_INTERVAL_MS = 15 * 60 * 1000;

  /** Ceiling per sweep so one huge backlog cannot hold the process. */
  static readonly MAX_SCHEDULES_PER_SWEEP = 500;

  /** How many missed occurrences one schedule may catch up in a single sweep. */
  static readonly MAX_OCCURRENCES_PER_SCHEDULE = 24;

  private timer: NodeJS.Timeout | null = null;
  private kickoff: NodeJS.Timeout | null = null;
  private running = false;
  private readonly logger = new Logger(ScheduledPaymentAutomationService.name);

  constructor(private readonly repo: ScheduledPaymentRepository) {}

  onModuleInit(): void {
    // Tests instantiate the service directly; a timer there would leak into
    // unrelated suites and hit a database that is not running.
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) {
      return;
    }
    const sweep = () =>
      void this.runDue().catch((error) =>
        this.logger.error(
          `Scheduled payment sweep failed: ${(error as Error).message}`,
        ),
      );

    // Once shortly after boot, then on the interval: a restart after a deploy
    // catches up the days the service was down without waiting a full cycle.
    this.kickoff = setTimeout(sweep, 10_000);
    this.kickoff.unref?.();
    this.timer = setInterval(sweep, ScheduledPaymentAutomationService.SWEEP_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
    if (this.kickoff) {
      clearTimeout(this.kickoff);
    }
  }

  /**
   * Executes every occurrence that is due on or before `today`. Re-entrant
   * calls in the same process return at once instead of stacking sweeps.
   */
  async runDue(today: string = todayIso()): Promise<AutomationSummary> {
    if (this.running) {
      return { paid: 0, failed: 0, skipped: 0, busy: true };
    }
    this.running = true;

    const summary: AutomationSummary = {
      paid: 0,
      failed: 0,
      skipped: 0,
      busy: false,
    };

    try {
      const due = await this.repo.findDue(
        today,
        ScheduledPaymentAutomationService.MAX_SCHEDULES_PER_SWEEP,
      );

      for (const schedule of due) {
        for (
          let attempt = 0;
          attempt <
          ScheduledPaymentAutomationService.MAX_OCCURRENCES_PER_SCHEDULE;
          attempt++
        ) {
          const result = await this.repo.executeDueOccurrence({
            userId: schedule.userId,
            paymentId: schedule.id,
            today,
          });

          if (result.status === 'paid') {
            summary.paid++;
            continue;
          }
          if (result.status === 'failed') {
            summary.failed++;
            break;
          }
          summary.skipped++;
          break;
        }
      }

      if (summary.paid > 0 || summary.failed > 0) {
        this.logger.log(
          `Scheduled payments: ${summary.paid} paid, ${summary.failed} failed, ${summary.skipped} skipped`,
        );
      }
      return summary;
    } finally {
      this.running = false;
    }
  }
}
