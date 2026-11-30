import {
  AppApiKeyRow,
  ProviderKeyRow,
} from "@adapters/http/superadmin.repository";
import {
  useApiKeys,
  useCreateApiKey,
  useCreateProviderKey,
  useDeleteApiKey,
  useDeleteProviderKey,
  useFinnyStatus,
  useProviderKeyCapabilities,
  useProviderKeys,
  useRevokeApiKey,
  useUpdateProviderKey,
} from "@adapters/query/superadmin";
import Loader from "@presentation/components/loader";
import {
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "@presentation/components/ui/animated-icons";
import { Button } from "@presentation/components/ui/button";
import { Input } from "@presentation/components/ui/input";
import { Label } from "@presentation/components/ui/label";
import { Switch } from "@presentation/components/ui/switch";
import { useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { panel, useMutationError } from "./shared";

type BaseUrlProblem = "scheme" | "query" | "insecure";

/** Mirrors the API rule: https anywhere, http only on the local network. */
function baseUrlProblem(value: string): BaseUrlProblem | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "scheme";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "scheme";
  // A bare `?` or `#` parses to an empty search/hash but still misroutes the
  // path the SDK appends.
  if (url.search || url.hash || /[?#]/.test(value)) return "query";
  if (url.protocol === "http:" && !isPrivateHostname(url.hostname)) {
    return "insecure";
  }
  return null;
}

function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1") return true;
  if (host.includes(":")) {
    // Unique-local `fc00::/7` and link-local `fe80::/10`, like RFC 1918.
    const first = parseInt(host.split(":")[0], 16);
    return (
      !Number.isNaN(first) &&
      ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80)
    );
  }
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
      host,
    );
  }
  return !host.includes(".");
}

const baseUrlMessageKey = (problem: BaseUrlProblem) =>
  problem === "insecure"
    ? "superadmin.providerKeys.insecureBaseUrl"
    : "superadmin.providerKeys.invalidBaseUrl";

/**
 * What Finny would actually do with the keys below, resolved by the API on
 * every prompt. Makes the failover visible instead of leaving the operator to
 * infer it from priority numbers and error lines.
 */
function FinnyStatusNotice() {
  const { t } = useTranslation();
  const { data, isLoading, isFetching, refetch } = useFinnyStatus();

  const available = data?.available ?? false;
  const dot = isLoading
    ? "bg-slate-400"
    : available
    ? "bg-emerald-400"
    : "bg-rose-400";
  const tone = isLoading
    ? "border-slate-300/70 bg-slate-500/5"
    : available
    ? "border-emerald-500/30 bg-emerald-500/10"
    : "border-rose-500/30 bg-rose-500/10";

  const headline = isLoading
    ? t("superadmin.providerKeys.status.checking")
    : available
    ? t("superadmin.providerKeys.status.available", { key: data?.firstKey })
    : data?.reason === "FINNY_NOT_CONFIGURED"
    ? t("superadmin.providerKeys.status.notConfigured")
    : data?.reason === "FINNY_INVALID_KEY"
    ? t("superadmin.providerKeys.status.rejected")
    : t("superadmin.providerKeys.status.failing");

  return (
    <div className={`rounded-lg border px-3 py-2.5 ${tone}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${dot}`} />
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          {headline}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="ml-auto inline-flex items-center gap-1 text-[10px] underline-offset-2 hover:underline disabled:opacity-40"
        >
          <RefreshCw className="h-3 w-3" />
          {t("superadmin.providerKeys.status.refresh")}
        </button>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
        {t("superadmin.providerKeys.status.explain")}
      </p>
    </div>
  );
}

