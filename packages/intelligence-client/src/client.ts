import { IntelligenceError } from './errors';
import { Transport, type IntelligenceClientConfig, type RawResult } from './transport';
import {
  isTerminalJobStatus,
  type EngineData,
  type GatewayResult,
  type GenerateData,
  type GenerateInput,
  type GraphQueryInput,
  type GraphReasonInput,
  type Job,
  type JobStatus,
  type ModelsData,
  type RecommendData,
  type RecommendInput,
  type RequestOptions,
  type SignalsInput,
  type StartedJob,
  type UserContext,
  type WorkflowInput,
} from './types';

/** What every enveloped call needs besides its own input. */
export interface CallBase {
  /** Calling module, e.g. `fees`, `pal`, `exam_assessment`. */
  module: string;
  user: UserContext;
  /** Overrides the client's default tenant. K-12: the institute id. */
  tenantId?: string | number;
  /** Overrides the default task type of the endpoint (2 to 64 of a-z, 0-9, `_`). */
  taskType?: string;
  options?: RequestOptions;
  /** Correlation id. Generated when omitted; always returned on the result. */
  traceId?: string;
  signal?: AbortSignal;
}

export interface RecommendCall extends CallBase {
  input: RecommendInput;
}
export interface GenerateCall extends CallBase {
  input: GenerateInput;
}
export interface GraphQueryCall extends CallBase {
  input: GraphQueryInput;
}
export interface GraphReasonCall extends CallBase {
  input: GraphReasonInput;
}
export interface SignalsCall extends CallBase {
  input: SignalsInput;
}
export interface WorkflowCall extends CallBase {
  input: WorkflowInput;
  /** 8 to 128 of letters, digits, `.`, `-`, `_`, `:`. Makes a retry of this start safe. */
  idempotencyKey?: string;
}

export interface ReadCall {
  tenantId?: string | number;
  traceId?: string;
  signal?: AbortSignal;
}
export interface ModelsCall extends ReadCall {
  /** An AI capability key, e.g. `generative_ai`. Not the product module. */
  capability?: string;
  taskType?: string;
}

export interface ApprovalDecision extends ReadCall {
  approvalId: string;
  decision: 'approve' | 'reject';
  comment?: string;
}

export interface WaitForJobOptions extends ReadCall {
  /** Delay between polls. Default 2 s; a 429 or 5xx answer backs off up to 4x. */
  intervalMs?: number;
  /** Give up waiting (the job keeps running). Default 5 minutes. */
  timeoutMs?: number;
  /**
   * Statuses that end the wait. Default: the three terminal ones plus
   * `awaiting_approval`, because a job parked on a person will not move on its own.
   */
  until?: readonly JobStatus[];
  onUpdate?: (job: Job) => void;
}

const DEFAULT_TASK = {
  recommend: 'next_best_action',
  generate: 'generate_text',
  graphQuery: 'graph_query',
  reason: 'graph_reason',
  signals: 'read_signals',
  workflows: 'start_workflow',
} as const;

const JOB_ID = /^job_[a-f0-9]{24}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * The `operationId` each method serves. The coverage test compares this with the
 * OpenAPI file, so a new operation without a method fails the build.
 *
 * `graphSearch`/`entityResolve`/`evidenceRetrieve` are a pre-existing, documented gap
 * (added to the spec by an earlier Phase 5 rollout with no corresponding client method)
 * — not introduced or fixed by this file. `graphReason` is added in sync with both
 * `reason()` below and the matching PHP-side `IntelligenceClient::reason()`.
 */
