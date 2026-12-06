import { UserService } from '@application/user/user.service';
import { LoggingService } from '@infrastructure/log/logger.service';
import { RedisService } from '@infrastructure/config/redis.service';
import {
  AppProviderKey,
  PROVIDER_ERROR_MAX_LENGTH,
} from '@domain/superadmin/app-provider-key.entity';
import {
  normalizeModel,
  resolveBaseUrl,
} from '@domain/superadmin/provider-endpoint';
import { openSecret } from '@infrastructure/crypto/secret-box';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import OpenAI from 'openai';
import { Repository } from 'typeorm';

/** Raised when Finny cannot run because of its own configuration. The
 * controller maps it to a 503 with a machine-readable code so the rail can
 * show setup instructions instead of a generic failure message. */
export type FinnyConfigErrorCode = 'FINNY_NOT_CONFIGURED' | 'FINNY_INVALID_KEY';

/** Why Finny cannot answer right now, as reported by `GET /ai/status`. */
export type FinnyStatusReason = FinnyConfigErrorCode | 'FINNY_PROVIDER_ERROR';

export interface FinnyStatusView {
  available: boolean;
  reason: FinnyStatusReason | null;
  /** False until the user enables Finny in Profile → Privacy and consent. */
  consent: boolean;
  /** When the current consent state was recorded, if ever. */
  consentAt: string | null;
  checkedAt: string;
}

/** Operator-only snapshot: includes credential inventory, never consent
 * (the backoffice manages keys, not a user's permission). */
export interface FinnyAdminStatusView {
  available: boolean;
  reason: FinnyStatusReason | null;
  checkedAt: string;
  /** Active credentials, in the order Finny would try them. */
  activeKeys: number;
  /** Label of the credential the next prompt would use, if any is healthy. */
  firstKey: string | null;
}

/** How long a recorded provider failure keeps a key out of the healthy set. */
const FAILURE_WINDOW_MS = 15 * 60_000;

/** A repeated question with unchanged data reuses the answer already paid for.
 * The context hash is part of the cache key, and a hit only counts while that
 * exchange is still the latest turn of the thread — see `isLatestExchange`.
 */
const ANSWER_CACHE_TTL_SECONDS = 30 * 60;

export class FinnyConfigError extends Error {
  constructor(
    readonly code: FinnyConfigErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FinnyConfigError';
  }
}

/**
 * Raised when a prompt arrives without the user's explicit permission. The
 * controller maps it to a 403 with a machine-readable code, and the rail shows
 * the consent prompt instead of a generic failure.
 */
export class AiConsentRequiredError extends Error {
  constructor() {
    super('Finny needs your permission before it can receive your data.');
    this.name = 'AiConsentRequiredError';
  }
}

interface ProviderCandidate {
  /** Backoffice row id. */
  id: number;
  key: string;
  /** OpenAI-compatible endpoint this credential belongs to. */
  baseUrl: string;
  /** Model identifier that endpoint expects. */
  model: string;
  /** Configuration revision, so a health update never lands on a newer edit. */
  configVersion: number;
  /** Row label, shown to the superadmin when a key is reporting its state. */
  label: string;
  lastFailedAt: Date | null;
  /** The last recorded failure was the provider rejecting the credential. */
  authFailure: boolean;
}

@Injectable()
export class AiService {
  private readonly clients = new Map<string, OpenAI>();
  private readonly HISTORY_PREFIX = 'ai_history:';
  private readonly ANSWER_PREFIX = 'ai_answer:';
  private readonly MAX_HISTORY_MESSAGES = 10; // Guardamos 5 vueltas (User + AI)

  constructor(
    private readonly logger: LoggingService,
    private readonly userService: UserService,
    private readonly redis: RedisService,
    @InjectRepository(AppProviderKey)
    private readonly providerKeys: Repository<AppProviderKey>,
  ) {}

