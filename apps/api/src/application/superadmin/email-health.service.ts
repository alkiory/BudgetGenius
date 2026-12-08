import { Injectable } from '@nestjs/common';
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
 * Read-only on purpose: the operator acts on a specific account with the
 * existing tools, and a mislabeled bulk "clean" would hide a real bounce.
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
    };
  }
}