export const OPERATION_METHODS = {
  recommend: 'recommend',
  generate: 'generate',
  graphQuery: 'graphQuery',
  graphReason: 'reason',
  signals: 'signals',
  startWorkflow: 'startWorkflow',
  getJob: 'getJob',
  cancelJob: 'cancelJob',
  decideJobApproval: 'decideApproval',
  listModels: 'models',
} as const;

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new IntelligenceError({ code: 'aborted', message: 'The request was cancelled.' }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new IntelligenceError({ code: 'aborted', message: 'The request was cancelled.' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * The typed way for a product to reach the intelligence engines.
 *
 * Nothing in here builds a URL, a header or an envelope by hand at the call site:
 * give it the module, the user and the input, and it sends the contract's request
 * and returns the contract's data, or throws one `IntelligenceError`.
 */
export class IntelligenceClient {
  private readonly transport: Transport;

  constructor(config: IntelligenceClientConfig) {
    this.transport = new Transport(config);
  }

  recommend(call: RecommendCall): Promise<GatewayResult<RecommendData>> {
    return this.enveloped<RecommendData>('/recommend', DEFAULT_TASK.recommend, call);
  }

  generate(call: GenerateCall): Promise<GatewayResult<GenerateData>> {
    return this.enveloped<GenerateData>('/generate', DEFAULT_TASK.generate, call);
  }

  graphQuery(call: GraphQueryCall): Promise<GatewayResult<EngineData>> {
    return this.enveloped<EngineData>('/graph/query', DEFAULT_TASK.graphQuery, call);
  }

  /**
   * graph.reason — pattern/root-cause/future-risk detectors run live for one subject
   * (a student or this institute). No single top-level `confidence`; each finding in
   * `data.result.findings` carries its own. Never persisted or governed.
   */
  reason(call: GraphReasonCall): Promise<GatewayResult<EngineData>> {
    return this.enveloped<EngineData>('/graph/reason', DEFAULT_TASK.reason, call);
  }

  signals(call: SignalsCall): Promise<GatewayResult<EngineData>> {
    return this.enveloped<EngineData>('/signals', DEFAULT_TASK.signals, call);
  }

  /** Models available to a task, and the recommended choice. */
  async models(call: ModelsCall = {}): Promise<GatewayResult<ModelsData>> {
    const result = await this.transport.send<ModelsData>({
      method: 'GET',
      path: '/models',
      query: { capability: call.capability, task_type: call.taskType },
      tenantId: await this.tenantFor(call.tenantId),
      traceId: call.traceId,
      signal: call.signal,
    });
    return strip(result);
  }

  /** Start a named workflow or an orchestrated goal. Returns the job, not the outcome. */
  async startWorkflow(call: WorkflowCall): Promise<StartedJob> {
    if (call.idempotencyKey !== undefined && !IDEMPOTENCY_KEY.test(call.idempotencyKey)) {
      throw new IntelligenceError({
        code: 'validation_failed',
        message: 'The idempotency key must be 8 to 128 letters, digits, dots, dashes, underscores or colons.',
        status: 422,
      });
    }
    const result = await this.enveloped<Job>('/workflows', DEFAULT_TASK.workflows, call, call.idempotencyKey);
    return {
      ...strip(result),
      replayed: result.headers.get('Idempotent-Replay') === 'true',
    };
  }

  async getJob(jobId: string, call: ReadCall = {}): Promise<GatewayResult<Job>> {
    const result = await this.transport.send<Job>({
      method: 'GET',
      path: `/jobs/${this.jobId(jobId)}`,
      tenantId: await this.tenantFor(call.tenantId),
      traceId: call.traceId,
      signal: call.signal,
    });
    return strip(result);
  }

  /** Only work that has not started can be cancelled; anything else is a `conflict`. */
  async cancelJob(jobId: string, call: ReadCall = {}): Promise<GatewayResult<Job>> {
    const result = await this.transport.send<Job>({
      method: 'POST',
      path: `/jobs/${this.jobId(jobId)}/cancel`,
      tenantId: await this.tenantFor(call.tenantId),
      traceId: call.traceId,
      signal: call.signal,
    });
    return strip(result);
  }

  /** Approve or reject the approval a job is waiting on. User tokens only. */
  async decideApproval(jobId: string, call: ApprovalDecision): Promise<GatewayResult<Job>> {
    const result = await this.transport.send<Job>({
      method: 'POST',
      path: `/jobs/${this.jobId(jobId)}/approval`,
      body: {
        approval_id: call.approvalId,
        decision: call.decision,
        ...(call.comment === undefined ? {} : { comment: call.comment }),
      },
      tenantId: await this.tenantFor(call.tenantId),
      traceId: call.traceId,
      signal: call.signal,
    });
    return strip(result);
  }

  /**
   * Poll a job until it reaches one of `until`. A single poll that fails with a
   * retryable error is retried after a longer pause; any other error, and the
   * deadline, end the wait. The job itself is untouched by a timeout here.
   */
  async waitForJob(jobId: string, options: WaitForJobOptions = {}): Promise<GatewayResult<Job>> {
    const interval = options.intervalMs ?? 2_000;
    const deadline = Date.now() + (options.timeoutMs ?? 300_000);
    const stops = new Set<JobStatus>(options.until ?? ['completed', 'failed', 'cancelled', 'awaiting_approval']);
    let pause = interval;

    for (;;) {
      let latest: GatewayResult<Job> | null = null;
      try {
        latest = await this.getJob(jobId, options);
        pause = interval;
      } catch (error) {
        if (!(error instanceof IntelligenceError) || !error.retryable) throw error;
        pause = Math.min(pause * 2, interval * 4);
      }

      if (latest) {
        options.onUpdate?.(latest.data);
        if (stops.has(latest.data.status) || isTerminalJobStatus(latest.data.status)) return latest;
      }

      if (Date.now() + pause > deadline) {
        throw new IntelligenceError({
          code: 'timeout',
          message: 'The job is still running. Check again later.',
          traceId: latest?.traceId,
        });
      }
      await wait(pause, options.signal);
    }
  }

  private async enveloped<T>(
    path: string,
    defaultTask: string,
    call: CallBase & { input: unknown },
    idempotencyKey?: string,
  ): Promise<RawResult<T>> {
    const tenantId = await this.tenantFor(call.tenantId);
    if (!tenantId) {
      throw new IntelligenceError({ code: 'not_configured', message: 'No school is selected for this request.' });
    }
    const traceId = call.traceId ?? this.transport.newTraceId();

    return this.transport.send<T>({
      method: 'POST',
      path,
      traceId,
      idempotencyKey,
      signal: call.signal,
      body: {
        tenant_id: tenantId,
        product: this.transport.product,
        module: call.module,
        user_context: call.user,
        task_type: call.taskType ?? defaultTask,
        trace_id: traceId,
        ...(call.options ? { options: call.options } : {}),
        input: call.input,
      },
    });
  }

  private async tenantFor(explicit: string | number | undefined): Promise<string> {
    if (explicit !== undefined && String(explicit).trim() !== '') return String(explicit).trim();
    return (await this.transport.defaultTenantId()) ?? '';
  }

  /** Reject a malformed id before it goes into a URL path. */
  private jobId(jobId: string): string {
    if (!JOB_ID.test(jobId)) {
      throw new IntelligenceError({ code: 'not_found', message: 'That item was not found.', status: 404 });
    }
    return jobId;
  }
}

function strip<T>(result: RawResult<T>): GatewayResult<T> {
  return { data: result.data, message: result.message, traceId: result.traceId };
}

export function createIntelligenceClient(config: IntelligenceClientConfig): IntelligenceClient {
  return new IntelligenceClient(config);
}
