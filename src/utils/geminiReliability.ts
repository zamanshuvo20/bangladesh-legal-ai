export const PRIMARY_GEMINI_MODEL = 'gemini-3.7-flash';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export type GeminiReliabilityErrorCode =
  | 'DAILY_QUOTA_EXHAUSTED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'FALLBACK_UNAVAILABLE'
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
  "The AI assistant has reached its daily limit. Your question and conversation have been preserved — please try again later.";

export const FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE =
  'The AI assistant is temporarily busy due to per-minute request limits. Your question has been preserved — please wait a moment and try again.';

export const FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE =
  'The AI assistant has reached its daily limit and the fallback model is currently unavailable. Your question has been preserved — please try again later.';

export const FRIENDLY_MODEL_UNAVAILABLE_MESSAGE =
  'The AI service is temporarily experiencing high demand. Your question has been preserved — please click Retry in a few moments.';

export const FRIENDLY_CONCURRENT_REQUEST_MESSAGE =
  'Your previous question is still being analyzed. Please wait a moment before sending another request.';

export const FRIENDLY_GENERIC_AI_ERROR_MESSAGE =
  'Unable to generate AI guidance right now. Your question has been preserved — please try again shortly.';

function parseNumericHttpStatus(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === 'string' && /^\d{3}$/.test(val.trim())) {
    return Number(val.trim());
  }
  return undefined;
}

function extractStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  for (const key of ['status', 'statusCode', 'code']) {
    const parsed = parseNumericHttpStatus(record[key]);
    if (parsed !== undefined) {
      return parsed;
    }
  }
  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>;
    const nestedCode =
      parseNumericHttpStatus(nested.code) ??
      parseNumericHttpStatus(nested.status);
    if (nestedCode !== undefined) return nestedCode;
  }
  if (record.response && typeof record.response === 'object') {
    const resp = record.response as Record<string, unknown>;
    const respStatus =
      parseNumericHttpStatus(resp.status) ??
      parseNumericHttpStatus(resp.statusCode);
    if (respStatus !== undefined) return respStatus;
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

function collectMetadataText(err: unknown): string {
  const parts: string[] = [];
  const rawMessage = extractMessageFromError(err);
  if (rawMessage) parts.push(rawMessage);

  const visit = (value: unknown, depth = 0): void => {
    if (depth > 5 || value === null || value === undefined) return;
    if (typeof value === 'string') {
      parts.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      for (const key of [
        'quotaId',
        'quotaMetric',
        'quotaDimensions',
        'violations',
        'details',
        'error',
        'reason',
        'status',
        'message',
        'metadata',
      ]) {
        if (key in obj) {
          visit(obj[key], depth + 1);
        }
      }
    }
  };

  if (err && typeof err === 'object') {
    visit(err, 0);
  }

  // Google GenAI ApiError often embeds a JSON payload inside Error.message
  const firstBrace = rawMessage.indexOf('{');
  const lastBrace = rawMessage.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(rawMessage.slice(firstBrace, lastBrace + 1));
      visit(parsed, 0);
    } catch {
      // Ignore malformed JSON substrings
    }
  }

  return parts.join(' ');
}

function classifyQuota429(err: unknown): ClassifiedGeminiError {
  const metadataText = collectMetadataText(err);
  const lower = metadataText.toLowerCase();

  const hasExplicitDaily =
    /perday|requestsperday|tokensperday|per_day|\brpd\b|requests per day|tokens per day|daily limit|daily quota|per day/i.test(
      metadataText
    );
  const hasExplicitPerMinute =
    /perminute|requestsperminute|tokensperminute|per_minute|\brpm\b|\btpm\b|requests per minute|tokens per minute|per minute/i.test(
      metadataText
    );

  // Explicit daily quota metadata takes precedence; if only per-minute metadata is present, classify as RATE_LIMIT_EXCEEDED.
  if (hasExplicitPerMinute && !hasExplicitDaily) {
    return {
      code: 'RATE_LIMIT_EXCEEDED',
      httpStatus: 429,
      retryable: true,
      userMessage: FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE,
    };
  }

  if (!hasExplicitDaily && lower.includes('too many requests') && lower.includes('minute')) {
    return {
      code: 'RATE_LIMIT_EXCEEDED',
      httpStatus: 429,
      retryable: true,
      userMessage: FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE,
    };
  }

  return {
    code: 'DAILY_QUOTA_EXHAUSTED',
    httpStatus: 429,
    retryable: false,
    userMessage: FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
  };
}

export function isQuotaErrorCode(code: GeminiReliabilityErrorCode): boolean {
  return code === 'DAILY_QUOTA_EXHAUSTED' || code === 'RATE_LIMIT_EXCEEDED';
}

