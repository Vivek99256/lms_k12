'use client';

/**
 * Upgraded Centralized AI Model Management inside `/ai/models`.
 *
 * Reuses the existing `/api/ai/configuration-models` catalogue CRUD, integrates
 * with `/api/ai/model-intelligence/*` discovery/sync/local/KG/analytics endpoints
 * (failing honestly when an upstream backend endpoint is not yet deployed), and
 * never invents pricing, hardware specs, availability claims, or arbitrary scores.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';

import {
  AiConfigurationError,
  createAiModel,
  fetchAiConfigurationOptions,
  fetchAiModels,
  updateAiModel,
  type AiModelIndex,
  type AiModelOption,
  type AiModuleOption,
} from '@/lib/intelligence/ai-configuration';
import {
  discoverProviderModels,
  fetchUseCaseRecommendations,
  triggerKgModelSync,
  triggerProviderSync,
  type DiscoveredProviderModel,
  type EvaluatedRecommendation,
} from '@/lib/intelligence/model-intelligence';
import {
  CANDIDATE_MODEL_FAMILIES,
  CATEGORY_LABELS,
  CLOUD_PROVIDER_FAMILIES,
  EXAMPLE_CANDIDATE_TASKS,
  MODEL_SECTIONS,
  classifyModelCategories,
  formatCostPer1K,
  formatCostPer1MFrom1K,
  isFreeCatalogueModel,
  type CandidateModelFamily,
  type ModelCategoryKey,
  type ModelSectionKey,
} from '@/lib/intelligence/model-taxonomy';
import { ModelAnalyticsPanel } from './ModelAnalyticsPanel';
import { ModelOfflinePanel } from './ModelOfflinePanel';

interface ModelForm {
  id: number | null;
  provider: string;
  model_id: string;
  label: string;
  max_output_tokens: string;
  input_cost_per_1k: string;
  output_cost_per_1k: string;
  status: number;
}

const EMPTY: ModelForm = {
  id: null,
  provider: '',
  model_id: '',
  label: '',
  max_output_tokens: '',
  input_cost_per_1k: '',
  output_cost_per_1k: '',
  status: 1,
};

interface UnifiedCatalogueModel {
  key: string;
  source: 'catalogue' | 'discovered';
  catalogueRow?: AiModelOption;
  providerKey: string;
  providerLabel: string;
  modelId: string;
  label: string;
  categories: ModelCategoryKey[];
  deployment: 'cloud' | 'open_source' | 'local';
  version: string | null;
  description: string | null;
  bestFor: string | null;
  strengths: string | null;
  limitations: string | null;
  capabilities: string[];
  inputModalities: string[];
  outputModalities: string[];
  contextTokens: number | null;
  maxOutputTokens: number | null;
  inputCostPer1K: number | null;
  outputCostPer1K: number | null;
  scope: 'platform' | 'institute' | 'discovered';
  statusLabel: string;
  selectable: boolean;
  deprecated: boolean;
  pendingApproval: boolean;
  lastUpdated: string | null;
}

function normalize(v: string): string {
  return v.trim().toLowerCase();
}

export function ModelManager() {
  const [index, setIndex] = useState<AiModelIndex | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const [section, setSection] = useState<ModelSectionKey>('all');
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');
  const [lmsModuleFilter, setLmsModuleFilter] = useState('all');
  const [freeOnly, setFreeOnly] = useState(false);
  const [lmsModules, setLmsModules] = useState<AiModuleOption[]>([]);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const [discovered, setDiscovered] = useState<DiscoveredProviderModel[]>([]);
  const [discoveryNote, setDiscoveryNote] = useState<string | null>(null);
  const [syncingProvider, setSyncingProvider] = useState<string | null>(null);

  const [recommendations, setRecommendations] = useState<EvaluatedRecommendation[]>([]);
  const [recommendationsNote, setRecommendationsNote] = useState<string | null>(null);

  const [form, setForm] = useState<ModelForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    fetchAiModels()
      .then((next) => {
        if (cancelled) return;
        setIndex(next);
        setError(null);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'The request failed.');
        setLoading(false);
      });

    fetchAiConfigurationOptions()
      .then((opts) => {
        if (cancelled) return;
        setLmsModules(opts.modules ?? []);
      })
      .catch(() => {
        /* module filter stays optional */
      });

    discoverProviderModels().then((res) => {
      if (cancelled) return;
      if (res.available) {
        setDiscovered(res.data.models ?? []);
        setDiscoveryNote(null);
      } else {
        setDiscovered([]);
        setDiscoveryNote(res.reason);
      }
    });

    fetchUseCaseRecommendations().then((res) => {
      if (cancelled) return;
      if (res.available) {
        setRecommendations(res.data.recommendations ?? []);
        setRecommendationsNote(null);
      } else {
        setRecommendations([]);
        setRecommendationsNote(res.reason);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((token) => token + 1);
  }, []);

  const providers = useMemo(() => index?.providers ?? [], [index]);

  const unifiedModels = useMemo<UnifiedCatalogueModel[]>(() => {
    const rows: UnifiedCatalogueModel[] = [];
    const seen = new Set<string>();

    for (const provider of providers) {
      const items = index?.models[provider.key] ?? [];
      for (const model of items) {
        const key = `cat:${model.id}`;
        seen.add(`${normalize(provider.key)}:${normalize(model.model_id)}`);
        const categories = classifyModelCategories({
          model_id: model.model_id,
          label: model.label,
        });
        rows.push({
          key,
          source: 'catalogue',
          catalogueRow: model,
          providerKey: provider.key,
          providerLabel: provider.label,
          modelId: model.model_id,
          label: model.label,
          categories,
          deployment: provider.key === 'local' || provider.key === 'ollama' ? 'local' : 'cloud',
          version: null,
          description: model.description ?? null,
          bestFor: model.best_for ?? null,
          strengths: model.strengths ?? null,
          limitations: model.limitations ?? null,
          capabilities: [],
          inputModalities: [],
          outputModalities: [],
          contextTokens: model.context_tokens ?? null,
          maxOutputTokens: model.max_output_tokens ?? null,
          inputCostPer1K: model.input_cost_per_1k ?? null,
          outputCostPer1K: model.output_cost_per_1k ?? null,
          scope: model.scope,
          statusLabel: model.status === 1 ? 'Selectable' : 'Retired',
          selectable: model.status === 1,
          deprecated: model.status !== 1,
          pendingApproval: false,
          lastUpdated: null,
        });
      }
    }

    for (const d of discovered) {
      const idKey = `${normalize(d.provider)}:${normalize(d.model_id)}`;
      if (seen.has(idKey)) continue;
      const providerLabel = providers.find((p) => normalize(p.key) === normalize(d.provider))?.label ?? d.provider;
      rows.push({
        key: `disc:${idKey}`,
        source: 'discovered',
        providerKey: d.provider,
        providerLabel,
        modelId: d.model_id,
        label: d.label || d.model_id,
        categories: classifyModelCategories({
          model_id: d.model_id,
          label: d.label,
          category: d.category,
          capabilities: d.capabilities,
          output_modalities: d.output_modalities,
        }),
        deployment: 'cloud',
        version: d.version ?? null,
        description: d.description ?? null,
        bestFor: null,
        strengths: null,
        limitations: null,
        capabilities: d.capabilities ?? [],
        inputModalities: d.input_modalities ?? [],
        outputModalities: d.output_modalities ?? [],
        contextTokens: d.context_tokens ?? null,
        maxOutputTokens: d.max_output_tokens ?? null,
        inputCostPer1K: d.input_cost_per_1k ?? null,
        outputCostPer1K: d.output_cost_per_1k ?? null,
        scope: 'discovered',
        statusLabel: d.deprecated ? 'Deprecated' : d.pending_approval ? 'Pending approval' : 'Discovered',
        selectable: Boolean(d.accessible && !d.deprecated),
        deprecated: Boolean(d.deprecated),
        pendingApproval: Boolean(d.pending_approval),
        lastUpdated: d.last_synced_at ?? null,
      });
    }

    return rows;
  }, [providers, index, discovered]);

  const selectedLmsModule = useMemo(
    () => lmsModules.find((m) => m.key === lmsModuleFilter) ?? null,
    [lmsModules, lmsModuleFilter],
  );

  const formProvider = form?.provider ?? '';

  const selectedFormProviderModels = useMemo(() => {
    if (!formProvider || !index) return [];
    return index.models[formProvider] ?? [];
  }, [formProvider, index]);

  const selectedFormCandidates = useMemo(() => {
    if (!formProvider) return [];
    const pLower = normalize(formProvider);
    return CANDIDATE_MODEL_FAMILIES.filter((c) => {
      const hint = c.providerHint.toLowerCase();
      if (pLower === 'gemini') return hint.includes('google') || hint.includes('gemini');
      if (pLower === 'anthropic' || pLower === 'claude') return hint.includes('anthropic') || hint.includes('claude');
      if (pLower === 'openrouter') return true;
      return hint.includes(pLower);
    }).slice(0, 6);
  }, [formProvider]);

  const filteredModels = useMemo(() => {
    const q = normalize(search);
    const modReqs = selectedLmsModule?.requires?.map((r) => r.toLowerCase()) ?? [];
    const list = unifiedModels.filter((m) => {
      if (providerFilter !== 'all' && normalize(m.providerKey) !== normalize(providerFilter)) return false;
      if (section === 'cloud' && m.deployment !== 'cloud') return false;
      if (section === 'open_source' && m.deployment !== 'open_source') return false;
      if (['coding', 'reasoning', 'image', 'video', 'voice_audio', 'vision', 'embedding'].includes(section)) {
        if (!m.categories.includes(section as ModelCategoryKey)) return false;
      }
      if (freeOnly && !isFreeCatalogueModel(m)) return false;
      if (selectedLmsModule && selectedLmsModule.min_output_tokens && m.maxOutputTokens !== null && m.maxOutputTokens < selectedLmsModule.min_output_tokens) {
        return false;
      }
      if (selectedLmsModule && modReqs.length > 0 && m.capabilities.length > 0) {
        const lowerCaps = m.capabilities.map((c) => c.toLowerCase());
        const matchesReq = modReqs.every((req) => lowerCaps.includes(req));
        if (!matchesReq) return false;
      }
      if (!q) return true;
      const haystack = `${m.label} ${m.modelId} ${m.providerLabel} ${m.description ?? ''} ${m.bestFor ?? ''} ${m.capabilities.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });

    // Always place confirmed free models first, then open/local, then unpriced, then paid (cheapest first).
    return list.slice().sort((a, b) => {
      const rank = (m: UnifiedCatalogueModel) => {
        if (isFreeCatalogueModel(m)) return 0;
        if (m.deployment === 'local' || m.deployment === 'open_source') return 1;
        if (m.inputCostPer1K === null && m.outputCostPer1K === null) return 2;
        return 3;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 3) {
        return (a.inputCostPer1K ?? Number.MAX_SAFE_INTEGER) - (b.inputCostPer1K ?? Number.MAX_SAFE_INTEGER);
      }
      return a.label.localeCompare(b.label);
    });
  }, [unifiedModels, providerFilter, section, search, selectedLmsModule, freeOnly]);

  const filteredCandidates = useMemo<CandidateModelFamily[]>(() => {
    const q = normalize(search);
    const list = CANDIDATE_MODEL_FAMILIES.filter((c) => {
      if (section === 'cloud' && c.deployment !== 'cloud') return false;
      if (section === 'open_source' && c.deployment !== 'open_source' && c.deployment !== 'local') return false;
      if (freeOnly && c.deployment === 'cloud') return false;
      if (['coding', 'reasoning', 'image', 'video', 'voice_audio', 'vision', 'embedding'].includes(section)) {
        if (c.category !== section) return false;
      }
      if (!q) return true;
      const haystack = `${c.family} ${c.providerHint} ${c.bestFor} ${c.whyUse} ${c.tasks.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });

    // Free open-source / local candidate families always appear before cloud candidates.
    const deployRank = (d: CandidateModelFamily['deployment']) => (d === 'local' ? 0 : d === 'open_source' ? 1 : 2);
    return list.slice().sort((a, b) => deployRank(a.deployment) - deployRank(b.deployment) || a.family.localeCompare(b.family));
  }, [section, search, freeOnly]);

  const handleSync = async (providerKey: string) => {
    setSyncingProvider(providerKey);
    setNotice(null);
    const res = await triggerProviderSync(providerKey);
    setSyncingProvider(null);
    if (res.available) {
      setNotice({
        kind: 'ok',
        text: `Sync completed for ${providerKey}. Discovered model changes remain pending administrator approval before replacing active production defaults.`,
      });
      load();
    } else {
      setNotice({ kind: 'err', text: `Sync unavailable for ${providerKey}: ${res.reason}` });
    }
  };

  const openAddForm = (prefill?: Partial<ModelForm>) => {
    setForm({
      ...EMPTY,
      provider: prefill?.provider || providers[0]?.key || '',
      ...prefill,
    });
    setFormError(null);
    setFieldErrors({});
    setNotice(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;

    setSaving(true);
    setFormError(null);
    setFieldErrors({});

    const payload = {
      provider: form.provider,
      model_id: form.model_id.trim(),
      label: form.label.trim(),
      max_output_tokens: form.max_output_tokens.trim() === '' ? null : Number(form.max_output_tokens),
      input_cost_per_1k: form.input_cost_per_1k.trim() === '' ? null : Number(form.input_cost_per_1k),
      output_cost_per_1k: form.output_cost_per_1k.trim() === '' ? null : Number(form.output_cost_per_1k),
      status: form.status,
    };

    try {
      if (form.id === null) {
        await createAiModel(payload);
        setNotice({ kind: 'ok', text: `${payload.label} added to the catalogue.` });
      } else {
        await updateAiModel(form.id, payload);
        setNotice({ kind: 'ok', text: `${payload.label} updated.` });
      }
      setForm(null);
      load();
      void triggerKgModelSync({ scope: 'models' });
    } catch (cause) {
      if (cause instanceof AiConfigurationError) {
        setFormError(cause.message);
        setFieldErrors(cause.fieldErrors);
      } else {
        setFormError(cause instanceof Error ? cause.message : 'The request failed.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading && !index) {
    return (
      <div className="mt-6 flex items-center gap-2 rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading centralized model catalogue…
      </div>
    );
  }

  if (error && !index) {
    return (
      <div className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 p-6">
        <p className="flex items-center gap-2 text-sm font-medium text-destructive">
          <AlertTriangle className="size-4" />
          {error}
        </p>
        <button
          type="button"
          onClick={load}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          <RefreshCw className="size-3.5" />
          Try again
        </button>
      </div>
    );
  }

  const activeSectionMeta = MODEL_SECTIONS.find((s) => s.key === section) ?? MODEL_SECTIONS[0];
  const catalogueTotal = unifiedModels.filter((m) => m.source === 'catalogue').length;
  const selectableTotal = unifiedModels.filter((m) => m.source === 'catalogue' && m.selectable).length;
  const isCatalogueSection = !['offline_local', 'recommended', 'performance', 'analytics'].includes(section);

  return (
    <section className="mt-6 space-y-6">
      {/* KPI summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="DB catalogue models" value={String(catalogueTotal)} hint={`${selectableTotal} selectable right now`} />
        <KpiCard label="Configured providers" value={String(providers.length)} hint="From central AI configuration" />
        <KpiCard label="Discovered models" value={String(discovered.length)} hint={discoveryNote ? 'Discovery endpoint pending' : 'From live provider sync'} />
        <KpiCard label="Candidate families" value={String(CANDIDATE_MODEL_FAMILIES.length)} hint="Pending discovery & evaluation" />
      </div>

      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{activeSectionMeta.label}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{activeSectionMeta.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingProvider !== null}
            onClick={() => void handleSync(providerFilter !== 'all' ? providerFilter : 'openai')}
            className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-300"
          >
            {syncingProvider ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Sync {providerFilter !== 'all' ? providerFilter : 'OpenAI'}
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => openAddForm()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0D6EFD] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#0b5ed7]"
          >
            <Plus className="size-3.5" />
            Add model
          </button>
        </div>
      </div>

      {/* All 14 sections wrapped cleanly — no horizontal scrollbar */}
      <div
        role="tablist"
        aria-label="Model intelligence sections"
        className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/40 p-1.5"
      >
        {MODEL_SECTIONS.map((item) => {
          const active = section === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(item.key)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                  : 'text-muted-foreground hover:bg-card/60 hover:text-foreground'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <p className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
          notice.kind === 'ok'
            ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400'
            : notice.kind === 'err'
              ? 'border-destructive/30 bg-destructive/5 text-destructive'
              : 'border-border bg-muted/40 text-foreground'
        }`}>
          {notice.kind === 'ok' ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
          {notice.text}
        </p>
      )}

      {/* Existing Add / Edit model form */}
      {form && (
        <form onSubmit={submit} className="rounded-xl border border-[#0D6EFD]/40 bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">
              {form.id === null ? 'Add model to catalogue' : 'Edit model'}
            </h3>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Provider" error={fieldErrors.provider}>
              <select required value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} className={inputClass}>
                <option value="">Select a provider…</option>
                {providers.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Exact model ID" error={fieldErrors.model_id}>
              <input required value={form.model_id} onChange={(e) => setForm({ ...form, model_id: e.target.value })} placeholder="Exact provider model ID" className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Display label" error={fieldErrors.label}>
              <input required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Model display name" className={inputClass} />
            </Field>
            <Field label="Max output tokens (optional)" error={fieldErrors.max_output_tokens}>
              <input type="number" min={1} value={form.max_output_tokens} onChange={(e) => setForm({ ...form, max_output_tokens: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Input cost / 1K tokens (USD, optional)" error={fieldErrors.input_cost_per_1k}>
              <input type="number" step="0.000001" min={0} value={form.input_cost_per_1k} onChange={(e) => setForm({ ...form, input_cost_per_1k: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Output cost / 1K tokens (USD, optional)" error={fieldErrors.output_cost_per_1k}>
              <input type="number" step="0.000001" min={0} value={form.output_cost_per_1k} onChange={(e) => setForm({ ...form, output_cost_per_1k: e.target.value })} className={inputClass} />
            </Field>
          </div>

          <label className="mt-4 flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={form.status === 1} onChange={(e) => setForm({ ...form, status: e.target.checked ? 1 : 0 })} className="size-4 rounded border-border" />
            Selectable
          </label>

          {form.provider && (selectedFormProviderModels.length > 0 || selectedFormCandidates.length > 0) && (
            <div className="mt-4 space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
              {selectedFormProviderModels.length > 0 && (
                <div>
                  <p className="font-semibold text-foreground">Already in catalogue for this provider (avoid duplicates):</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedFormProviderModels.map((m) => (
                      <span key={m.id} className="rounded bg-card px-2 py-0.5 font-mono text-[11px] text-muted-foreground ring-1 ring-border">
                        {m.model_id}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {selectedFormCandidates.length > 0 && (
                <div>
                  <p className="font-semibold text-foreground">Candidate families for this provider (click to pre-fill label):</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedFormCandidates.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => setForm({ ...form, label: cand.family })}
                        className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-300"
                      >
                        {cand.family} · {CATEGORY_LABELS[cand.category]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {formError && (
            <p className="mt-4 flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive">
              <AlertTriangle className="size-3.5" />
              {formError}
            </p>
          )}

          <div className="mt-5 flex items-center gap-2">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-md bg-[#0D6EFD] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0b5ed7] disabled:opacity-60">
              {saving && <Loader2 className="size-3.5 animate-spin" />}
              {form.id === null ? 'Save' : 'Update'}
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Section body */}
      {section === 'offline_local' ? (
        <ModelOfflinePanel />
      ) : section === 'performance' ? (
        <ModelAnalyticsPanel mode="performance" />
      ) : section === 'analytics' ? (
        <ModelAnalyticsPanel mode="analytics" />
      ) : section === 'recommended' ? (
        <div className="space-y-5">
          <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-4 text-xs text-indigo-950 dark:border-indigo-900/50 dark:bg-indigo-950/20 dark:text-indigo-200">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-indigo-600" />
            <p>
              Recommendations are only marked as evaluated when backed by actual benchmark or usage results from the server. No arbitrary scores are assigned.
            </p>
          </div>

          {recommendations.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2">
              {recommendations.map((rec, i) => (
                <div key={`${rec.category}-${rec.role}-${i}`} className="rounded-xl border border-border bg-card p-4 shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-400">
                    {rec.category} · {rec.role}
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-foreground">{rec.model_id}</p>
                  <p className="text-xs text-muted-foreground">{rec.provider}</p>
                  <p className="mt-2 text-xs text-foreground">{rec.reason}</p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {rec.benchmark_name ? `Benchmark: ${rec.benchmark_name}` : 'Evaluated by backend'}
                    {rec.evaluated_at ? ` · ${new Date(rec.evaluated_at).toLocaleDateString()}` : ''}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {recommendationsNote && (
                <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
                  Live recommendation API status: {recommendationsNote} Showing candidate task matrix pending evaluation.
                </p>
              )}
              <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Task</th>
                      <th className="px-3 py-2.5 font-medium">Category</th>
                      <th className="px-3 py-2.5 font-medium">Candidate models</th>
                      <th className="px-3 py-2.5 font-medium">Evaluation status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {EXAMPLE_CANDIDATE_TASKS.map((row) => (
                      <tr key={row.task} className="hover:bg-muted/20">
                        <td className="px-3 py-2.5 font-semibold text-foreground">{row.task}</td>
                        <td className="px-3 py-2.5 text-muted-foreground">{CATEGORY_LABELS[row.category]}</td>
                        <td className="px-3 py-2.5 text-foreground">{row.candidates}</td>
                        <td className="px-3 py-2.5">
                          <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                            Pending evaluation
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {isCatalogueSection && (
        <div className="space-y-6">
          {/* Search + provider filter */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by model name, exact ID, provider, category, or use case…"
                className={`${inputClass} pl-9`}
              />
            </label>
            <select
              aria-label="Filter by provider"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-[#0D6EFD]"
            >
              <option value="all">All providers ({providers.length})</option>
              {providers.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
            {lmsModules.length > 0 && (
              <select
                aria-label="Filter by LMS K12 module"
                value={lmsModuleFilter}
                onChange={(e) => setLmsModuleFilter(e.target.value)}
                className="rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-[#0D6EFD]"
              >
                <option value="all">All LMS K12 modules</option>
                {lmsModules.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <input
                type="checkbox"
                checked={freeOnly}
                onChange={(e) => setFreeOnly(e.target.checked)}
                className="size-3.5 rounded border-emerald-500/50"
              />
              Free / Open-source only
            </label>
          </div>
          {selectedLmsModule && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200/70 bg-indigo-50/40 px-3.5 py-2.5 text-xs dark:border-indigo-900/50 dark:bg-indigo-950/20">
              <p className="text-indigo-950 dark:text-indigo-200">
                <strong>{selectedLmsModule.label}:</strong> {selectedLmsModule.description}
                {selectedLmsModule.min_output_tokens ? ` · Min output: ${selectedLmsModule.min_output_tokens.toLocaleString()} tokens` : ''}
                {selectedLmsModule.requires.length > 0 ? ` · Requires: ${selectedLmsModule.requires.join(', ')}` : ''}
              </p>
              <Link
                href={`/ai/providers?module=${encodeURIComponent(selectedLmsModule.key)}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
              >
                Configure in AI Providers <ArrowUpRight className="size-3" />
              </Link>
            </div>
          )}

          {discoveryNote && (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground">
              Automatic provider discovery status: {discoveryNote} Showing your database catalogue and candidate model families below.
            </p>
          )}

          {/* Cloud provider discovery overview when on All or Cloud */}
          {(section === 'all' || section === 'cloud') && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {CLOUD_PROVIDER_FAMILIES.map((cp) => {
                const configured = providers.find((p) => normalize(p.key) === normalize(cp.key));
                const count = configured ? (index?.models[configured.key] ?? []).length : 0;
                return (
                  <div key={cp.key} className="rounded-lg border border-border bg-card p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{cp.label}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${configured ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-muted text-muted-foreground'}`}>
                        {configured ? `${count} in DB` : 'Not configured'}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{cp.families}</p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Real DB / discovered model cards */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">
              Catalogue &amp; discovered models ({filteredModels.length})
            </h3>
            {filteredModels.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">
                No catalogue or discovered models match this category and filter yet. Sync a provider or add a model to populate it.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredModels.map((model) => {
                  const isOpen = expandedKey === model.key;
                  return (
                    <div key={model.key} className="rounded-xl border border-border bg-card shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{model.label}</span>
                            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{model.modelId}</code>
                            <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:text-indigo-300">
                              {model.providerLabel}
                            </span>
                            {isFreeCatalogueModel(model) && (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Free
                              </span>
                            )}
                            {model.categories.map((cat) => (
                              <span key={cat} className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {CATEGORY_LABELS[cat]}
                              </span>
                            ))}
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              model.deprecated
                                ? 'bg-destructive/10 text-destructive'
                                : model.pendingApproval
                                  ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
                                  : model.selectable
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                    : 'bg-muted text-muted-foreground'
                            }`}>
                              {model.statusLabel}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {model.bestFor || model.description || 'No description reported by provider/database.'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="tabular-nums text-muted-foreground">
                            In/Out per 1K: <strong className="text-foreground">{formatCostPer1K(model.inputCostPer1K)}</strong> / <strong className="text-foreground">{formatCostPer1K(model.outputCostPer1K)}</strong>
                          </span>
                          {model.selectable && (
                            <Link
                              href={`/ai/providers?${new URLSearchParams({
                                ...(lmsModuleFilter !== 'all' ? { module: lmsModuleFilter } : {}),
                                provider: model.providerKey,
                                model: model.modelId,
                              }).toString()}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[#0D6EFD]/40 bg-[#0D6EFD]/5 px-2 py-1 text-xs font-semibold text-[#0D6EFD] hover:bg-[#0D6EFD]/10"
                            >
                              Use in Providers <ArrowUpRight className="size-3" />
                            </Link>
                          )}
                          {model.scope === 'institute' && model.catalogueRow && (
                            <button
                              type="button"
                              onClick={() => openAddForm({
                                id: model.catalogueRow!.id,
                                provider: model.catalogueRow!.provider,
                                model_id: model.catalogueRow!.model_id,
                                label: model.catalogueRow!.label,
                                max_output_tokens: model.catalogueRow!.max_output_tokens?.toString() ?? '',
                                input_cost_per_1k: model.catalogueRow!.input_cost_per_1k?.toString() ?? '',
                                output_cost_per_1k: model.catalogueRow!.output_cost_per_1k?.toString() ?? '',
                                status: model.catalogueRow!.status,
                              })}
                              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
                            >
                              <Pencil className="size-3" /> Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedKey(isOpen ? null : model.key)}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
                          >
                            Details
                            {isOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="border-t border-border bg-muted/20 p-4 text-xs">
                          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <SpecItem label="Scope" value={model.scope === 'platform' ? 'Platform (shared — read only)' : model.scope === 'institute' ? 'This school' : 'Discovered (pending approval)'} />
                            <SpecItem label="Version" value={model.version || 'Not reported'} />
                            <SpecItem label="Context window" value={model.contextTokens ? model.contextTokens.toLocaleString() : 'Not reported'} />
                            <SpecItem label="Max output tokens" value={model.maxOutputTokens ? model.maxOutputTokens.toLocaleString() : 'Not reported'} />
                            <SpecItem label="Input / Output per 1M" value={`${formatCostPer1MFrom1K(model.inputCostPer1K)} / ${formatCostPer1MFrom1K(model.outputCostPer1K)}`} />
                            <SpecItem label="Deployment" value={model.deployment} />
                            <SpecItem label="Input / Output modalities" value={`${model.inputModalities.join(', ') || 'Not reported'} → ${model.outputModalities.join(', ') || 'Not reported'}`} />
                            <SpecItem label="Capabilities" value={model.capabilities.join(', ') || 'Not reported'} />
                            <SpecItem label="Parameter size / Quantization" value="Not reported" />
                            <SpecItem label="RAM / VRAM required" value="Not reported" />
                            <SpecItem label="License" value="Verify provider terms" />
                            <SpecItem label="Last updated" value={model.lastUpdated ? new Date(model.lastUpdated).toLocaleString() : 'Not reported'} />
                          </dl>
                          <div className="mt-4 grid gap-2 border-t border-border pt-3 md:grid-cols-2">
                            <QaRow q="What is this model best for?" a={model.bestFor || 'Pending evaluation / admin annotation.'} />
                            <QaRow q="Why should I use this model?" a={model.strengths || model.description || 'Not reported by backend.'} />
                            <QaRow q="Which tasks can it perform?" a={model.capabilities.join(', ') || model.categories.map((c) => CATEGORY_LABELS[c]).join(', ')} />
                            <QaRow q="Can it run offline?" a={model.deployment === 'local' ? 'Yes (local endpoint configured).' : 'No — cloud API endpoint.'} />
                            <QaRow q="What hardware does it require?" a={model.deployment === 'local' ? 'Check Offline / Local Models panel.' : 'None locally (hosted API).'} />
                            <QaRow q="Is it free or paid?" a={model.inputCostPer1K === 0 && model.outputCostPer1K === 0 ? 'Free (0 cost configured).' : model.inputCostPer1K !== null || model.outputCostPer1K !== null ? 'Paid (rates above from DB).' : 'Verify provider pricing.'} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Candidate model families (clearly separated from live DB rows) */}
          {filteredCandidates.length > 0 && (
            <div className="space-y-3 border-t border-border pt-5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Candidate model families ({filteredCandidates.length})
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Initial catalogue for discovery and evaluation — not a claim of live API access, fixed pricing, or installed offline builds.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {filteredCandidates.map((cand) => (
                  <div key={cand.id} className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{cand.family}</p>
                        <p className="text-[11px] text-muted-foreground">{cand.providerHint}</p>
                      </div>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {CATEGORY_LABELS[cand.category]}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-foreground">{cand.bestFor}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{cand.whyUse}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {cand.tasks.slice(0, 5).map((task) => (
                        <span key={task} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {task}
                        </span>
                      ))}
                    </div>
                    <dl className="mt-2.5 space-y-1 border-t border-border pt-2 text-[11px] text-muted-foreground">
                      <div><dt className="inline font-medium text-foreground">Offline: </dt><dd className="inline">{cand.offlineCapable}</dd></div>
                      <div><dt className="inline font-medium text-foreground">Hardware: </dt><dd className="inline">{cand.hardwareNote}</dd></div>
                      <div><dt className="inline font-medium text-foreground">License: </dt><dd className="inline">{cand.licenseNote}</dd></div>
                      <div><dt className="inline font-medium text-foreground">Modalities: </dt><dd className="inline">{cand.modalities.input.join(', ')} → {cand.modalities.output.join(', ')}</dd></div>
                    </dl>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        cand.deployment === 'cloud'
                          ? 'bg-slate-500/10 text-slate-700 dark:text-slate-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      }`}>
                        {cand.deployment === 'local'
                          ? 'Free weights (local runtime)'
                          : cand.deployment === 'open_source'
                            ? 'Free weights (open source)'
                            : 'Cloud API (check free tier)'}
                      </span>
                      <span className="inline-flex rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                        Candidate — verify availability &amp; license
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const inputClass =
  'w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-[#0D6EFD] focus:ring-1 focus:ring-[#0D6EFD]';

function KpiCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function SpecItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-xs text-foreground">{value}</dd>
    </div>
  );
}

function QaRow({ q, a }: { q: string; a: string }) {
  return (
    <div>
      <span className="font-semibold text-foreground">{q} </span>
      <span className="text-muted-foreground">{a}</span>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string[]; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-foreground">{label}</span>
      {children}
      {error?.length ? <p className="mt-1.5 text-xs text-destructive">{error[0]}</p> : null}
    </label>
  );
}