function ProviderKeysSection() {
  const { t } = useTranslation();
  const { data, isLoading } = useProviderKeys();
  const { data: capabilities } = useProviderKeyCapabilities();
  // An older API strips these fields without an error, so they are only
  // offered when the deployed API says it stores them.
  const endpointFields = capabilities?.providerEndpoints === true;
  // Same for the resolved endpoint: without it the stored value is shown and
  // the inheritance marker is left out, instead of a blank line.
  const effectiveEndpoint = capabilities?.effectiveBaseUrl === true;
  const create = useCreateProviderKey();
  const update = useUpdateProviderKey();
  const remove = useDeleteProviderKey();
  const onError = useMutationError();
  const [label, setLabel] = useState("");
  const [keyValue, setKeyValue] = useState("");
  const [provider, setProvider] = useState("");
  // Empty means "inherit the deployment endpoint and model". Never prefill
  // OpenAI's values: a key pasted for another provider would silently keep
  // pointing there.
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [priority, setPriority] = useState("0");
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  /** Row being edited inline, with its provider endpoint draft. */
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<{
    provider: string;
    baseUrl: string;
    model: string;
  } | null>(null);

  // Blank is valid on edit: it restores the deployment's endpoint.
  const draftProblem =
    draft && draft.baseUrl.trim() ? baseUrlProblem(draft.baseUrl.trim()) : null;
  // A custom endpoint normally names models differently, so the default cannot
  // stand in for it: the API rejects that pair too.
  const draftModelMissing = !!draft?.baseUrl.trim() && !draft?.model.trim();
  const draftValid = !!draft && draftProblem === null && !draftModelMissing;
  // A blank URL is allowed on purpose: the API then applies its default.
  const createProblem = baseUrl.trim() ? baseUrlProblem(baseUrl.trim()) : null;
  const createModelMissing = !!baseUrl.trim() && !model.trim();

  const startEdit = (row: ProviderKeyRow) => {
    setEditingId(row.id);
    setDraft({
      provider: row.provider,
      baseUrl: row.baseUrl ?? "",
      model: row.model,
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(null);
  };

  const saveEdit = () => {
    if (editingId === null || !draft || !draftValid) return;
    update.mutate(
      {
        id: editingId,
        provider: draft.provider.trim(),
        baseUrl: draft.baseUrl.trim(),
        model: draft.model.trim(),
      },
      {
        onSuccess: () => {
          cancelEdit();
          toast.success(t("superadmin.providerKeys.updated"));
        },
        onError,
      },
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      {
        label: label.trim(),
        key: keyValue.trim(),
        provider: provider.trim(),
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        priority: Number(priority) || 0,
      },
      {
        onSuccess: () => {
          setLabel("");
          setKeyValue("");
          setProvider("");
          setBaseUrl("");
          setModel("");
          setPriority("0");
          toast.success(t("superadmin.providerKeys.created"));
        },
        onError,
      },
    );
  };

  const copy = async (row: ProviderKeyRow) => {
    if (!row.key) return;
    try {
      await navigator.clipboard.writeText(row.key);
      toast.success(t("superadmin.providerKeys.copied"));
    } catch {
      toast.error(t("superadmin.error"));
    }
  };

  return (
    <section className={`${panel} space-y-4`}>
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t("superadmin.providerKeys.title")}
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {t("superadmin.providerKeys.hint")}
        </p>
      </div>

      <FinnyStatusNotice />

      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="provider-key-label">
              {t("superadmin.providerKeys.label")}
            </Label>
            <Input
              id="provider-key-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder={t("superadmin.providerKeys.labelPlaceholder")}
              required
              maxLength={80}
            />
          </div>
          <div className="space-y-1 lg:col-span-2">
            <Label htmlFor="provider-key-value">
              {t("superadmin.providerKeys.key")}
            </Label>
            <Input
              id="provider-key-value"
              type="password"
              value={keyValue}
              onChange={(event) => setKeyValue(event.target.value)}
              placeholder={t("superadmin.providerKeys.keyPlaceholder")}
              required
              autoComplete="off"
              minLength={8}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="provider-key-priority">
              {t("superadmin.providerKeys.priority")}
            </Label>
            <Input
              id="provider-key-priority"
              type="number"
              min={0}
              max={999}
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t("superadmin.providerKeys.priorityHint")}
            </p>
          </div>
        </div>
        {endpointFields && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="provider-key-provider">
                  {t("superadmin.providerKeys.provider")}
                </Label>
                <Input
                  id="provider-key-provider"
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                  placeholder={t("superadmin.providerKeys.providerPlaceholder")}
                  maxLength={32}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="provider-key-base-url">
                  {t("superadmin.providerKeys.baseUrl")}
                </Label>
                <Input
                  id="provider-key-base-url"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="https://openrouter.ai/api/v1"
                  maxLength={300}
                  spellCheck={false}
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t("superadmin.providerKeys.baseUrlHint")}
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="provider-key-model">
                  {t("superadmin.providerKeys.model")}
                </Label>
                <Input
                  id="provider-key-model"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  placeholder="openai/gpt-4o-mini"
                  maxLength={120}
                  spellCheck={false}
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t("superadmin.providerKeys.modelHint")}
                </p>
              </div>
            </div>
          </>
        )}
        {endpointFields && createProblem && (
          <p className="text-[11px] text-rose-500 dark:text-rose-400">
            {t(baseUrlMessageKey(createProblem))}
          </p>
        )}
        {endpointFields && createModelMissing && (
          <p className="text-[11px] text-rose-500 dark:text-rose-400">
            {t("superadmin.providerKeys.modelRequired")}
          </p>
        )}
        <Button
          type="submit"
          disabled={
            create.isPending ||
            (endpointFields && (!!createProblem || createModelMissing))
          }
        >
          <Plus className="mr-1.5 h-4 w-4" />
          {t("superadmin.providerKeys.add")}
        </Button>
      </form>

      <div>
        {isLoading ? (
          <Loader />
        ) : !data?.length ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("superadmin.providerKeys.empty")}
          </p>
        ) : (
          data.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-start gap-3 border-t border-slate-200/70 py-3 first:border-t-0 dark:border-white/[0.06]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-white">
                    {row.label}
                  </span>
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
                    {row.provider}
                  </span>
                  {endpointFields && (
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
                      {row.model}
                    </span>
                  )}
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    {t("superadmin.providerKeys.order", {
                      order: row.priority,
                    })}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <code className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                    {row.key
                      ? revealed[row.id]
                        ? row.key
                        : `${row.provider === "openai" ? "sk-" : ""}••••••••${
                            row.lastFour
                          }`
                      : t("superadmin.providerKeys.undecryptable")}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      setRevealed((previous) => ({
                        ...previous,
                        [row.id]: !previous[row.id],
                      }))
                    }
                    className="rounded-md p-1 text-slate-400 transition-colors hover:text-teal-600 dark:hover:text-teal-300"
                    title={t("superadmin.providerKeys.reveal")}
                  >
                    {revealed[row.id] ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => copy(row)}
                    disabled={!row.key}
                    className="text-[10px] underline-offset-2 hover:underline disabled:opacity-40"
                  >
                    {t("superadmin.apiKeys.copy")}
                  </button>
                </div>
                {endpointFields && (row.effectiveBaseUrl || row.baseUrl) && (
                  <p className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                    <span className="min-w-0 truncate">
                      {row.effectiveBaseUrl || row.baseUrl}
                    </span>
                    {effectiveEndpoint && !row.baseUrl && (
                      <span className="shrink-0 font-sans">
                        ({t("superadmin.providerKeys.inheritedEndpoint")})
                      </span>
                    )}
                  </p>
                )}
                {row.lastError && (
                  <p className="mt-1 line-clamp-2 text-[10px] text-rose-500 dark:text-rose-400">
                    {row.lastError}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3">
                {endpointFields && (
                  <button
                    type="button"
                    onClick={() =>
                      editingId === row.id ? cancelEdit() : startEdit(row)
                    }
                    title={t("superadmin.providerKeys.edit")}
                    className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-teal-500/10 hover:text-teal-600 dark:hover:text-teal-300"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
                <span className="text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  {row.isActive
                    ? t("superadmin.providerKeys.active")
                    : t("superadmin.providerKeys.inactive")}
                </span>
                <Switch
                  checked={row.isActive}
                  disabled={update.isPending}
                  onChange={(checked) =>
                    update.mutate(
                      { id: row.id, isActive: checked },
                      { onError },
                    )
                  }
                  aria-label={t("superadmin.providerKeys.toggle")}
                />
                <button
                  type="button"
                  onClick={() => remove.mutate(row.id, { onError })}
                  disabled={remove.isPending}
                  title={t("common.delete")}
                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {/* A flex sibling with `basis-full` so the editor wraps to its
                  own line and spans the whole card, not the shrunk left
                  column next to the row actions. */}
              {endpointFields && editingId === row.id && draft && (
                <div className="mt-1 basis-full space-y-2 rounded-lg border border-slate-200/70 p-3 dark:border-white/[0.08]">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor={`provider-key-provider-${row.id}`}>
                        {t("superadmin.providerKeys.provider")}
                      </Label>
                      <Input
                        id={`provider-key-provider-${row.id}`}
                        value={draft.provider}
                        onChange={(event) =>
                          setDraft({ ...draft, provider: event.target.value })
                        }
                        maxLength={32}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`provider-key-base-url-${row.id}`}>
                        {t("superadmin.providerKeys.baseUrl")}
                      </Label>
                      <Input
                        id={`provider-key-base-url-${row.id}`}
                        value={draft.baseUrl}
                        onChange={(event) =>
                          setDraft({ ...draft, baseUrl: event.target.value })
                        }
                        maxLength={300}
                        spellCheck={false}
                      />
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t("superadmin.providerKeys.baseUrlInheritHint")}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`provider-key-model-${row.id}`}>
                        {t("superadmin.providerKeys.model")}
                      </Label>
                      <Input
                        id={`provider-key-model-${row.id}`}
                        value={draft.model}
                        onChange={(event) =>
                          setDraft({ ...draft, model: event.target.value })
                        }
                        maxLength={120}
                        spellCheck={false}
                      />
                    </div>
                  </div>
                  {draftProblem && (
                    <p className="text-[11px] text-rose-500 dark:text-rose-400">
                      {t(baseUrlMessageKey(draftProblem))}
                    </p>
                  )}
                  {draftModelMissing && (
                    <p className="text-[11px] text-rose-500 dark:text-rose-400">
                      {t("superadmin.providerKeys.modelRequired")}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={saveEdit}
                      disabled={!draftValid || update.isPending}
                    >
                      {t("superadmin.providerKeys.save")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={cancelEdit}
                      disabled={update.isPending}
                    >
                      {t("superadmin.providerKeys.cancel")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}

export function ApiKeysTab() {
  const { t } = useTranslation();
  const { data, isLoading } = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const remove = useDeleteApiKey();
  const onError = useMutationError();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState("");
  const [secret, setSecret] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      {
        name: name.trim(),
        scopes: scopes
          .split(",")
          .map((scope) => scope.trim())
          .filter(Boolean),
      },
      {
        onSuccess: (key) => {
          // Shown once by design: only the hash is stored server-side.
          setSecret(key.secret);
          setName("");
          setScopes("");
          toast.success(t("superadmin.apiKeys.created"));
        },
        onError,
      },
    );
  };

  const copySecret = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      toast.success(t("superadmin.apiKeys.copied"));
    } catch {
      toast.error(t("superadmin.error"));
    }
  };

  const keyState = (key: AppApiKeyRow) =>
    key.revokedAt
      ? t("superadmin.apiKeys.revoked")
      : t("superadmin.apiKeys.active");

  return (
    <div className="space-y-6">
      <ProviderKeysSection />
      <form onSubmit={submit} className={`${panel} space-y-3`}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t("superadmin.apiKeys.add")}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="api-key-name">{t("superadmin.apiKeys.name")}</Label>
            <Input
              id="api-key-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Reporting pipeline"
              required
              maxLength={100}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="api-key-scopes">
              {t("superadmin.apiKeys.scopes")}
            </Label>
            <Input
              id="api-key-scopes"
              value={scopes}
              onChange={(event) => setScopes(event.target.value)}
              placeholder={t("superadmin.apiKeys.scopesHint")}
            />
          </div>
        </div>
        <Button type="submit" disabled={create.isPending}>
          <KeyRound className="mr-1.5 h-4 w-4" />
          {t("superadmin.apiKeys.create")}
        </Button>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("superadmin.apiKeys.hint")}
        </p>
      </form>

      {secret && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-4">
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            {t("superadmin.apiKeys.secretTitle")}
          </p>
          <p className="mt-1 text-xs text-amber-700/80 dark:text-amber-200/80">
            {t("superadmin.apiKeys.secretHint")}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-white/70 px-2 py-1.5 text-xs text-slate-800 dark:bg-black/30 dark:text-slate-100">
              {secret}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={copySecret}
            >
              {t("superadmin.apiKeys.copy")}
            </Button>
          </div>
        </div>
      )}

      <div className={panel}>
        {isLoading ? (
          <Loader />
        ) : !data?.length ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("superadmin.apiKeys.empty")}
          </p>
        ) : (
          data.map((key) => (
            <div
              key={key.id}
              className="flex flex-wrap items-center gap-3 border-t border-slate-200/70 py-3 first:border-t-0 dark:border-white/[0.06]"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                  {key.name}
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {key.prefix}…
                  {key.scopes?.length ? ` · ${key.scopes.join(", ")}` : ""}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  key.revokedAt
                    ? "bg-rose-500/10 text-rose-500"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {keyState(key)}
              </span>
              {!key.revokedAt && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(key.id, { onError })}
                >
                  {t("superadmin.apiKeys.revoke")}
                </Button>
              )}
              <button
                type="button"
                onClick={() => remove.mutate(key.id, { onError })}
                title={t("common.delete")}
                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
