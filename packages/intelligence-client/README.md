# @shared/intelligence-client

Typed TypeScript client for the Intelligence API (`/api/intelligence/v1`). A product calls an engine with
one method; the SDK builds the envelope, the headers and the trace id, and maps every failure to one
`IntelligenceError`.

```ts
import { createIntelligenceClient } from '@shared/intelligence-client';

const intelligence = createIntelligenceClient({
  baseUrl: () => resolveBackendOrigin(),   // required; no default
  product: 'k12',
  tenantId: () => session.instituteId,
  token: () => session.token,
});

const { data, traceId } = await intelligence.recommend({
  module: 'fees',
  user: { user_id: '1207', role: 'staff', locale: 'en' },
  input: { subject: { entity: 'student', id: '88231' } },
});
```

Inside this app use `createGatewayClient(context)` from `lib/intelligence/gateway.ts`, which wires the
app's base-URL resolution, session token and trusted-origin check.

## Methods

| Method | Endpoint | Notes |
|---|---|---|
| `recommend` | `POST /recommend` | `task_type` defaults to `next_best_action` |
| `generate` | `POST /generate` | `input.mode` is `template` or `completion`. `options.async` is refused (422) until async generate ships |
| `graphQuery` | `POST /graph/query` | staff only |
| `signals` | `POST /signals` | staff only |
| `models` | `GET /models` | filters: `capability`, `taskType` |
| `startWorkflow` | `POST /workflows` | returns a job; `idempotencyKey` makes a retry safe; `replayed` tells you it was one |
| `getJob`, `cancelJob`, `decideApproval` | `/jobs/{id}` ... | `decideApproval` needs a user token |
| `waitForJob` | polls `GET /jobs/{id}` | stops at a terminal status or `awaiting_approval`; a timeout does not cancel the job |

Every method resolves to `{ data, message, traceId }` or throws `IntelligenceError` with `code`, `status`,
`traceId`, `fieldErrors`, `retryAfterSeconds` and `retryable`. The message is the gateway's own safe
sentence (or a fixed one for client-side failures); it never contains a response body, a URL or a token.

## Rules this package keeps

- **No default base URL.** A missing or non-http(s) value, or one outside `allowedOrigins` /
  `isTrustedOrigin`, is `not_configured` and nothing is sent, so the token cannot leave for another host.
- **One HTTP path.** All calls go through `Transport.send` (native `fetch`, no second client). No automatic
  retries: the caller decides, with `error.retryable` and `retryAfterSeconds`.
- **Tenant is a selection, not a grant.** The gateway checks it against the token.

## Types and the contract

`openapi.yaml` here is a copy of the gateway's contract (`docs/intelligence-api/openapi.yaml` in the Laravel
repo). `src/generated/schema.ts` is generated from it; never edit it by hand.

```
npm run intelligence:types                       # regenerate
npm run intelligence:types -- --from <path>      # copy a newer openapi.yaml in first, then regenerate
npm run intelligence:types:check                 # fail if schema.ts is stale (use in CI)
```

A test fails if the contract gains an operation the client has no method for.
