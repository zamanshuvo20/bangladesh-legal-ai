export type GeminiReliabilityErrorCode =
  | 'DAILY_QUOTA_EXHAUSTED'
  | 'MODEL_UNAVAILABLE'
  | 'CONCURRENT_REQUEST'
  | 'AUTH_REQUIRED'
  | 'GEMINI_INTERNAL_ERROR';

export interface ClassifiedGeminiError {
  code: GeminiReliabilityErrorCode;
  httpStatus: 429 | 503 | 500;
  retryable: boolean;
  userMessage: string;
}

export const FRIENDLY_QUOTA_EXHAUSTED_MESSAGE =
  "The AI Legal Assistant has reached today's free daily request limit. Your question and conversation have been preserved — please try again later once the daily quota resets.";

export const FRIENDLY_MODEL_UNAVAILABLE_MESSAGE =
  'The AI service is temporarily experiencing high demand. Your question has been preserved — please click Retry in a few moments.';

export const FRIENDLY_CONCURRENT_REQUEST_MESSAGE =
  'Your previous question is still being analyzed. Please wait a moment before sending another request.';

export const FRIENDLY_GENERIC_AI_ERROR_MESSAGE =
  'Unable to generate AI guidance right now. Your question has been preserved — please try again shortly.';

function extractStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  for (const key of ['status', 'statusCode', 'code']) {
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.code === 'number') return nested.code;
    if (typeof nested.status === 'number') return nested.status;
  }
  return undefined;
}

function extractMessageFromError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return '';
  }
}

/**
 * Classifies Gemini SDK / HTTP errors into safe, user-friendly categories.
 * Never exposes raw API keys, credentials, or upstream payloads.
 */
export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const status = extractStatusFromError(err);
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();

  const isQuotaExhausted =
    status === 429 ||
    /\b429\b/.test(rawMessage) ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests');

  if (isQuotaExhausted) {
    return {
      code: 'DAILY_QUOTA_EXHAUSTED',
      httpStatus: 429,
      retryable: false,
      userMessage: FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
    };
  }

  const isUnavailable =
    status === 503 ||
    /\b503\b/.test(rawMessage) ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('service unavailable');

  if (isUnavailable) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  return {
    code: 'GEMINI_INTERNAL_ERROR',
    httpStatus: 500,
    retryable: false,
    userMessage: FRIENDLY_GENERIC_AI_ERROR_MESSAGE,
  };
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  jitterMaxMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export interface RetryExecutionResult<T> {
  value: T;
  attempts: number;
  delaysMs: number[];
}

export class GeminiExecutionError extends Error {
  readonly classified: ClassifiedGeminiError;
  readonly attempts: number;
  readonly delaysMs: number[];

  constructor(
    classified: ClassifiedGeminiError,
    attempts: number,
    delaysMs: number[]
  ) {
    super(classified.userMessage);
    this.name = 'GeminiExecutionError';
    this.classified = classified;
    this.attempts = attempts;
    this.delaysMs = delaysMs;
  }
}

/**
 * Executes a Gemini generation function on the configured model with:
 * - Zero retries on HTTP 429 RESOURCE_EXHAUSTED (daily quota exhaustion)
 * - Up to 2 retries (3 total attempts) with exponential backoff + jitter on HTTP 503 UNAVAILABLE
 * - Never automatically switches models
 */
export async function executeGeminiWithRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<RetryExecutionResult<T>> {
  const maxRetries = Math.min(Math.max(0, options.maxRetries ?? 2), 2);
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const jitterMaxMs = options.jitterMaxMs ?? 500;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = options.random ?? Math.random;

  const delaysMs: number[] = [];

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const value = await operation();
      return {
        value,
        attempts: attempt + 1,
        delaysMs,
      };
    } catch (err) {
      const classified = classifyGeminiError(err);

      // Never retry HTTP 429 daily quota exhaustion or non-retryable errors
      if (classified.code !== 'MODEL_UNAVAILABLE' || !classified.retryable) {
        throw new GeminiExecutionError(classified, attempt + 1, delaysMs);
      }

      if (attempt >= maxRetries) {
        throw new GeminiExecutionError(classified, attempt + 1, delaysMs);
      }

      const exponentialMs = baseDelayMs * Math.pow(2, attempt);
      const jitterMs = Math.floor(Math.max(0, Math.min(1, random())) * jitterMaxMs);
      const delayMs = exponentialMs + jitterMs;
      delaysMs.push(delayMs);
      await sleep(delayMs);
    }
  }

  throw new GeminiExecutionError(
    {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    },
    maxRetries + 1,
    delaysMs
  );
}

export class AssistantApiError extends Error {
  readonly status: number;
  readonly errorCode: GeminiReliabilityErrorCode;
  readonly retryable: boolean;

  constructor(params: {
    message: string;
    status: number;
    errorCode: GeminiReliabilityErrorCode;
    retryable: boolean;
  }) {
    super(params.message);
    this.name = 'AssistantApiError';
    this.status = params.status;
    this.errorCode = params.errorCode;
    this.retryable = params.retryable;
  }
}

export function buildAssistantApiErrorFromResponse(
  status: number,
  body: unknown
): AssistantApiError {
  const record =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const rawCode =
    typeof record.errorCode === 'string' ? record.errorCode : undefined;
  const rawMessage =
    typeof record.error === 'string' && record.error.trim()
      ? record.error.trim()
      : undefined;

  if (status === 429 || rawCode === 'DAILY_QUOTA_EXHAUSTED') {
    if (rawCode === 'CONCURRENT_REQUEST') {
      return new AssistantApiError({
        status: 429,
        errorCode: 'CONCURRENT_REQUEST',
        retryable: false,
        message: rawMessage || FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
      });
    }
    return new AssistantApiError({
      status: 429,
      errorCode: 'DAILY_QUOTA_EXHAUSTED',
      retryable: false,
      message: FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
    });
  }

  if (status === 503 || rawCode === 'MODEL_UNAVAILABLE') {
    return new AssistantApiError({
      status: 503,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    });
  }

  if (status === 401 || status === 403) {
    return new AssistantApiError({
      status,
      errorCode: 'AUTH_REQUIRED',
      retryable: false,
      message:
        rawMessage ||
        'Authentication required. Please sign in to use the AI Legal Assistant.',
    });
  }

  return new AssistantApiError({
    status,
    errorCode: 'GEMINI_INTERNAL_ERROR',
    retryable: false,
    message: rawMessage || FRIENDLY_GENERIC_AI_ERROR_MESSAGE,
  });
}

export interface InFlightSubmissionGuard {
  tryAcquire: (question: string) => boolean;
  release: () => void;
  isLocked: () => boolean;
}

/**
 * Synchronous submission guard preventing concurrent or rapid accidental
 * duplicate requests from the same user before React re-renders.
 */
export function createInFlightSubmissionGuard(
  duplicateWindowMs = 800
): InFlightSubmissionGuard {
  let locked = false;
  let lastQuestion = '';
  let lastFinishedAt = 0;

  return {
    tryAcquire(question: string): boolean {
      const normalized = question.trim();
      if (!normalized || locked) {
        return false;
      }
      const now = Date.now();
      if (
        normalized === lastQuestion &&
        lastFinishedAt > 0 &&
        now - lastFinishedAt < duplicateWindowMs
      ) {
        return false;
      }
      locked = true;
      lastQuestion = normalized;
      return true;
    },
    release(): void {
      locked = false;
      lastFinishedAt = Date.now();
    },
    isLocked(): boolean {
      return locked;
    },
  };
}
