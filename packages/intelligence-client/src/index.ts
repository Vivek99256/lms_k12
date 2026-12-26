/**
 * @shared/intelligence-client — the typed SDK for the Intelligence API (`/v1`).
 *
 *   const intelligence = createIntelligenceClient({ baseUrl, product: 'k12', tenantId, token });
 *   const { data } = await intelligence.recommend({ module: 'fees', user, input: { subject } });
 *
 * Types come from `openapi.yaml` through `generated/schema.ts`; regenerate with
 * `npm run intelligence:types`. See `README.md` in this folder.
 */

export {
  IntelligenceClient,
  OPERATION_METHODS,
  createIntelligenceClient,
  type ApprovalDecision,
  type CallBase,
  type GenerateCall,
  type GraphQueryCall,
  type ModelsCall,
  type ReadCall,
  type RecommendCall,
  type SignalsCall,
  type WaitForJobOptions,
  type WorkflowCall,
} from './client';

export {
  IntelligenceError,
  isIntelligenceError,
  type ClientErrorCode,
  type IntelligenceErrorCode,
} from './errors';

export { DEFAULT_API_PATH, DEFAULT_TIMEOUT_MS, type IntelligenceClientConfig } from './transport';

export {
  TERMINAL_JOB_STATUSES,
  isTerminalJobStatus,
  type EngineData,
  type EntityRef,
  type ErrorCode,
  type Finding,
  type GatewayResult,
  type GenerateData,
  type GenerateInput,
  type GraphQueryInput,
  type Job,
  type JobStatus,
  type ModelInfo,
  type ModelsData,
  type OperationId,
  type Product,
  type RecommendData,
  type RecommendInput,
  type Recommendation,
  type RequestOptions,
  type ResultData,
  type SignalsInput,
  type StartedJob,
  type UserContext,
  type WorkflowInput,
} from './types';