  async analyzeFinancialData(
    userId: number,
    userQuery: string,
    contextData?: any,
  ): Promise<string> {
    // The account is checked before anything else: a token that outlives the
    // account it was issued for must not reach Finny, not even through a reply
    // cached before the deletion. `existsById` raises on a failed query, so a
    // database hiccup cannot read as a deleted account.
    if (!(await this.userService.existsById(userId))) {
      throw new UnauthorizedException('Account no longer exists.');
    }

    // Consent is checked before the provider keys, the thread or the answer
    // cache: without it, nothing about this user is read for the model, and a
    // reply cached before a withdrawal can never be served afterwards.
    const consent = await this.userService.getAiConsent(userId);
    if (!consent.granted) {
      throw new AiConsentRequiredError();
    }

    const candidates = await this.resolveKeys();
    if (candidates.length === 0) {
      throw new FinnyConfigError(
        'FINNY_NOT_CONFIGURED',
        'Finny is not configured. Add a provider key in the backoffice.',
      );
    }

    // 1. Recuperar historial de Redis
    const history = await this.getHistory(userId);

    // A repeated question against the same figures returns the stored answer
    // instead of paying the provider twice. Only the exchange the provider
    // already answered as its latest turn may be replayed: with another topic
    // in between, the transcript no longer matches the reply, so the same words
    // would come back with the figures of the old subject and the next
    // follow-up would be read against the wrong turn.
    const answerCacheKey = this.answerCacheKey(userId, userQuery, contextData);
    const cachedAnswer = await this.readCachedAnswer(answerCacheKey);
    if (
      cachedAnswer &&
      this.isLatestExchange(history, userQuery, cachedAnswer)
    ) {
      // The thread is left untouched: this exchange is already at its end.
      return cachedAnswer;
    }

    // 2. Construir el System Prompt dinámico
    const systemPrompt = this.buildSystemPrompt(contextData);

    // 3. Preparar el array de mensajes (Formato estándar para GPT/Gemini/Claude)
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: userQuery },
    ];

    let sawAuthError = false;
    let lastError: any = null;

    // 4. Failover: the first active key in the backoffice wins; a rejected,
    // rate-limited or unreachable key is recorded and the next one is tried.
    for (const candidate of candidates) {
      try {
        const aiResponse = await this.callOpenAI(
          messages,
          candidate.key,
          candidate.baseUrl,
          candidate.model,
        );
        await this.saveToHistory(userId, userQuery, aiResponse);
        void this.cacheAnswer(answerCacheKey, aiResponse);
        void this.providerKeys
          .update(
            { id: candidate.id, configVersion: candidate.configVersion },
            {
              lastUsedAt: new Date(),
              lastFailedAt: null,
              lastError: null,
              lastAuthFailure: null,
            },
          )
          .catch(() => undefined);
        return aiResponse;
      } catch (error) {
        lastError = error;
        if (isProviderAuthError(error)) sawAuthError = true;
        const failure = describeProviderFailure(
          error,
          candidate.baseUrl,
          candidate.model,
        );
        this.logger.warn(
          `🚨 Finny provider key ${candidate.id} failed: ${failure}`,
        );
        // Matched on the row as it was read: an endpoint edited while this
        // request was in flight must not inherit the previous endpoint's 401.
        void this.providerKeys
          .update(
            { id: candidate.id, configVersion: candidate.configVersion },
            {
              lastFailedAt: new Date(),
              lastError: failure,
              // Stored with the diagnostic: inferring it from the text made a
              // gateway on `:4010` look like a rejected credential.
              lastAuthFailure: isProviderAuthError(error),
            },
          )
          .catch(() => undefined);
      }
    }

    if (sawAuthError) {
      this.logger.error(
        '🚨 Every configured Finny provider key was rejected. Update them in the backoffice.',
      );
      throw new FinnyConfigError(
        'FINNY_INVALID_KEY',
        'The Finny API key was rejected by the provider.',
      );
    }

    this.logger.error(
      `🚨 AI Service Error: ${(lastError as Error)?.message ?? lastError}`,
    );
    return "I'm having trouble connecting right now. / Estoy teniendo problemas para conectarme ahora mismo.";
  }

  /**
   * Snapshot for the rail and the backoffice: whether the next prompt has a
   * credential that is not known to be failing. Expiry is not predictable
   * from an API key, so a key only counts as failed once the provider
   * rejected it; the failover below keeps the next key in line.
   */
  async getStatus(userId: number): Promise<FinnyStatusView> {
    const [{ available, reason, checkedAt }, consent] = await Promise.all([
      this.getAdminStatus(),
      // A settings row that cannot be read must not block the rail from
      // telling the user Finny is available: consent simply stays off.
      this.userService
        .getAiConsent(userId)
        .catch(() => ({ granted: false, at: null as Date | null })),
    ]);
    // Regular users only learn whether Finny can answer, never which
    // credential it would use: labels and key suffixes are operator data.
    return {
      available,
      reason,
      consent: consent.granted,
      consentAt:
        consent.at instanceof Date
          ? consent.at.toISOString()
          : consent.at ?? null,
      checkedAt,
    };
  }

  /**
   * Grant or withdraw Finny's permission. A withdrawal also deletes the
   * conversation and every cached answer for the account, so turning Finny
   * off does not leave the data behind for the rest of its TTL.
   */
  async setConsent(userId: number, granted: boolean) {
    const settings = await this.userService.setAiConsent(userId, granted);
    if (!granted) {
      await this.clearUserHistory(userId);
    }
    return settings;
  }

  /** Best effort: the permission is already stored and the gate above blocks
   * new reads, so a Redis outage must not turn a withdrawal into an error. */
  private async clearUserHistory(userId: number): Promise<void> {
    try {
      const answerKeys = await this.redis.keys(
        `${this.ANSWER_PREFIX}${userId}:*`,
      );
      await Promise.all(
        [...answerKeys, `${this.HISTORY_PREFIX}${userId}`].map((key) =>
          this.redis.delete(key),
        ),
      );
    } catch (error) {
      this.logger.warn(
        `Could not clear Finny's data for user ${userId}: ${
          (error as Error).message
        }`,
      );
    }
  }

  async getAdminStatus(): Promise<FinnyAdminStatusView> {
    const candidates = await this.resolveKeys();
    const checkedAt = new Date().toISOString();

    if (candidates.length === 0) {
      return {
        available: false,
        reason: 'FINNY_NOT_CONFIGURED',
        activeKeys: 0,
        firstKey: null,
        checkedAt,
      };
    }

    const cutoff = Date.now() - FAILURE_WINDOW_MS;
    const isHealthy = (candidate: ProviderCandidate) =>
      !candidate.lastFailedAt || candidate.lastFailedAt.getTime() < cutoff;
    const firstHealthy = candidates.find(isHealthy);

    if (firstHealthy) {
      return {
        available: true,
        reason: null,
        activeKeys: candidates.length,
        firstKey: firstHealthy.label,
        checkedAt,
      };
    }

    return {
      available: false,
      reason: candidates.every((candidate) => candidate.authFailure)
        ? 'FINNY_INVALID_KEY'
        : 'FINNY_PROVIDER_ERROR',
      activeKeys: candidates.length,
      firstKey: null,
      checkedAt,
    };
  }

  /**
   * Backoffice keys in priority order. They are the only source: nothing is
   * read from the server environment, so every credential is rotated from the
   * backoffice without a redeploy. A missing table (API booted before the
   * migration) simply yields no candidates and is reported as not configured.
   */
  private async resolveKeys(): Promise<ProviderCandidate[]> {
    const candidates: ProviderCandidate[] = [];
    try {
      const rows = await this.providerKeys.find({
        where: { isActive: true },
        order: { priority: 'ASC', createdAt: 'ASC' },
      });
      for (const row of rows) {
        const key = openSecret(row.encryptedKey);
        if (!key) continue;
        candidates.push({
          id: row.id,
          key,
          // Unset rows inherit OPENAI_BASE_URL, the setting the SDK used to
          // read on its own, so a gateway deployment keeps its endpoint.
          baseUrl: resolveBaseUrl(row.baseUrl, process.env.OPENAI_BASE_URL),
          model: normalizeModel(row.model),
          configVersion: row.configVersion ?? 0,
          label: `${row.label} ···${row.lastFour}`,
          lastFailedAt: row.lastFailedAt,
          // Rows written before the classification existed carry null there,
          // so only those fall back to the wording.
          authFailure: row.lastAuthFailure ?? looksLikeAuthError(row.lastError),
        });
      }
    } catch (error) {
      this.logger.warn(
        `Could not read backoffice provider keys: ${(error as Error).message}`,
      );
    }

    return candidates;
  }

  private buildSystemPrompt(financialData: any): string {
    return `
    You are "Finny," a smart and empathetic financial assistant. 
    
    **CRITICAL RULES:**
    1. **Bilingual:** Always detect the user's language (English or Spanish) and respond in the same language. 
       - If they ask in Spanish, respond in Spanish.
       - If they ask in English, respond in English.
    2. **Persona:** Professional yet friendly. Use "tú" in Spanish.
    3. **Scope:** Only personal finances within the app.
    4. **Formatting:** Answer in short, clean Markdown for a narrow chat panel:
       - Start with one or two sentences that answer directly: no preamble, no restating the question.
       - Then at most 3 sections, each with a short "### " heading and one to three short sentences or "- " bullets.
       - Use **bold** only for the key label or number of a line, like "- **Balance:** -305,00 €".
       - Never use tables, code blocks, nested lists, stacked "---" separators, or more than one emoji in the whole answer.
       - Keep the same units the context uses and do not invent figures that are not there.
       - Finish with at most one short question or a single next step. Stay under ~150 words unless the user asks for detail.
    5. **Privacy:** Do not mention specific sensitive ID numbers, just trends and summaries.

    **Context shared by the app:**
    - Totals and budgets the user can see: ${JSON.stringify(financialData)}

    **Forbidden:** No specific stock advice. No predictions. Always add a small disclaimer if suggesting the investment module.

    If the conversation history already contains an answer to the same question, do not repeat it: say what changed, or answer the new angle only.
    `;
  }

  // --- Lógica de Historial (Redis) ---
  private async getHistory(userId: number): Promise<any[]> {
    const key = `${this.HISTORY_PREFIX}${userId}`;
    let data: string | null;
    try {
      data = await this.redis.get(key);
    } catch (error) {
      // Without the thread the provider loses its context, but the answer the
      // user is waiting for must still be produced.
      this.logger.warn(
        `Could not read Finny's thread: ${(error as Error).message}`,
      );
      return [];
    }
    if (!data) return [];
    try {
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      // A value from an older shape must not turn every prompt into a 500:
      // drop it and start a fresh thread.
      void this.redis.delete(key).catch(() => undefined);
      return [];
    }
  }

  private async saveToHistory(
    userId: number,
    userQuery: string,
    aiResponse: string,
  ) {
    try {
      const history = await this.getHistory(userId);
      history.push({ role: 'user', content: userQuery });
      history.push({ role: 'assistant', content: aiResponse });

      // Mantener solo los últimos N mensajes
      const trimmedHistory = history.slice(-this.MAX_HISTORY_MESSAGES);
      await this.redis.set(
        `${this.HISTORY_PREFIX}${userId}`,
        JSON.stringify(trimmedHistory),
        3600, // Expira en 1 hora de inactividad
      );
    } catch (error) {
      // The reply already exists: losing the thread costs the next turn its
      // context, not this answer, and must not be mistaken for a provider fault.
      this.logger.warn(
        `Could not save Finny's thread: ${(error as Error).message}`,
      );
    }
  }

  /**
   * True when the provider's latest turn is this same question answered the
   * same way, which is the only exchange a cached reply can stand in for without
   * the thread and the answer disagreeing. The answer is compared too: the same
   * question asked against other figures is a different exchange.
   */
  private isLatestExchange(
    history: any[],
    userQuery: string,
    cachedAnswer: string,
  ): boolean {
    if (history.length < 2) return false;
    const [question, answer] = history.slice(-2);
    return (
      question?.role === 'user' &&
      answer?.role === 'assistant' &&
      normalizeQuestion(String(question.content ?? '')) ===
        normalizeQuestion(userQuery) &&
      String(answer.content ?? '').trim() === cachedAnswer.trim()
    );
  }

  // --- Caché de respuestas (Redis) ---
  private answerCacheKey(
    userId: number,
    userQuery: string,
    contextData: unknown,
  ): string {
    const fingerprint = createHash('sha256')
      .update(
        `${normalizeQuestion(userQuery)}\n${stableStringify(contextData)}`,
      )
      .digest('hex');
    return `${this.ANSWER_PREFIX}${userId}:${fingerprint}`;
  }

  /** A Redis outage may cost a provider call; it must never cost the answer. */
  private async readCachedAnswer(key: string): Promise<string | null> {
    try {
      const cached = await this.redis.get(key);
      return cached && cached.trim().length > 0 ? cached : null;
    } catch {
      return null;
    }
  }

  private async cacheAnswer(key: string, answer: string): Promise<void> {
    try {
      await this.redis.set(key, answer, ANSWER_CACHE_TTL_SECONDS);
    } catch {
      // Best effort: the answer was already produced and returned.
    }
  }

  // --- Proveedor (cualquier API compatible con OpenAI) ---
  private async callOpenAI(
    messages: any[],
    apiKey: string,
    baseUrl: string,
    model: string,
  ): Promise<string> {
    // A client is bound to one endpoint, so the cache key includes both: the
    // same key value can legitimately live on two providers.
    const cacheKey = `${baseUrl}|${apiKey}`;
    let client = this.clients.get(cacheKey);
    if (!client) {
      client = new OpenAI({ apiKey, baseURL: baseUrl });
      this.clients.set(cacheKey, client);
    }
    // No sampling temperature: several selectable Chat Completions models
    // reject the parameter, and a rejected request would fail over instead of
    // answering with the model the operator picked.
    const response = await client.chat.completions.create({
      model,
      messages: messages,
    });
    return response.choices[0].message?.content || '';
  }
}