export function isFallbackUnavailableError(err: unknown): boolean {
  const status = extractStatusFromError(err);
  if (status === 403 || status === 404) {
    return true;
  }
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();
  return (
    /\b403\b/.test(rawMessage) ||
    /\b404\b/.test(rawMessage) ||
    lower.includes('permission_denied') ||
    lower.includes('permission denied') ||
    lower.includes('not_found') ||
    lower.includes('is not found for api version') ||
    lower.includes('model not found')
  );
}

function extractDiagnosticStatusFromError(
  err: unknown,
  fallbackHttpStatus?: number
): number | 'unknown' {
  const numeric = extractStatusFromError(err);
  if (typeof numeric === 'number') {
    return numeric;
  }
  const rawMessage = extractMessageFromError(err);
  const match = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  if (match) {
    return Number(match[1]);
  }
  if (typeof fallbackHttpStatus === 'number') {
    return fallbackHttpStatus;
  }
  return 'unknown';
}

/**
 * Classifies Gemini SDK / HTTP errors into safe, user-friendly categories.
 * Never exposes raw API keys, credentials, or upstream Google error payloads.
 */
export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const status = extractStatusFromError(err);
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();

  if (status === 503) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  if (status === 429) {
    return classifyQuota429(err);
  }

  // Explicit non-429, non-503 HTTP status codes (e.g. 400, 401, 403, 404, 500, 502, 504)
  // must NEVER catch HTTP 503 or 429 and must never be misclassified as MODEL_UNAVAILABLE.
  if (
    typeof status === 'number' &&
    status >= 400 &&
    status !== 429 &&
    status !== 503
  ) {
    return {
      code: 'GEMINI_INTERNAL_ERROR',
      httpStatus: 500,
      retryable: false,
      userMessage: FRIENDLY_GENERIC_AI_ERROR_MESSAGE,
    };
  }

  const isQuotaExhausted =
    /\b429\b/.test(rawMessage) ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests');

  if (isQuotaExhausted) {
    return classifyQuota429(err);
  }

  const hasExplicitNon503StatusInMessage =
    (/(?:http|status|code|got status)[:=\s"]*\b(400|401|403|404|500|502|504)\b/i.test(
      rawMessage
    ) ||
      /\b(400|401|403|404|500|502|504)\s+(?:bad[_\s]request|unauthorized|forbidden|permission[_\s]denied|not[_\s]found|internal|bad[_\s]gateway|gateway[_\s]timeout)/i.test(
        rawMessage
      )) &&
    !/\b503\b/.test(rawMessage);

  const isUnavailable =
    !hasExplicitNon503StatusInMessage &&
    (/\b503\b/.test(rawMessage) ||
      lower.includes('unavailable') ||
      lower.includes('high demand') ||
      lower.includes('overloaded') ||
      lower.includes('service unavailable'));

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

export interface GeminiFallbackDiagnostics {
  primaryModel: string;
  primaryStatus: number | 'unknown';
  fallbackAttempted: boolean;
  fallbackModel: string | null;
  fallbackStatus: number | 'unknown' | null;
}

export interface QuotaFallbackOptions extends RetryOptions {
  primaryModel?: string;
  fallbackModel?: string;
}

export interface QuotaFallbackExecutionResult<T> {
  value: T;
  modelUsed: string;
  usedFallback: boolean;
  attempts: number;
  delaysMs: number[];
  diagnostics: GeminiFallbackDiagnostics;
}

export class GeminiExecutionError extends Error {
  readonly classified: ClassifiedGeminiError;
  readonly attempts: number;
  readonly delaysMs: number[];
  readonly diagnostics?: GeminiFallbackDiagnostics;

  constructor(
    classified: ClassifiedGeminiError,
    attempts: number,
    delaysMs: number[],
    diagnostics?: GeminiFallbackDiagnostics
  ) {
    super(classified.userMessage);
    this.name = 'GeminiExecutionError';
    this.classified = classified;
    this.attempts = attempts;
    this.delaysMs = delaysMs;
    this.diagnostics = diagnostics;
  }
}

/**
 * Executes a Gemini generation function on a single model with:
 * - Zero retries on HTTP 429 (daily quota exhaustion or per-minute rate limit)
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

      // Never retry HTTP 429 quota/rate-limit errors or non-retryable errors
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

/**
 * Layered quota fallback on top of executeGeminiWithRetry:
 * 1. Always attempts primaryModel (gemini-4-hydrogen) first via executeGeminiWithRetry.
 * 2. If primary returns 503, retries boundedly on primary ONLY (never switches models).
 * 3. ONLY if primary returns a genuine 429 (daily or per-minute), tries fallbackModel
 *    (gemini-3.8-flash) at most once with zero 429 retries on either model.
 * 4. If fallback returns 403/404, throws a sanitized FALLBACK_UNAVAILABLE error.
 */
