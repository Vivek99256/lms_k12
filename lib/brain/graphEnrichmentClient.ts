/**
 * K-12 Knowledge Graph Enrichment & Quarantine Review Client.
 * Connects C:\lms_k12 workflows to the hpbrain_backend Enrichment Engine
 * and Quarantine Review API (/api/v1/graph/{tenantId}/quarantine*).
 */

export type EnrichmentSourceType = 'connector' | 'document' | 'system_activity';

export interface EnrichmentPayload {
  source_id?: string;
  source_name?: string;
  [key: string]: unknown;
}

const getBaseUrl = (): string =>
  process.env.NEXT_PUBLIC_HPBRAIN_API_URL || process.env.HPBRAIN_API_URL || 'http://localhost:8000';

export async function listQuarantine(tenantId: string, token?: string): Promise<unknown[]> {
  const res = await fetch(`${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/quarantine`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Failed to list quarantine: ${res.status}`);
  const json = await res.json();
  return json.data ?? [];
}

/** One quarantined entity's full detail — the "show" half of the list above. */
export async function getQuarantineItem(
  tenantId: string,
  quarantineId: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/quarantine/${encodeURIComponent(quarantineId)}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  );
  if (!res.ok) throw new Error(`Failed to load quarantine record: ${res.status}`);
  const json = await res.json();
  return json.data ?? json;
}

export async function approveQuarantine(
  tenantId: string,
  quarantineId: string,
  targetEntityId: string,
  notes?: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/quarantine/${encodeURIComponent(quarantineId)}/approve`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ target_entity_id: targetEntityId, notes }),
    },
  );
  if (!res.ok) throw new Error(`Failed to approve quarantine: ${res.status}`);
  return res.json();
}

export async function rejectQuarantine(
  tenantId: string,
  quarantineId: string,
  notes?: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/quarantine/${encodeURIComponent(quarantineId)}/reject`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ notes }),
    },
  );
  if (!res.ok) throw new Error(`Failed to reject quarantine: ${res.status}`);
  return res.json();
}

/**
 * Self-Evolving KG — EB's centralized `relationship_recommendations` queue
 * (/api/v1/graph/{tenantId}/relationship-recommendations*). This is the
 * AGGREGATED cross-product queue: rows K-12's own kg:push-pal-relationships-to-eb
 * and G2G's own g2g:push-competency-relationships-to-eb both push here under
 * their own tenant id, side by side, never merged (source_product distinguishes
 * them). Each product also has its own LOCAL review queue over its own candidate
 * table (K-12: the Coherence Map's pending-relations panel; G2G:
 * /ai/knowledge-graph-competency-relationships) — this is the one place a
 * reviewer sees what actually reached EB, regardless of which product it came
 * from.
 */
export async function listRelationshipRecommendations(
  tenantId: string,
  status?: string,
  token?: string,
): Promise<unknown[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/relationship-recommendations${query}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  );
  if (!res.ok) throw new Error(`Failed to list relationship recommendations: ${res.status}`);
  const json = await res.json();
  return json.data ?? [];
}

export async function approveRelationshipRecommendation(
  tenantId: string,
  id: string,
  reason?: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/relationship-recommendations/${encodeURIComponent(id)}/approve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ reason }),
    },
  );
  if (!res.ok) throw new Error(`Failed to approve relationship recommendation: ${res.status}`);
  return res.json();
}

export async function rejectRelationshipRecommendation(
  tenantId: string,
  id: string,
  reason?: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/relationship-recommendations/${encodeURIComponent(id)}/reject`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ reason }),
    },
  );
  if (!res.ok) throw new Error(`Failed to reject relationship recommendation: ${res.status}`);
  return res.json();
}

export async function rollbackRelationshipRecommendation(
  tenantId: string,
  id: string,
  reason?: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/relationship-recommendations/${encodeURIComponent(id)}/rollback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ reason }),
    },
  );
  if (!res.ok) throw new Error(`Failed to roll back relationship recommendation: ${res.status}`);
  return res.json();
}