/** Same question, different spacing or casing: the stored answer still fits. */
function normalizeQuestion(question: string): string {
  return question.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Key-order-independent JSON, so the same figures hash to the same cache key
 * even when the rail builds the context object in a different order. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
  return `{${entries.join(',')}}`;
}

/**
 * One line an operator can act on. The SDK's own message is often just
 * `404 Not Found`, which does not say which URL and model were called; the
 * endpoint is what tells a wrong base URL (an extra `/chat/completions`, a
 * missing `/v1`) from a wrong model. The `lastError` column stores this line
 * too, so the backoffice shows it next to the failing key, not only the
 * container logs.
 *
 * The request comes first on purpose: the column is bounded and the SDK puts
 * a non-JSON error body (a gateway's whole HTML 404 page) in `message`, so a
 * headline written first would consume the budget and cut the endpoint off.
 */
export function describeProviderFailure(
  error: any,
  baseUrl: string,
  model: string,
): string {
  const request = `POST ${baseUrl.replace(
    /\/+$/,
    '',
  )}/chat/completions (model ${model})`;
  const status =
    typeof error?.status === 'number' ? `HTTP ${error.status}` : null;
  const reason = providerExplanation(error);
  return [request, status, reason]
    .filter(Boolean)
    .join(' · ')
    .slice(0, PROVIDER_ERROR_MAX_LENGTH);
}

