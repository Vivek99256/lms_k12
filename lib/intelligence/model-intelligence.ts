'use client';

/**
 * Typed client for the AI Model Intelligence proxy routes (`/api/ai/model-intelligence/*`).
 *
 * Every call forwards the signed-in caller's bearer token and institute id so Laravel
 * derives tenant scope server-side. When an upstream backend endpoint is not deployed
 * yet (404/501/502/network error), callers receive an explicit `{ available: false, reason }`
 * result instead of fabricated data or silent success.
 */

export type ModelIntelResult<T> =
  | { available: true; data: T }
  | { available: false; status: number; reason: string };

export interface DiscoveredProviderModel {
  provider: string;
  model_id: string;
  label?: string;
  version?: string | null;
  category?: string | null;
  description?: string | null;
  capabilities?: string[];
  input_modalities?: string[];
  output_modalities?: string[];
  context_tokens?: number | null;
  max_output_tokens?: number | null;
  input_cost_per_1k?: number | null;
  output_cost_per_1k?: number | null;
  deprecated?: boolean;
  accessible?: boolean;
  pending_approval?: boolean;
  last_synced_at?: string | null;
}

export interface DiscoveryResponse {
  providers?: Array<{ provider: string; count: number; status: string; message?: string | null }>;
  models?: DiscoveredProviderModel[];
  last_synced_at?: string | null;
}

export interface LocalModelRecord {
  id?: string | number;
  host_id: string;
  runtime: string;
  model_name: string;
  model_id: string;
  model_path?: string | null;
  endpoint?: string | null;
  size_bytes?: number | null;
  size_label?: string | null;
  quantization?: string | null;
  parameter_size?: string | null;
  context_length?: number | null;
  ram_required_gb?: number | null;
  vram_required_gb?: number | null;
  hardware_compatible?: boolean | null;
  deployment_status: 'downloadable' | 'installed' | 'running' | 'available' | 'unavailable' | string;
  active?: boolean;
  is_default?: boolean;
  last_health_check?: string | null;
}

export interface LocalModelsResponse {
  hosts?: Array<{
    host_id: string;
    runtime: string;
    endpoint?: string | null;
    status: 'online' | 'offline' | string;
    disk_free_gb?: number | null;
    last_checked_at?: string | null;
  }>;
  models?: LocalModelRecord[];
}

export interface KnowledgeGraphSyncState {
  status?: string;
  last_synced_at?: string | null;
  entities_count?: number | null;
  relationships_count?: number | null;
  error?: string | null;
}

export interface TokenUsageSummary {
  total_requests?: number | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  total_tokens?: number | null;
  total_cost_usd?: number | null;
  avg_latency_ms?: number | null;
  failure_rate?: number | null;
  by_provider?: Array<{ provider: string; requests: number; input_tokens: number; output_tokens: number; cost_usd: number | null; failed?: number }>;
  by_category?: Array<{ category: string; requests: number; input_tokens: number; output_tokens: number; cost_usd: number | null }>;
  by_model?: Array<{ provider: string; model: string; requests: number; failed?: number; input_tokens: number; output_tokens: number; avg_latency_ms?: number | null; cost_usd: number | null }>;
}

export interface EvaluatedRecommendation {
  category: string;
  role: string;
  model_id: string;
  provider: string;
  reason: string;
  evaluated_at?: string | null;
  benchmark_name?: string | null;
}

function readHeaders(): HeadersInit {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (typeof window === 'undefined') return headers;

  try {
    const userData = JSON.parse(localStorage.getItem('userData') || '{}') as Record<string, unknown>;
    const menuContext = JSON.parse(localStorage.getItem('menuContext') || '{}') as Record<string, unknown>;
    const token = String(userData.user_token ?? userData.token ?? menuContext.user_token ?? menuContext.token ?? '').trim();
    const instituteId = String(userData.sub_institute_id ?? menuContext.sub_institute_id ?? '').trim();
    if (token) headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    if (instituteId) headers['X-MCP-Institute-Id'] = instituteId;
  } catch {
    /* leave headers minimal */
  }
  return headers;
}

async function requestIntel<T>(
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown,
): Promise<ModelIntelResult<T>> {
  try {
    const response = await fetch(`/api/ai/model-intelligence${path}`, {
      method,
      cache: 'no-store',
      headers: {
        ...readHeaders(),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    const text = await response.text();
    let payload: Record<string, unknown> | null = null;
    try {
      payload = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      return {
        available: false,
        status: response.status,
        reason: `Unexpected non-JSON response (${response.status}) from ${path}.`,
      };
    }

    if (!response.ok || payload?.success === false) {
      const msg =
        typeof payload?.message === 'string' && payload.message
          ? payload.message
          : typeof payload?.error === 'string' && payload.error
            ? payload.error
            : response.status === 404 || response.status === 501
              ? 'Backend endpoint is not deployed yet on the connected AI server.'
              : `Request failed (${response.status}).`;
      return { available: false, status: response.status, reason: msg };
    }

    const data = (payload && 'data' in payload && payload.data !== undefined ? payload.data : payload) as T;
    return { available: true, data };
  } catch (err) {
    return {
      available: false,
      status: 0,
      reason: err instanceof Error ? err.message : 'Unable to reach the model intelligence proxy.',
    };
  }
}

export function discoverProviderModels() {
  return requestIntel<DiscoveryResponse>('/discover', 'GET');
}

export function triggerProviderSync(provider: string) {
  return requestIntel<DiscoveryResponse>(`/providers/${encodeURIComponent(provider)}/sync`, 'POST', {});
}

export function fetchLocalModels() {
  return requestIntel<LocalModelsResponse>('/local-models', 'GET');
}

export function testLocalModel(hostId: string, body: { model_id?: string } = {}) {
  return requestIntel<{ ok?: boolean; latency_ms?: number | null; message?: string }>(`/local-models/${encodeURIComponent(hostId)}/test`, 'POST', body);
}

export function selectLocalModel(hostId: string, body: { model_id: string; activate?: boolean; set_default?: boolean }) {
  return requestIntel<{ ok?: boolean; message?: string }>(`/local-models/${encodeURIComponent(hostId)}/select`, 'POST', body);
}

export interface KnowledgeGraphQueryResponse {
  nodes?: Array<{ id: string; label: string; name?: string; properties?: Record<string, unknown> }>;
  edges?: Array<{ from: string; to: string; type: string }>;
}

export function fetchKgSyncState() {
  return requestIntel<KnowledgeGraphSyncState>('/knowledge-graph/sync-state', 'GET');
}

export function triggerKgModelSync(body: { scope?: 'all' | 'providers' | 'models' } = { scope: 'all' }) {
  return requestIntel<KnowledgeGraphSyncState>('/knowledge-graph/sync', 'POST', body);
}

export function queryModelKnowledgeGraph(body: { entity?: string; limit?: number } = {}) {
  return requestIntel<KnowledgeGraphQueryResponse>('/knowledge-graph/query', 'POST', body);
}

export function fetchModelTokenUsage() {
  return requestIntel<TokenUsageSummary>('/token-usage', 'GET');
}

export function fetchUseCaseRecommendations() {
  return requestIntel<{ recommendations?: EvaluatedRecommendation[] }>('/use-cases', 'GET');
}
