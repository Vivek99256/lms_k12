import { createGatewayClient } from "@/lib/intelligence/gateway";
import { isIntelligenceError } from "@shared/intelligence-client";

import { buildFieldEditVariables } from "./prompt";
import type { AiFieldContext } from "./types";

/**
 * Field-level AI editing through the Intelligence API gateway (`POST /api/intelligence/v1/generate`,
 * template mode) instead of the module's own call to `/api/ai/generate`.
 *
 * The gateway runs the same governed path (template, school policy, prompt safety, output checks,
 * provenance rows), and in addition meters the call per tenant and enforces its quotas. Nothing about
 * the browser contract changes: `app/api/ai/field-edit/route.ts` still answers `{ result, note, actionKey, model }`.
 *
 * It is switched on with `AI_GATEWAY_FIELD_EDIT` (server only) and is OFF by default, so the route keeps using the
 * direct call until the flag is set for an environment.
 */

/** The template every field edit renders. Owned by Prompt Management, not by this file. */
export const FIELD_EDIT_TEMPLATE_KEY = "k12.field_edit";

/** The provider's own retry-with-backoff can take this long; matches the route's `maxDuration`. */
const GATEWAY_TIMEOUT_MS = 180_000;

export function isFieldEditGatewayEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return ["1", "true", "on", "yes"].includes((env.AI_GATEWAY_FIELD_EDIT ?? "").trim().toLowerCase());
}

/** The gateway wants 2 to 64 of a-z, 0-9, `_`, `-` for the calling module. */
export function fieldEditModule(raw: string | undefined): string {
  const slug = (raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);

  return slug.length >= 2 ? slug : "field_edit";
}

/** The token out of an `Authorization: Bearer ...` header, or null. */
export function bearerToken(header: string | null): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return match ? match[1] : null;
}

export interface GatewayFieldEditInput {
  token: string;
  /** A selection within what the token allows; the gateway rejects anything else (`tenant_mismatch`). */
  instituteId: string;
  userId: string;
  /** Left out on the server, where the base URL comes from the environment. */
  baseUrl?: string | null;
  instruction: string;
  value: string;
  context: AiFieldContext;
  signal?: AbortSignal;
}

export async function generateViaGateway(
  input: GatewayFieldEditInput,
): Promise<{ text: string; model: string | null; traceId: string }> {
  const gateway = createGatewayClient(
    { token: input.token, instituteId: input.instituteId, baseUrl: input.baseUrl },
    { timeoutMs: GATEWAY_TIMEOUT_MS },
  );

  const callingModule = fieldEditModule(input.context.module);

  const response = await gateway.generate({
    module: callingModule,
    // Only the minimum the contract asks for. The school and the user are decided by the token; this
    // route sits on staff authoring forms, so the role is staff and is never taken from the browser.
    user: { user_id: input.userId, role: "staff" },
    taskType: "generate_text",
    signal: input.signal,
    input: {
      mode: "template",
      template_key: FIELD_EDIT_TEMPLATE_KEY,
      // Prefixed so a usage report can group every field edit together regardless of which module raised it.
      purpose: `field_edit:${callingModule}`.slice(0, 120),
      variables: buildFieldEditVariables({
        value: input.value,
        instruction: input.instruction,
        context: input.context,
      }),
    },
  });

  const text = response.data.result?.text;
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("The AI runtime returned no content.");
  }

  const model = response.data.model_used?.model;

  return { text, model: typeof model === "string" && model !== "" ? model : null, traceId: response.traceId };
}

export interface FieldEditFailure {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

/**
 * A gateway failure in the browser contract's own codes.
 *
 * The gateway's messages are written to be shown and never carry a provider's text, so unlike the direct
 * call nothing is matched against wording: the code decides, and `detail` is no longer needed.
 */
export function describeGatewayFailure(error: unknown): FieldEditFailure | null {
  if (!isIntelligenceError(error)) return null;

  const traceId = error.traceId ?? undefined;

  switch (error.code) {
    case "rate_limited":
    case "quota_exceeded": {
      const retryAfterSeconds = error.retryAfterSeconds ?? undefined;
      return {
        status: 429,
        body: {
          error: "The AI provider quota is temporarily exhausted. Please retry shortly.",
          retryAfterSeconds,
          code: "AI_QUOTA_EXCEEDED",
          traceId,
        },
        headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined,
      };
    }
    case "unauthenticated":
      return {
        status: 401,
        body: { error: "Sign in to use the AI assistant.", code: "AI_FIELD_EDIT_UNAUTHENTICATED", traceId },
      };
    case "forbidden":
    case "tenant_mismatch":
    case "product_mismatch":
      // A school's AI policy writes its own refusal; it is meant for the person who asked.
      return { status: 403, body: { error: error.message, code: "AI_FIELD_EDIT_FORBIDDEN", traceId } };
    case "validation_failed":
    case "invalid_request":
      return { status: 422, body: { error: error.message, code: "AI_FIELD_EDIT_REJECTED", traceId } };
    // `not_configured` is the SDK's own (no trusted base URL or no school), not the gateway's; the
    // gateway reports a missing provider key as `engine_unavailable` with its own readable message.
    case "not_configured":
    case "provider_unavailable":
    case "engine_unavailable":
    case "network_error":
    case "timeout":
      return { status: 502, body: { error: error.message, code: "AI_FIELD_EDIT_FAILED", traceId } };
    default:
      return { status: 500, body: { error: error.message, code: "AI_FIELD_EDIT_FAILED", traceId } };
  }
}
