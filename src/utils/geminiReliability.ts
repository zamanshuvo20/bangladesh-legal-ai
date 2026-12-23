export const PRIMARY_GEMINI_MODEL = 'gemini-helium';
export const SECOND_GEMINI_MODEL = 'gemini-3.8-flash';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_ATTEMPT_TIMEOUT_MS = 20_000;
export const GEMINI_TOTAL_TIMEOUT_MS = 35_000;
export const GEMINI_PRIMARY_MAX_RETRIES = 2;
export const GEMINI_FALLBACK_MAX_RETRIES = 1;
export const GEMINI_RETRY_BASE_DELAY_MS = 1_000;
export const GEMINI_RETRY_JITTER_MAX_MS = 300;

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
  httpStatus: 400 | 401 | 403 | 429 | 503 | 500 | 504;
  retryable: boolean;
  userMessage: string;
}

export const FRIENDLY_QUOTA_EXHAUSTED_MESSAGE =
  'The AI assistant has reached its daily limit. Your question and conversation have been preserved — please try again later.';

export const FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE =
  'The AI assistant is temporarily busy due to per-minute request limits. Your question has been preserved — please wait a moment and try again.';

export const FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE =
  'The AI assistant has reached its daily limit and the fallback model is currently unavailable. Your question has been preserved — please try again later.';

export const FRIENDLY_MODEL_UNAVAILABLE_MESSAGE =
  'AI Service Temporarily Busy: Our AI models are temporarily busy or unavailable. Your question has been preserved — please click Retry in a few moments.';

export const FRIENDLY_CONCURRENT_REQUEST_MESSAGE =
  'Your previous question is still being analyzed. Please wait a moment before sending another request.';

export const FRIENDLY_GENERIC_AI_ERROR_MESSAGE =
  'Unable to generate AI guidance right now. Your question has been preserved — please try again shortly.';

function parseNumericHttpStatus(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 100 && val <= 599) {
    return val;
  }
  if (typeof val === 'string' && /^\d{3}$/.test(val.trim())) {
    const parsed = Number(val.trim());
    if (parsed >= 100 && parsed <= 599) {
      return parsed;
    }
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

function tryParseEmbeddedErrorJson(rawMessage: string): Record<string, unknown> | undefined {
  const firstBrace = rawMessage.indexOf('{');
  const lastBrace = rawMessage.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return undefined;
  try {
    const parsed = JSON.parse(rawMessage.slice(firstBrace, lastBrace + 1));
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore malformed JSON substrings
  }
  return undefined;
}

function extractStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  for (const key of ['status', 'statusCode', 'httpStatus', 'code']) {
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
  const rawMessage = extractMessageFromError(err);
  const embedded = tryParseEmbeddedErrorJson(rawMessage);
  if (embedded) {
    const errObj =
      embedded.error && typeof embedded.error === 'object'
        ? (embedded.error as Record<string, unknown>)
        : embedded;
    const embeddedStatus =
      parseNumericHttpStatus(errObj.code) ??
      parseNumericHttpStatus(errObj.status);
    if (embeddedStatus !== undefined) return embeddedStatus;
  }
  return undefined;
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
        'cause',
        'code',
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

  const parsed = tryParseEmbeddedErrorJson(rawMessage);
  if (parsed) {
    visit(parsed, 0);
  }

  return parts.join(' ');
}

export function sanitizeRealErrorMessage(err: unknown, fallback = ''): string {
  const rawMessage = extractMessageFromError(err);
  const embedded = tryParseEmbeddedErrorJson(rawMessage);
  const embeddedErr =
    embedded?.error && typeof embedded.error === 'object'
      ? (embedded.error as Record<string, unknown>)
      : embedded;
  const candidate =
    typeof embeddedErr?.message === 'string' && embeddedErr.message.trim()
      ? embeddedErr.message
      : rawMessage;

  const redacted = candidate
    .replace(/AIza[0-9A-Za-z_-]{5,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);

  return redacted || fallback;
}

const NETWORK_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNABORTED',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

export function isGeminiTimeoutError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (rec.isTimeout === true || rec.name === 'AssistantTimeoutError' || rec.name === 'TimeoutError') {
      return true;
    }
    if (rec.name === 'AbortError') {
      return true;
    }
  }
  const status = extractStatusFromError(err);
  if (status === 504) return true;
  const rawMessage = extractMessageFromError(err);
  return /\b504\b|timed?\s*out|\btimeout\b|deadline[_\s]exceeded/i.test(rawMessage);
}

