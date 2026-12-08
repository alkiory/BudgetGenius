import { Injectable, NotFoundException } from '@nestjs/common';
import {
  EmailHealthAccountRow,
  EmailHealthRepository,
} from '@adapters/superadmin/persistence/email-health.repository';

/** One account with a deliverability problem, as the backoffice renders it. */
export interface EmailHealthAccount {
  id: number;
  email: string;
  name: string;
  surname: string | null;
  /** When Resend last reported a bounce; cleared by a later delivery. */
  bouncedAt: string | null;
  /** `Permanent` or `Transient`, as Resend labels it. */
  bounceType: string | null;
  complainedAt: string | null;
  /** False once the operator (or the account) turned marketing email off. */
  marketingEmails: boolean;
  /**
   * Subject of the campaign that produced this bounce or complaint. Null when
   * the event came from account mail (a reset link) or the message id was not
   * one of ours.
   */
  lastCampaign: string | null;
}

export interface EmailHealthReport {
  counts: { bounced: number; complained: number; accounts: number };
  accounts: EmailHealthAccount[];
}

const toIso = (value: Date | string | null): string | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/**
 * Email health for the backoffice (11.8).
 *
 * The webhook already records every bounce and complaint in the log, where
 * nobody looks until a reset link is reported missing. This turns the same
 * data into a list: which accounts are currently unreachable and which ones
 * marked us as spam, with the counters on top.
 *
 * Two operator actions live here, both per account and never in bulk: clear a
 * bounce that is no longer true, and turn marketing email off for an address
 * that complained. A bulk "clean" would hide a real bounce; these are the two
 * decisions an operator actually makes while reading the list.
 */
@Injectable()
export class EmailHealthService {
  constructor(private readonly emailHealth: EmailHealthRepository) {}

  async getReport(): Promise<EmailHealthReport> {
    const [rows, counts] = await Promise.all([
      this.emailHealth.findAccountsWithIssues(),
      this.emailHealth.countIssues(),
    ]);

    return {
      counts,
      accounts: rows.map((row) => this.toAccount(row)),
    };
  }

  /** Clears the bounce on one account; the list decides what "done" means. */
  async clearBounce(id: number): Promise<{ ok: true; id: number }> {
    await this.requireAccount(id);
    await this.emailHealth.clearBounce(id);
    return { ok: true, id };
  }

  /** Turns campaign email off for one account. */
  async optOutMarketing(id: number): Promise<{ ok: true; id: number }> {
    await this.requireAccount(id);
    await this.emailHealth.disableMarketing(id);
    return { ok: true, id };
  }

  private async requireAccount(id: number): Promise<void> {
    const found = await this.emailHealth.findAccountId(id);
    if (found === null) {
      // Same answer for "never existed" and "deleted since the list loaded":
      // the operator only needs to reload.
      throw new NotFoundException('Account not found');
    }
  }

  private toAccount(row: EmailHealthAccountRow): EmailHealthAccount {
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      surname: row.surname ?? null,
      bouncedAt: toIso(row.bouncedAt),
      bounceType: row.bounceType ?? null,
      complainedAt: toIso(row.complainedAt),
      marketingEmails: Boolean(row.marketingEmails),
      lastCampaign: row.campaignSubject ?? null,
    };
  }
}
