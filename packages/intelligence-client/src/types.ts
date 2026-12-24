import type { components, operations } from './generated/schema';

/**
 * Public types, all derived from the generated OpenAPI schema. Nothing here is typed
 * by hand against the wire format: when the contract changes, regenerate
 * `generated/schema.ts` and the compiler shows every call that needs attention.
 */
type Schemas = components['schemas'];

export type Product = Schemas['Product'];
export type UserContext = Schemas['UserContext'];
export type RequestOptions = Schemas['RequestOptions'];
export type EntityRef = Schemas['EntityRef'];
export type ErrorCode = Schemas['ErrorCode'];
export type JobStatus = Schemas['JobStatus'];
export type Job = Schemas['Job'];
export type ModelInfo = Schemas['ModelInfo'];
export type ResultData = Schemas['ResultData'];

export type RecommendInput = Schemas['RecommendInput'];
export type GenerateInput = Schemas['GenerateInput'];
export type GraphQueryInput = Schemas['GraphQueryInput'];
export type SignalsInput = Schemas['SignalsInput'];
export type WorkflowInput = Schemas['WorkflowInput'];
export type GraphReasonInput = Schemas['GraphReasonInput'];
export type Finding = Schemas['Finding'];

type DataOf<T extends { data?: unknown }> = NonNullable<T['data']>;

export type RecommendData = DataOf<Schemas['RecommendResponse']>;
export type GenerateData = DataOf<Schemas['GenerateResponse']>;
export type ModelsData = DataOf<Schemas['ModelsResponse']>;
export type Recommendation = NonNullable<NonNullable<RecommendData['result']>['recommendations']>[number];

/** Generic result data for the endpoints whose `result` shape depends on the task. */
export type EngineData = ResultData;

/** The terminal states: a job in one of these will not change again. */
export const TERMINAL_JOB_STATUSES = ['completed', 'failed', 'cancelled'] as const satisfies readonly JobStatus[];

export function isTerminalJobStatus(status: JobStatus): boolean {
  return (TERMINAL_JOB_STATUSES as readonly string[]).includes(status);
}

/** What every successful call hands back besides its data. */
export interface GatewayResult<T> {
  data: T;
  /** The gateway's own message, safe to show. */
  message: string;
  /** Correlation id; quote it when reporting a problem. */
  traceId: string;
}

export interface StartedJob extends GatewayResult<Job> {
  /** True when `Idempotency-Key` matched a job already started and nothing new began. */
  replayed: boolean;
}

/** `operationId`s of the contract. The client's coverage test compares against this. */
export type OperationId = keyof operations;