export function isGeminiNetworkError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    const code = typeof rec.code === 'string' ? rec.code.toUpperCase() : '';
    if (NETWORK_ERROR_CODES.has(code)) return true;
    if (rec.cause && typeof rec.cause === 'object') {
      const causeCode =
        typeof (rec.cause as Record<string, unknown>).code === 'string'
          ? String((rec.cause as Record<string, unknown>).code).toUpperCase()
          : '';
      if (NETWORK_ERROR_CODES.has(causeCode)) return true;
    }
  }
  const msg = collectMetadataText(err).toLowerCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network error') ||
    msg.includes('network request failed') ||
    msg.includes('socket hang up') ||
    msg.includes('connection reset') ||
    msg.includes('connection refused') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('eai_again') ||
    msg.includes('econnrefused') ||
    msg.includes('und_err_')
  );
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

  // Per policy: HTTP 429 is always retryable (retry primary 2x, then fallback 1x).
  return {
    code: hasExplicitDaily ? 'DAILY_QUOTA_EXHAUSTED' : 'RATE_LIMIT_EXCEEDED',
    httpStatus: 429,
    retryable: true,
    userMessage: hasExplicitDaily
      ? FRIENDLY_QUOTA_EXHAUSTED_MESSAGE
      : FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE,
  };
}

export function isQuotaErrorCode(code: GeminiReliabilityErrorCode): boolean {
  return code === 'DAILY_QUOTA_EXHAUSTED' || code === 'RATE_LIMIT_EXCEEDED';
}

export function isFallbackUnavailableError(err: unknown): boolean {
  const status = extractStatusFromError(err);
  if (status === 404) {
    return true;
  }
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();
  return (
    /\b404\b/.test(rawMessage) ||
    lower.includes('not_found') ||
    lower.includes('is not found for api version') ||
    lower.includes('model not found')
  );
}

export function isRetryableGeminiError(err: unknown): boolean {
  return classifyGeminiError(err).retryable;
}

export function extractDiagnosticStatusFromError(
  err: unknown,
  fallbackHttpStatus?: number
): number | 'network' | 'timeout' | 'unknown' {
  if (isGeminiTimeoutError(err)) {
    const numericTimeout = extractStatusFromError(err);
    return numericTimeout ?? 504;
  }
  const numeric = extractStatusFromError(err);
  if (typeof numeric === 'number') {
    return numeric;
  }
  const rawMessage = extractMessageFromError(err);
  const match = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  if (match) {
    return Number(match[1]);
  }
  if (isGeminiNetworkError(err)) {
    return 'network';
  }
  if (typeof fallbackHttpStatus === 'number') {
    return fallbackHttpStatus;
  }
  return 'unknown';
}

