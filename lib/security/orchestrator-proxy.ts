/**
 * SERVER ONLY. Pure rules for the relay to the Python orchestrator (services/orchestrator-py in the ERP repo).
 *
 * The relay forwards the logged-in user's OWN Laravel session token and nothing else: it never mints a token, never reads an
 * institute from the browser, and never forwards cookies. The orchestrator takes the institute from that token and Laravel's
 * McpAuth validates it on every call, so the browser cannot choose whose data it acts on.
 */
import { checkSessionToken, readSessionToken } from '@/lib/security/session-token';

/** The orchestrator calls a browser may make. Anything else (health, registry writes, other paths) is not relayed. */
const ALLOWED: Array<{ methods: string[]; pattern: RegExp }> = [
  { methods: ['GET'], pattern: /^agents(\/[a-z][a-z0-9_]{2,63})?$/ },
  { methods: ['POST'], pattern: /^agents\/route$/ },
  { methods: ['GET', 'POST'], pattern: /^tasks$/ },
  { methods: ['GET'], pattern: /^tasks\/[A-Za-z0-9_-]{1,64}(\/result)?$/ },
  { methods: ['POST'], pattern: /^tasks\/[A-Za-z0-9_-]{1,64}\/(clarifications|decision|resume|cancel)$/ },
  // Governed MCP tool runs (discovery, start, status, approve/reject a write, resume). Reads and the approval go through the
  // orchestrator, which forwards the caller's own token to Laravel; Laravel decides who may do what.
  { methods: ['GET'], pattern: /^mcp\/tools$/ },
  { methods: ['GET', 'POST'], pattern: /^mcp\/runs$/ },
  { methods: ['GET'], pattern: /^mcp\/runs\/[A-Za-z0-9_-]{1,64}$/ },
  { methods: ['POST'], pattern: /^mcp\/runs\/[A-Za-z0-9_-]{1,64}\/(decision|resume)$/ },
  // The remaining calls of the Autonomous Development reference, one per Laravel route (the orchestrator checks the same table).
  { methods: ['GET', 'POST'], pattern: /^backend\/projects$/ },
  { methods: ['GET', 'PATCH', 'DELETE'], pattern: /^backend\/projects\/\d+$/ },
  { methods: ['GET', 'POST'], pattern: /^backend\/projects\/\d+\/repositories$/ },
  { methods: ['GET', 'PATCH'], pattern: /^backend\/repositories\/\d+$/ },
  { methods: ['GET'], pattern: /^backend\/requirements$/ },
  { methods: ['GET'], pattern: /^backend\/requirements\/\d+(\/(progress|tasks))?$/ },
  { methods: ['POST'], pattern: /^backend\/requirements\/\d+\/tasks$/ },
  { methods: ['GET', 'PATCH'], pattern: /^backend\/tasks\/\d+$/ },
  { methods: ['POST'], pattern: /^backend\/tasks\/\d+\/(status|dependencies|assignment)$/ },
  { methods: ['DELETE'], pattern: /^backend\/tasks\/\d+\/dependencies\/\d+$/ },
  { methods: ['DELETE'], pattern: /^backend\/tasks\/\d+\/assignment$/ },
  { methods: ['GET'], pattern: /^backend\/tasks\/\d+\/executions$/ },
  { methods: ['GET'], pattern: /^backend\/approvals(\/\d+)?$/ },
];

/** Headers a browser may NOT use to steer the call. Dropped, never forwarded. */
export const STRIPPED_REQUEST_HEADERS = ['x-mcp-institute-id', 'x-backend-environment', 'x-sub-institute-id', 'cookie', 'x-laravel-token'];

export function isRelayedCall(method: string, path: string): boolean {
  return ALLOWED.some((a) => a.methods.includes(method.toUpperCase()) && a.pattern.test(path));
}

export type RelayDecision =
  | { ok: false; status: number; message: string }
  | { ok: true; url: string; headers: Record<string, string> };

export function planRelay(
  request: Request,
  segments: string[],
  search: string,
  env: Record<string, string | undefined> = process.env,
): RelayDecision {
  const path = segments.join('/');
  if (!isRelayedCall(request.method, path)) return { ok: false, status: 404, message: 'Not found.' };

  const token = readSessionToken(request);
  // Rejects missing, malformed and expired tokens, and (when LARAVEL_JWT_SECRET is set) forged ones. Laravel still validates it again.
  if (!token || !checkSessionToken(token)) return { ok: false, status: 401, message: 'Sign in again to use Autonomous Development.' };

  const base = (env.ORCHESTRATOR_URL || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) return { ok: false, status: 503, message: 'The orchestrator is not configured for this environment.' };

  const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` };
  if (['POST', 'PATCH'].includes(request.method.toUpperCase())) headers['Content-Type'] = 'application/json';
  // Which backend the orchestrator talks to is a server-side setting, never something the browser picks.
  const backendEnv = (env.ORCHESTRATOR_BACKEND_ENV || '').trim();
  if (backendEnv) headers['X-Backend-Environment'] = backendEnv;

  return { ok: true, url: `${base}/${path}${search}`, headers };
}