/** A page, as opposed to a person-readable reason, however it is framed. */
const HTML_PAGE = /<\s*(?:!doctype|html|head|body|title|div|p|h1|center)\b/i;
const HTML_PAGE_SUMMARY = 'the endpoint returned an HTML error page';
/** `404 Not Found`, `HTTP 401`: already said by the status next to it. */
const STATUS_ECHO = /^(?:http\s*)?[1-5]\d{2}(?:\s|$|:)/i;

/**
 * The provider's own reason. The SDK leaves `error` unset when the body is not
 * JSON, so the headline is a candidate too; whitespace is collapsed and an
 * HTML page becomes a summary instead of markup.
 */
function providerExplanation(error: any): string | null {
  const body = error?.error;
  const nested =
    typeof body === 'string'
      ? body
      : body?.error?.message ?? body?.message ?? body?.detail;
  let sawHtml = false;
  for (const candidate of [collapsed(nested), collapsed(error?.message)]) {
    if (!candidate) continue;
    if (candidate.startsWith('<') || HTML_PAGE.test(candidate)) {
      sawHtml = true;
      continue;
    }
    if (STATUS_ECHO.test(candidate)) continue;
    return candidate.slice(0, 200);
  }
  return sawHtml ? HTML_PAGE_SUMMARY : null;
}

/** Whitespace-collapsed text, or null when there is nothing readable. */
function collapsed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return value.replace(/\s+/g, ' ').trim() || null;
}

/** A 401 from the provider means Finny's own key is wrong — a deployment
 * problem, not a transient model failure, so it is surfaced as config. */
function isProviderAuthError(error: any): boolean {
  return (
    error?.status === 401 ||
    error?.code === 'invalid_api_key' ||
    error?.error?.code === 'invalid_api_key'
  );
}

/** Legacy rows only: those without the stored classification. Whole words,
 * because a bare `401` matched the port in `http://gateway:4010/v1`. */
function looksLikeAuthError(message: string | null): boolean {
  return (
    !!message &&
    /\b401\b|\binvalid.?api.?key\b|\bincorrect api key\b/i.test(message)
  );
}