function detectNonRetryableAuthOrBadRequestStatus(
  err: unknown,
  explicitStatus: number | undefined,
  rawMessage: string
): 400 | 401 | 403 | undefined {
  if (explicitStatus === 400 || explicitStatus === 401 || explicitStatus === 403) {
    return explicitStatus;
  }
  const lower = rawMessage.toLowerCase();
  if (
    /(?:http|status|code|got status)[:=\s"]*\b400\b/i.test(rawMessage) ||
    /\b400\s+(?:bad[_\s]request|invalid[_\s]argument)/i.test(rawMessage) ||
    lower.includes('invalid_argument')
  ) {
    return 400;
  }
  if (
    /(?:http|status|code|got status)[:=\s"]*\b401\b/i.test(rawMessage) ||
    /\b401\s+(?:unauthorized|unauthenticated)/i.test(rawMessage) ||
    lower.includes('unauthenticated')
  ) {
    return 401;
  }
  if (
    /(?:http|status|code|got status)[:=\s"]*\b403\b/i.test(rawMessage) ||
    /\b403\s+(?:forbidden|permission[_\s]denied)/i.test(rawMessage) ||
    lower.includes('permission_denied') ||
    lower.includes('permission denied')
  ) {
    return 403;
  }
  return undefined;
}

/**
 * Classifies Gemini SDK / HTTP errors:
 * - Retryable: HTTP 429, 500, 503, 504, network errors, timeouts.
 * - Non-retryable: HTTP 400, 401, 403 (returns sanitized real error message, never retried).
 */
export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const status = extractStatusFromError(err);
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();

  // 1. Strict non-retryable client/auth errors (400, 401, 403): preserve real sanitized error
  const nonRetryableStatus = detectNonRetryableAuthOrBadRequestStatus(
    err,
    status,
    rawMessage
  );
  if (nonRetryableStatus !== undefined) {
    const defaultLabel =
      nonRetryableStatus === 400
        ? 'Invalid request sent to the AI service (HTTP 400).'
        : nonRetryableStatus === 401
        ? 'AI service authentication failed (HTTP 401).'
        : 'Access denied by the AI service (HTTP 403).';
    return {
      code:
        nonRetryableStatus === 401 || nonRetryableStatus === 403
          ? 'AUTH_REQUIRED'
          : 'GEMINI_INTERNAL_ERROR',
      httpStatus: nonRetryableStatus,
      retryable: false,
      userMessage: sanitizeRealErrorMessage(err, defaultLabel),
    };
  }

  // 2. Explicit retryable HTTP statuses: 429, 500, 503, 504
  if (status === 429) {
    return classifyQuota429(err);
  }

  if (status === 503) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  if (status === 500) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 500,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  if (status === 504) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 504,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  // 3. Explicit non-retryable 404 or 4xx/502
  if (typeof status === 'number' && status >= 400) {
    return {
      code: 'GEMINI_INTERNAL_ERROR',
      httpStatus: 500,
      retryable: false,
      userMessage: sanitizeRealErrorMessage(err, FRIENDLY_GENERIC_AI_ERROR_MESSAGE),
    };
  }

  // 4. Timeouts and network errors -> retryable
  if (isGeminiTimeoutError(err)) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 504,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  if (isGeminiNetworkError(err)) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  // 5. Message-based retryable classification (429 / 500 / 503 / 504)
  const isQuotaExhausted =
    /\b429\b/.test(rawMessage) ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests');

  if (isQuotaExhausted) {
    return classifyQuota429(err);
  }

  const isTransientServerText =
    /\b(500|503|504)\b/.test(rawMessage) ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('service unavailable') ||
    lower.includes('internal server error') ||
    lower.includes('gateway timeout');

  if (isTransientServerText) {
    return {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: /\b500\b/.test(rawMessage) ? 500 : /\b504\b/.test(rawMessage) ? 504 : 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
  }

  return {
    code: 'GEMINI_INTERNAL_ERROR',
    httpStatus: 500,
    retryable: false,
    userMessage: sanitizeRealErrorMessage(err, FRIENDLY_GENERIC_AI_ERROR_MESSAGE),
  };
}

export interface GeminiAttemptLog {
  event: 'gemini_attempt_error' | 'gemini_attempt_success' | 'gemini_final_error';
  model: string;
  modelUsed?: string;
  attemptNumber: number;
  httpStatus: number | 'network' | 'timeout' | 'unknown';
  usedFallback: boolean;
  streamStarted?: boolean;
  msToFirstToken?: number | null;
  reason?: string;
  retryable?: boolean;
  error?: string;
}

export function logGeminiAttemptEvent(entry: GeminiAttemptLog): void {
  const payload = JSON.stringify(entry);
  if (entry.event === 'gemini_attempt_success') {
    console.info(payload);
  } else {
    console.error(payload);
  }
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  jitterMaxMs?: number;
  attemptTimeoutMs?: number;
  deadlineAtMs?: number;
  modelName?: string;
  usedFallback?: boolean;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  logger?: (entry: GeminiAttemptLog) => void;
}

export interface RetryExecutionResult<T> {
  value: T;
  attempts: number;
  delaysMs: number[];
}

export interface GeminiFallbackDiagnostics {
  primaryModel: string;
  primaryStatus: number | 'network' | 'timeout' | 'unknown';
  fallbackAttempted: boolean;
  fallbackModel: string | null;
  fallbackStatus: number | 'network' | 'timeout' | 'unknown' | null;
}

export interface QuotaFallbackOptions extends RetryOptions {
  primaryModel?: string;
  fallbackModel?: string;
  fallbackMaxRetries?: number;
  totalTimeoutMs?: number;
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

export function computeExponentialBackoffDelayMs(params: {
  retryIndex: number;
  baseDelayMs?: number;
  jitterMaxMs?: number;
  random?: () => number;
}): number {
  const baseDelayMs = params.baseDelayMs ?? GEMINI_RETRY_BASE_DELAY_MS;
  const jitterMaxMs = params.jitterMaxMs ?? GEMINI_RETRY_JITTER_MAX_MS;
  const random = params.random ?? Math.random;
  const exponentialMs = baseDelayMs * Math.pow(2, params.retryIndex);
  const clampedRandom = Math.max(0, Math.min(1, random()));
  const jitterMs = Math.floor(clampedRandom * jitterMaxMs);
  return exponentialMs + jitterMs;
}

async function runOperationWithTimeout<T>(params: {
  operation: () => Promise<T>;
  timeoutMs?: number;
}): Promise<T> {
  const { operation, timeoutMs } = params;
  if (!timeoutMs || timeoutMs <= 0 || !Number.isFinite(timeoutMs)) {
    return operation();
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(
        Object.assign(new Error(`Gemini request timed out after ${timeoutMs}ms`), {
          name: 'TimeoutError',
          isTimeout: true,
          status: 504,
        })
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation(), timeoutPromise]);
  } catch (err) {
    if (timedOut) {
      throw Object.assign(new Error(`Gemini request timed out after ${timeoutMs}ms`), {
        name: 'TimeoutError',
        isTimeout: true,
        status: 504,
      });
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Executes a Gemini generation function on a single model with:
 * - Zero retries on non-retryable errors (HTTP 400, 401, 403)
 * - Up to maxRetries (default 2) with exponential backoff (1s, 2s) + jitter (0-300ms)
 *   on retryable errors (HTTP 429, 500, 503, 504, network errors, timeouts)
 * - Bounded by per-attempt timeout (20s) and optional overall deadline
 */
export async function executeGeminiWithRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<RetryExecutionResult<T>> {
  const maxRetries = Math.min(Math.max(0, options.maxRetries ?? GEMINI_PRIMARY_MAX_RETRIES), 4);
  const baseDelayMs = options.baseDelayMs ?? GEMINI_RETRY_BASE_DELAY_MS;
  const jitterMaxMs = options.jitterMaxMs ?? GEMINI_RETRY_JITTER_MAX_MS;
  const attemptTimeoutMs = options.attemptTimeoutMs ?? GEMINI_ATTEMPT_TIMEOUT_MS;
  const now = options.now ?? (() => Date.now());
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = options.random ?? Math.random;
  const logger = options.logger ?? logGeminiAttemptEvent;
  const modelName = options.modelName ?? PRIMARY_GEMINI_MODEL;
  const usedFallback = options.usedFallback ?? false;

  const delaysMs: number[] = [];

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const remainingBudgetMs =
      typeof options.deadlineAtMs === 'number'
        ? options.deadlineAtMs - now()
        : undefined;

    if (typeof remainingBudgetMs === 'number' && remainingBudgetMs <= 0) {
      const capErr: ClassifiedGeminiError = {
        code: 'MODEL_UNAVAILABLE',
        httpStatus: 504,
        retryable: true,
        userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
      };
      throw new GeminiExecutionError(capErr, attempt, delaysMs);
    }

    const effectiveTimeoutMs =
      typeof remainingBudgetMs === 'number'
        ? Math.min(attemptTimeoutMs, remainingBudgetMs)
        : attemptTimeoutMs;

    try {
      const value = await runOperationWithTimeout({
        operation,
        timeoutMs: effectiveTimeoutMs,
      });
      logger({
        event: 'gemini_attempt_success',
        model: modelName,
        attemptNumber: attempt + 1,
        httpStatus: 200,
        usedFallback,
      });
      return {
        value,
        attempts: attempt + 1,
        delaysMs,
      };
    } catch (err) {
      const classified = classifyGeminiError(err);
      const diagnosticStatus = extractDiagnosticStatusFromError(err, classified.httpStatus);

      logger({
        event: 'gemini_attempt_error',
        model: modelName,
        attemptNumber: attempt + 1,
        httpStatus: diagnosticStatus,
        usedFallback,
        retryable: classified.retryable,
        ...(classified.retryable
          ? {}
          : { error: sanitizeRealErrorMessage(err, classified.userMessage) }),
      });

      if (!classified.retryable) {
        throw new GeminiExecutionError(classified, attempt + 1, delaysMs);
      }

      if (attempt >= maxRetries) {
        throw new GeminiExecutionError(classified, attempt + 1, delaysMs);
      }

      const delayMs = computeExponentialBackoffDelayMs({
        retryIndex: attempt,
        baseDelayMs,
        jitterMaxMs,
        random,
      });

      if (typeof options.deadlineAtMs === 'number') {
        const remainingBeforeSleep = options.deadlineAtMs - now();
        if (delayMs >= remainingBeforeSleep) {
          throw new GeminiExecutionError(classified, attempt + 1, delaysMs);
        }
      }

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
 * Resilient Gemini execution with retries and fallback:
 * 1. Primary model retries up to 2 times with exponential backoff (1s, 2s) + jitter (0-300ms)
 *    on retryable errors (429, 500, 503, 504, network errors, timeouts).
 * 2. Non-retryable errors (400, 401, 403) fail immediately with their real sanitized error
 *    (logged, never retried, never switched to fallback).
 * 3. If primary still fails with a retryable error, calls fallbackModel once with 1 retry
 *    (same exponential backoff + jitter) within the overall ~35s cap.
 * 4. Only if both primary and fallback fail on retryable errors, returns "AI Service Temporarily Busy".
 */
export async function executeGeminiWithQuotaFallback<T>(
  operation: (model: string) => Promise<T>,
  options: QuotaFallbackOptions = {}
): Promise<QuotaFallbackExecutionResult<T>> {
  const primaryModel = options.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = options.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  const totalTimeoutMs = options.totalTimeoutMs ?? GEMINI_TOTAL_TIMEOUT_MS;
  const fallbackMaxRetries = options.fallbackMaxRetries ?? GEMINI_FALLBACK_MAX_RETRIES;
  const now = options.now ?? (() => Date.now());
  const logger = options.logger ?? logGeminiAttemptEvent;

  const deadlineAtMs =
    typeof options.deadlineAtMs === 'number'
      ? options.deadlineAtMs
      : Number.isFinite(totalTimeoutMs) && totalTimeoutMs > 0
      ? now() + totalTimeoutMs
      : undefined;

  let lastPrimaryRawError: unknown;

  try {
    const primaryResult = await executeGeminiWithRetry(
      async () => {
        try {
          return await operation(primaryModel);
        } catch (primaryErr) {
          lastPrimaryRawError = primaryErr;
          throw primaryErr;
        }
      },
      {
        ...options,
        modelName: primaryModel,
        usedFallback: false,
        deadlineAtMs,
        maxRetries: options.maxRetries ?? GEMINI_PRIMARY_MAX_RETRIES,
      }
    );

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

    // Non-retryable 400 / 401 / 403 -> fail immediately without fallback and show real error
    if (!err.classified.retryable) {
      logger({
        event: 'gemini_final_error',
        model: primaryModel,
        attemptNumber: err.attempts,
        httpStatus: primaryStatus,
        usedFallback: false,
        retryable: false,
        error: err.classified.userMessage,
      });
      throw new GeminiExecutionError(err.classified, err.attempts, err.delaysMs, {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
      });
    }

    // Check overall cap before attempting fallback
    if (typeof deadlineAtMs === 'number' && deadlineAtMs - now() <= 0) {
      const capError: ClassifiedGeminiError = {
        code: 'MODEL_UNAVAILABLE',
        httpStatus: 503,
        retryable: true,
        userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
      };
      throw new GeminiExecutionError(capError, err.attempts, err.delaysMs, {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
      });
    }

    let lastFallbackRawError: unknown;
    try {
      const fallbackResult = await executeGeminiWithRetry(
        async () => {
          try {
            return await operation(fallbackModel);
          } catch (fbErr) {
            lastFallbackRawError = fbErr;
            throw fbErr;
          }
        },
        {
          ...options,
          modelName: fallbackModel,
          usedFallback: true,
          deadlineAtMs,
          maxRetries: fallbackMaxRetries,
        }
      );

      return {
        value: fallbackResult.value,
        modelUsed: fallbackModel,
        usedFallback: true,
        attempts: err.attempts + fallbackResult.attempts,
        delaysMs: [...err.delaysMs, ...fallbackResult.delaysMs],
        diagnostics: {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: 200,
        },
      };
    } catch (fallbackErr) {
      const fbExecErr =
        fallbackErr instanceof GeminiExecutionError ? fallbackErr : undefined;
      const totalAttempts = err.attempts + (fbExecErr?.attempts ?? 1);
      const totalDelays = [...err.delaysMs, ...(fbExecErr?.delaysMs ?? [])];
      const rawFbErr = lastFallbackRawError ?? fallbackErr;

      const fbStatus = extractDiagnosticStatusFromError(
        rawFbErr,
        fbExecErr?.classified.httpStatus
      );
      const fbClassified = fbExecErr?.classified ?? classifyGeminiError(rawFbErr);

      if (!fbClassified.retryable) {
        if (isFallbackUnavailableError(rawFbErr)) {
          throw new GeminiExecutionError(
            {
              code: 'FALLBACK_UNAVAILABLE',
              httpStatus: 503,
              retryable: false,
              userMessage: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE,
            },
            totalAttempts,
            totalDelays,
            {
              primaryModel,
              primaryStatus,
              fallbackAttempted: true,
              fallbackModel,
              fallbackStatus: fbStatus,
            }
          );
        }

        logger({
          event: 'gemini_final_error',
          model: fallbackModel,
          attemptNumber: totalAttempts,
          httpStatus: fbStatus,
          usedFallback: true,
          retryable: false,
          error: fbClassified.userMessage,
        });
        throw new GeminiExecutionError(fbClassified, totalAttempts, totalDelays, {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: fbStatus,
        });
      }

      // Both primary and fallback failed with retryable errors -> show "AI Service Temporarily Busy"
      const busyClassified: ClassifiedGeminiError = {
        code: 'MODEL_UNAVAILABLE',
        httpStatus: 503,
        retryable: true,
        userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
      };
      logger({
        event: 'gemini_final_error',
        model: fallbackModel,
        attemptNumber: totalAttempts,
        httpStatus: fbStatus,
        usedFallback: true,
        retryable: true,
        error: busyClassified.userMessage,
      });
      throw new GeminiExecutionError(busyClassified, totalAttempts, totalDelays, {
        primaryModel,
        primaryStatus,
        fallbackAttempted: true,
        fallbackModel,
        fallbackStatus: fbStatus,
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
    const cleaned = sanitizeRealErrorMessage(trimmed);
    if (
      !cleaned ||
      cleaned === trimmed ||
      cleaned.includes('RESOURCE_EXHAUSTED') ||
      cleaned.includes('quotaMetric')
    ) {
      return FRIENDLY_GENERIC_AI_ERROR_MESSAGE;
    }
    return cleaned;
  }
  return sanitizeRealErrorMessage(trimmed, FRIENDLY_GENERIC_AI_ERROR_MESSAGE);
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

  if (rawCode === 'CONCURRENT_REQUEST') {
    return new AssistantApiError({
      status: 429,
      errorCode: 'CONCURRENT_REQUEST',
      retryable: false,
      message: FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
    });
  }

  if (status === 400) {
    const realMsg = sanitizeRealErrorMessage(
      rawMessage,
      'Invalid request sent to the AI Legal Assistant (HTTP 400).'
    );
    console.error('[Assistant Client Error]', { status: 400, errorCode: rawCode, message: realMsg });
    return new AssistantApiError({
      status: 400,
      errorCode: 'GEMINI_INTERNAL_ERROR',
      retryable: false,
      message: realMsg,
    });
  }

  if (status === 401 || status === 403) {
    const fallbackAuthMsg =
      status === 401
        ? 'Authentication required. Please sign in to use the AI Legal Assistant.'
        : 'Access denied (HTTP 403).';
    const realMsg = sanitizeRealErrorMessage(rawMessage, fallbackAuthMsg);
    console.error('[Assistant Client Error]', { status, errorCode: rawCode, message: realMsg });
    return new AssistantApiError({
      status,
      errorCode: 'AUTH_REQUIRED',
      retryable: false,
      message: realMsg,
    });
  }

  if (rawCode === 'MODEL_UNAVAILABLE') {
    return new AssistantApiError({
      status: status >= 400 ? status : 503,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    });
  }

  if (status === 429 || rawCode === 'DAILY_QUOTA_EXHAUSTED' || rawCode === 'RATE_LIMIT_EXCEEDED') {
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
      retryable: true,
      message: FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
    });
  }

  if (status === 500 || status === 503 || status === 504) {
    if (rawCode === 'GEMINI_INTERNAL_ERROR' && record.retryable === false) {
      return new AssistantApiError({
        status,
        errorCode: 'GEMINI_INTERNAL_ERROR',
        retryable: false,
        message: sanitizeClientErrorMessage(rawMessage),
      });
    }
    return new AssistantApiError({
      status,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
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
  release: (options?: { clearDuplicateCooldown?: boolean }) => void;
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
    release(options?: { clearDuplicateCooldown?: boolean }): void {
      locked = false;
      if (options?.clearDuplicateCooldown) {
        lastQuestion = '';
        lastFinishedAt = 0;
      } else {
        lastFinishedAt = Date.now();
      }
    },
    isLocked(): boolean {
      return locked;
    },
  };
}