export async function executeGeminiWithQuotaFallback<T>(
  operation: (model: string) => Promise<T>,
  options: QuotaFallbackOptions = {}
): Promise<QuotaFallbackExecutionResult<T>> {
  const primaryModel = options.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = options.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  let lastPrimaryRawError: unknown;

  try {
    const primaryResult = await executeGeminiWithRetry(async () => {
      try {
        return await operation(primaryModel);
      } catch (primaryErr) {
        lastPrimaryRawError = primaryErr;
        throw primaryErr;
      }
    }, options);

    return {
      value: primaryResult.value,
      modelUsed: primaryModel,
      usedFallback: false,
      attempts: primaryResult.attempts,
      delaysMs: primaryResult.delaysMs,
      diagnostics: {
        primaryModel,
        primaryStatus: 200,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
      },
    };
  } catch (err) {
    if (!(err instanceof GeminiExecutionError)) {
      throw err;
    }

    const primaryStatus = extractDiagnosticStatusFromError(
      lastPrimaryRawError,
      err.classified.httpStatus
    );

    if (!isQuotaErrorCode(err.classified.code)) {
      throw new GeminiExecutionError(
        err.classified,
        err.attempts,
        err.delaysMs,
        {
          primaryModel,
          primaryStatus,
          fallbackAttempted: false,
          fallbackModel: null,
          fallbackStatus: null,
        }
      );
    }

    try {
      const fallbackValue = await operation(fallbackModel);
      return {
        value: fallbackValue,
        modelUsed: fallbackModel,
        usedFallback: true,
        attempts: 2,
        delaysMs: [],
        diagnostics: {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: 200,
        },
      };
    } catch (fallbackErr) {
      if (isFallbackUnavailableError(fallbackErr)) {
        const fallbackStatus = extractDiagnosticStatusFromError(fallbackErr, 404);
        throw new GeminiExecutionError(
          {
            code: 'FALLBACK_UNAVAILABLE',
            httpStatus: 503,
            retryable: false,
            userMessage: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE,
          },
          2,
          [],
          {
            primaryModel,
            primaryStatus,
            fallbackAttempted: true,
            fallbackModel,
            fallbackStatus,
          }
        );
      }

      const fallbackClassified = classifyGeminiError(fallbackErr);
      const fallbackStatus = extractDiagnosticStatusFromError(
        fallbackErr,
        fallbackClassified.httpStatus
      );
      throw new GeminiExecutionError(fallbackClassified, 2, [], {
        primaryModel,
        primaryStatus,
        fallbackAttempted: true,
        fallbackModel,
        fallbackStatus,
      });
    }
  }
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

function sanitizeClientErrorMessage(rawMessage: string | undefined): string {
  if (!rawMessage) return FRIENDLY_GENERIC_AI_ERROR_MESSAGE;
  const trimmed = rawMessage.trim();
  if (
    !trimmed ||
    trimmed.startsWith('{') ||
    trimmed.includes('"error"') ||
    trimmed.includes('RESOURCE_EXHAUSTED') ||
    trimmed.includes('AIza') ||
    trimmed.includes('quotaMetric')
  ) {
    return FRIENDLY_GENERIC_AI_ERROR_MESSAGE;
  }
  return trimmed;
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

  if (rawCode === 'FALLBACK_UNAVAILABLE') {
    return new AssistantApiError({
      status: 503,
      errorCode: 'FALLBACK_UNAVAILABLE',
      retryable: false,
      message: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE,
    });
  }

  if (status === 429 || rawCode === 'DAILY_QUOTA_EXHAUSTED' || rawCode === 'RATE_LIMIT_EXCEEDED') {
    if (rawCode === 'CONCURRENT_REQUEST') {
      return new AssistantApiError({
        status: 429,
        errorCode: 'CONCURRENT_REQUEST',
        retryable: false,
        message: FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
      });
    }
    if (rawCode === 'RATE_LIMIT_EXCEEDED') {
      return new AssistantApiError({
        status: 429,
        errorCode: 'RATE_LIMIT_EXCEEDED',
        retryable: true,
        message: FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE,
      });
    }
    return new AssistantApiError({
      status: 429,
      errorCode: 'DAILY_QUOTA_EXHAUSTED',
      retryable: false,
      message: FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
    });
  }

  if (rawCode === 'MODEL_UNAVAILABLE' || (status === 503 && !rawCode)) {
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
        sanitizeClientErrorMessage(rawMessage) === FRIENDLY_GENERIC_AI_ERROR_MESSAGE
          ? 'Authentication required. Please sign in to use the AI Legal Assistant.'
          : sanitizeClientErrorMessage(rawMessage),
    });
  }

  return new AssistantApiError({
    status,
    errorCode: 'GEMINI_INTERNAL_ERROR',
    retryable: false,
    message: sanitizeClientErrorMessage(rawMessage),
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
