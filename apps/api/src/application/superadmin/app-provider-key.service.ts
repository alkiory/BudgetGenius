import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppProviderKey } from '@domain/superadmin/app-provider-key.entity';
import {
  CreateAppProviderKeyDto,
  UpdateAppProviderKeyDto,
} from './dto/app-provider-key.dto';
import {
  lastFour,
  openSecret,
  sealSecret,
} from '@infrastructure/crypto/secret-box';
import {
  normalizeBaseUrl,
  normalizeModel,
  resolveBaseUrl,
} from '@domain/superadmin/provider-endpoint';

/** Wire shape: the sealed value is replaced by the readable key. */
export type AppProviderKeyView = Omit<AppProviderKey, 'encryptedKey'> & {
  key: string | null;
  /** URL the key would be called at right now, rows without one included. */
  effectiveBaseUrl: string;
};

export interface ResolvedProviderKey {
  id: number | null;
  key: string;
}

const toView = (row: AppProviderKey): AppProviderKeyView => {
  const { encryptedKey, ...rest } = row;
  // `baseUrl: null` means "inherit the deployment endpoint"; the backoffice
  // gets the resolved URL too, so a 404 can be traced to the endpoint that
  // was actually called without reading the container logs.
  return {
    ...rest,
    key: openSecret(encryptedKey),
    effectiveBaseUrl: resolveBaseUrl(row.baseUrl, process.env.OPENAI_BASE_URL),
  };
};

@Injectable()
export class AppProviderKeyService {
  constructor(
    @InjectRepository(AppProviderKey)
    private readonly repo: Repository<AppProviderKey>,
  ) {}

  async findAll(): Promise<AppProviderKeyView[]> {
    const rows = await this.repo.find({
      order: { priority: 'ASC', createdAt: 'ASC' },
    });
    return rows.map(toView);
  }

  async create(dto: CreateAppProviderKeyDto): Promise<AppProviderKeyView> {
    const key = dto.key.trim();
    // Blank stays unset so the row inherits the deployment default instead of
    // pinning OpenAI's endpoint.
    const baseUrl = dto.baseUrl?.trim() ? normalizeBaseUrl(dto.baseUrl) : null;
    // A provider with its own endpoint names models differently
    // (`openai/gpt-4o-mini` on OpenRouter), so OpenAI's default must not be
    // sent there just because the field was left empty.
    if (baseUrl && !dto.model?.trim()) {
      throw new BadRequestException(
        'A model is required when the key has its own endpoint',
      );
    }
    const row = await this.repo.save(
      this.repo.create({
        label: dto.label.trim(),
        provider: dto.provider?.trim() || 'custom',
        baseUrl,
        model: normalizeModel(dto.model),
        encryptedKey: sealSecret(key),
        lastFour: lastFour(key),
        isActive: dto.isActive ?? true,
        priority: dto.priority ?? 0,
      }),
    );
    return toView(row);
  }

  async update(
    id: number,
    dto: UpdateAppProviderKeyDto,
  ): Promise<AppProviderKeyView> {
    const row = await this.findRow(id);
    if (dto.label !== undefined) row.label = dto.label.trim();
    // A recorded rejection belongs to the endpoint that produced it. Pointing
    // the row somewhere else must not leave the old 401 on screen as if it
    // still described this configuration.
    let endpointChanged = false;
    if (dto.provider !== undefined) {
      const provider = dto.provider.trim() || 'custom';
      if (provider !== row.provider) endpointChanged = true;
      row.provider = provider;
    }
    if (dto.baseUrl !== undefined) {
      const baseUrl = dto.baseUrl?.trim()
        ? normalizeBaseUrl(dto.baseUrl)
        : null;
      if (baseUrl && !(dto.model ?? row.model)?.trim()) {
        throw new BadRequestException(
          'A model is required when the key has its own endpoint',
        );
      }
      if (baseUrl !== row.baseUrl) endpointChanged = true;
      row.baseUrl = baseUrl;
    }
    if (dto.model !== undefined) {
      const model = normalizeModel(dto.model);
      if (model !== row.model) endpointChanged = true;
      row.model = model;
    }
    if (dto.priority !== undefined) row.priority = dto.priority;
    if (dto.isActive !== undefined) row.isActive = dto.isActive;
    let credentialChanged = false;
    if (dto.key !== undefined) {
      const key = dto.key.trim();
      row.encryptedKey = sealSecret(key);
      row.lastFour = lastFour(key);
      credentialChanged = true;
    }
    if (endpointChanged || credentialChanged) {
      row.lastFailedAt = null;
      row.lastError = null;
      row.lastAuthFailure = null;
      row.configVersion += 1;
      // `save` only writes columns that differ from the row it read, so a
      // failure recorded between that read and this write would survive with
      // both health fields already null. This statement always writes the
      // reset and the new revision: a failure that wins the race is cleared,
      // and one that lands afterwards no longer matches the revision.
      await this.repo.update(row.id, {
        label: row.label,
        provider: row.provider,
        baseUrl: row.baseUrl,
        model: row.model,
        priority: row.priority,
        isActive: row.isActive,
        encryptedKey: row.encryptedKey,
        lastFour: row.lastFour,
        configVersion: row.configVersion,
        lastFailedAt: null,
        lastError: null,
        lastAuthFailure: null,
      });
      return toView(row);
    }
    return toView(await this.repo.save(row));
  }

  async remove(id: number): Promise<{ deleted: true }> {
    await this.findRow(id);
    await this.repo.delete(id);
    return { deleted: true };
  }

  /**
   * Active credentials in failover order. Undecryptable rows are skipped (they
   * were sealed with a rotated secret) so one stale row cannot break Finny.
   */
  async resolveActive(): Promise<ResolvedProviderKey[]> {
    const rows = await this.repo.find({
      where: { isActive: true },
      order: { priority: 'ASC', createdAt: 'ASC' },
    });
    const resolved: ResolvedProviderKey[] = [];
    for (const row of rows) {
      const key = openSecret(row.encryptedKey);
      if (key) resolved.push({ id: row.id, key });
    }
    return resolved;
  }

  async markUsed(id: number): Promise<void> {
    await this.repo.update(id, { lastUsedAt: new Date(), lastError: null });
  }

  async markFailed(id: number, error: string): Promise<void> {
    await this.repo.update(id, {
      lastFailedAt: new Date(),
      lastError: error.slice(0, 240),
    });
  }

  private async findRow(id: number): Promise<AppProviderKey> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) {
      throw new NotFoundException(`Provider key ${id} not found`);
    }
    return row;
  }
}
