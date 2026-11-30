import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { DEFAULT_PROVIDER_MODEL } from './provider-endpoint';

/**
 * Room for the whole failure line: the request (`POST <baseUrl>/chat/…` with a
 * URL of up to 300 characters and a model of up to 120), the HTTP status and a
 * bounded reason. A shorter column let a gateway's HTML error page push the
 * endpoint out, so the operator could not tell which request had failed.
 */
export const PROVIDER_ERROR_MAX_LENGTH = 512;

/**
 * A credential Finny can call its provider with, managed from the backoffice.
 *
 * Rows are tried in `priority` order, so a second key acts as contingency when
 * the first one is rejected or rate-limited. The value is sealed with
 * AES-256-GCM (`secret-box`): the backoffice can reveal it again, but a
 * database dump alone does not expose the provider account.
 */
@Entity('app_provider_keys')
export class AppProviderKey {
  @PrimaryGeneratedColumn()
  id: number;

  /** Human label, e.g. "OpenAI principal" or "Contingencia". */
  @Column({ length: 80 })
  label: string;

  /** Short display name for the provider ("openai", "openrouter", "groq"…). */
  @Column({ length: 32, default: 'openai' })
  provider: string;

  /** Root of an OpenAI-compatible API, e.g. `https://openrouter.ai/api/v1`.
   * Null inherits the deployment endpoint (`OPENAI_BASE_URL` or OpenAI). */
  @Column({ length: 300, name: 'baseUrl', nullable: true })
  baseUrl: string | null;

  /** Model identifier as that provider expects it. */
  @Column({ length: 120, default: DEFAULT_PROVIDER_MODEL })
  model: string;

  /** Bumped whenever the endpoint or the credential changes. Health writes
   * are matched on it so an in-flight result cannot land on a newer config. */
  @Column({ type: 'integer', name: 'configVersion', default: 0 })
  configVersion: number;

  /** `v1:iv:tag:ciphertext` — never the plaintext. */
  @Column({ type: 'text', name: 'encryptedKey' })
  encryptedKey: string;

  /** Last four characters of the plaintext, for at-a-glance identification. */
  @Column({ length: 4, name: 'lastFour' })
  lastFour: string;

  @Column({ type: 'boolean', name: 'isActive', default: true })
  isActive: boolean;

  /** Lower runs first. Ties fall back to creation time. */
  @Column({ type: 'integer', default: 0 })
  priority: number;

  @Column({ type: 'timestamptz', name: 'lastUsedAt', nullable: true })
  lastUsedAt: Date | null;

  @Column({ type: 'timestamptz', name: 'lastFailedAt', nullable: true })
  lastFailedAt: Date | null;

  @Column({
    type: 'varchar',
    length: PROVIDER_ERROR_MAX_LENGTH,
    name: 'lastError',
    nullable: true,
  })
  lastError: string | null;

  /** Whether the last recorded failure was the provider rejecting the
   * credential. Null means the failure predates this column, so the text is
   * the only hint (and a port such as `:4010` is not a 401). */
  @Column({ type: 'boolean', name: 'lastAuthFailure', nullable: true })
  lastAuthFailure: boolean | null;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;
}
