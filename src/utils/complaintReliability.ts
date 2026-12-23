import {
  classifyGeminiError,
  FALLBACK_GEMINI_MODEL,
  GeminiExecutionError,
  isFallbackUnavailableError,
  PRIMARY_GEMINI_MODEL,
  type ClassifiedGeminiError,
  type GeminiFallbackDiagnostics,
} from './geminiReliability.ts';

export const COMPLAINT_ROUTE_MAX_DURATION_SEC = 60;
export const COMPLAINT_SERVER_TIMEOUT_MS = 53_000;
export const COMPLAINT_PRIMARY_ATTEMPT_BUDGET_MS = 25_000;
export const COMPLAINT_MIN_FALLBACK_BUDGET_MS = 3_000;
export const COMPLAINT_MAX_OUTPUT_TOKENS = 1200;
export const COMPLAINT_IN_FLIGHT_TTL_MS = 58_000;

export const COMPLAINT_CONCURRENT_REQUEST_MESSAGE =
  'Your previous complaint letter request is still being generated. Please wait a moment before submitting again.';

export const COMPLAINT_QUOTA_EXHAUSTED_MESSAGE =
  'The complaint letter generator has reached its daily limit. Your form details are preserved — please try again later.';

export const COMPLAINT_RATE_LIMIT_EXCEEDED_MESSAGE =
  'The complaint letter service is temporarily busy due to request limits. Your form details are preserved — please wait a moment and click Retry.';

export const COMPLAINT_FALLBACK_UNAVAILABLE_MESSAGE =
  'The complaint letter service has reached its daily limit and the backup generator is currently unavailable. Your form details are preserved — please try again later.';

export const COMPLAINT_MODEL_UNAVAILABLE_MESSAGE =
  'The complaint letter service is temporarily experiencing high demand. Your form details are preserved — please click Retry in a few moments.';

export const COMPLAINT_GENERIC_ERROR_MESSAGE =
  'Unable to generate the complaint letter right now. Your form details are preserved — please click Retry.';

export function toComplaintFriendlyError(
  classified: ClassifiedGeminiError
): ClassifiedGeminiError {
  switch (classified.code) {
    case 'DAILY_QUOTA_EXHAUSTED':
      return { ...classified, userMessage: COMPLAINT_QUOTA_EXHAUSTED_MESSAGE };
    case 'RATE_LIMIT_EXCEEDED':
      return { ...classified, userMessage: COMPLAINT_RATE_LIMIT_EXCEEDED_MESSAGE };
    case 'FALLBACK_UNAVAILABLE':
      return { ...classified, userMessage: COMPLAINT_FALLBACK_UNAVAILABLE_MESSAGE };
    case 'MODEL_UNAVAILABLE':
      return { ...classified, userMessage: COMPLAINT_MODEL_UNAVAILABLE_MESSAGE };
    case 'CONCURRENT_REQUEST':
      return { ...classified, userMessage: COMPLAINT_CONCURRENT_REQUEST_MESSAGE };
    case 'GEMINI_INTERNAL_ERROR':
    default:
      return {
        ...classified,
        retryable: true,
        userMessage: COMPLAINT_GENERIC_ERROR_MESSAGE,
      };
  }
}

export interface ComplaintFallbackDiagnostics extends GeminiFallbackDiagnostics {
  primaryTimedOut: boolean;
  fallbackTimedOut: boolean;
  fallbackReason: 'timeout' | '429' | '503' | null;
}

export class ComplaintTimeoutError extends Error {
  readonly status = 504;
  readonly isComplaintTimeout = true;
  readonly diagnostics?: ComplaintFallbackDiagnostics;

  constructor(
    message = 'Complaint letter generation timed out before completing.',
    diagnostics?: ComplaintFallbackDiagnostics
  ) {
    super(message);
    this.name = 'ComplaintTimeoutError';
    this.diagnostics = diagnostics;
  }
}

/**
 * Selects a model-supported thinkingLevel for complaint generation:
 * - flash-lite models (e.g. gemini-3.5-flash-lite, gemini-3.1-flash-lite) support MINIMAL.
 * - gemini-3.7-flash and gemini-4-* models do NOT support MINIMAL (HTTP 400 INVALID_ARGUMENT)
 *   and instead accept LOW for lowest-latency reasoning.
 * - Other/unknown models omit thinkingConfig (undefined).
 */
export function getComplaintThinkingLevelName(
  model: string
): 'MINIMAL' | 'LOW' | undefined {
  const lower = (model || '').toLowerCase();
  if (lower.includes('flash-lite')) {
    return 'MINIMAL';
  }
  if (
    lower.includes('gemini-4-') ||
    lower.includes('gemini-3.8') ||
    lower.includes('gemini-helium')
  ) {
    return 'LOW';
  }
  return undefined;
}

export interface ComplaintBudgetExecutionOptions {
  primaryModel?: string;
  fallbackModel?: string;
  totalBudgetMs?: number;
  primaryBudgetMs?: number;
  minFallbackBudgetMs?: number;
  outerSignal?: AbortSignal;
  now?: () => number;
}

export interface ComplaintBudgetExecutionResult<T> {
  value: T;
  modelUsed: string;
  usedFallback: boolean;
  attempts: number;
  diagnostics: ComplaintFallbackDiagnostics;
}

function parseHttpStatusCandidate(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 100 && val <= 599) {
    return val;
  }
  if (typeof val === 'string' && /^\d{3}$/.test(val.trim())) {
    const parsed = Number(val.trim());
    if (parsed >= 100 && parsed <= 599) return parsed;
  }
  return undefined;
}

function extractRawStatus(err: unknown): number | 'unknown' {
  if (!err || typeof err !== 'object') return 'unknown';
  if (err instanceof Error && err.name === 'AbortError') {
    return 'unknown';
  }
  const rec = err as Record<string, unknown>;
  for (const key of ['status', 'statusCode', 'code']) {
    const parsed = parseHttpStatusCandidate(rec[key]);
    if (parsed !== undefined) return parsed;
  }
  if (rec.error && typeof rec.error === 'object') {
    const nested = rec.error as Record<string, unknown>;
    for (const key of ['code', 'status']) {
      const parsed = parseHttpStatusCandidate(nested[key]);
      if (parsed !== undefined) return parsed;
    }
  }
  const msg = err instanceof Error ? err.message : '';
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : 'unknown';
}

export function sanitizeGeminiDiagnosticError(err: unknown): {
  status: number | 'unknown';
  message: string;
} {
  const status = extractRawStatus(err);
  let rawMessage = '';
  if (err instanceof Error) {
    rawMessage = err.message;
  } else if (typeof err === 'string') {
    rawMessage = err;
  } else {
    try {
      rawMessage = JSON.stringify(err);
    } catch {
      rawMessage = String(err);
    }
  }

  const sanitized = rawMessage
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);

  return {
    status,
    message: sanitized || 'Unknown error',
  };
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ('isComplaintTimeout' in err && (err as { isComplaintTimeout?: boolean }).isComplaintTimeout) {
    return true;
  }
  const rawStatus = extractRawStatus(err);
  if (rawStatus === 504) return true;
  if (err instanceof Error && (err.name === 'TimeoutError' || /timed?\s*out/i.test(err.message))) {
    return true;
  }
  return false;
}

async function runAttemptWithBudget<T>(params: {
  model: string;
  budgetMs: number;
  outerSignal?: AbortSignal;
  operation: (args: {
    model: string;
    signal: AbortSignal;
    remainingMs: number;
  }) => Promise<T>;
}): Promise<T> {
  const { model, budgetMs, outerSignal, operation } = params;

  if (outerSignal?.aborted) {
    const abortErr = new Error('Client disconnected before generation started.');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  if (budgetMs <= 0) {
    throw new ComplaintTimeoutError();
  }

  const attemptController = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onOuterAbort = () => {
    attemptController.abort();
  };
  outerSignal?.addEventListener('abort', onOuterAbort, { once: true });

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      attemptController.abort();
      reject(new ComplaintTimeoutError());
    }, budgetMs);
  });

  try {
    return await Promise.race([
      operation({
        model,
        signal: attemptController.signal,
        remainingMs: budgetMs,
      }),
      timeoutPromise,
    ]);
  } catch (err) {
    if (timedOut && !outerSignal?.aborted) {
      throw new ComplaintTimeoutError();
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

/**
 * Executes complaint letter generation within a strict total time budget:
 * 1. Tries primaryModel once within primaryBudgetMs (bounded by remaining totalBudgetMs).
 * 2. If primary times out OR returns 429/503, retries ONCE with fallbackModel
 *    within the remaining time budget (without any further retries).
 * 3. Non-timeout, non-429/503 errors (e.g. 400, 401, 500) fail immediately.
 */
export async function executeComplaintWithFallbackAndBudget<T>(
  operation: (args: {
    model: string;
    signal: AbortSignal;
    remainingMs: number;
  }) => Promise<T>,
  options: ComplaintBudgetExecutionOptions = {}
): Promise<ComplaintBudgetExecutionResult<T>> {
  const primaryModel = options.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = options.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  const totalBudgetMs = options.totalBudgetMs ?? COMPLAINT_SERVER_TIMEOUT_MS;
  const primaryBudgetMs = options.primaryBudgetMs ?? COMPLAINT_PRIMARY_ATTEMPT_BUDGET_MS;
  const minFallbackBudgetMs = options.minFallbackBudgetMs ?? COMPLAINT_MIN_FALLBACK_BUDGET_MS;
  const outerSignal = options.outerSignal;
  const now = options.now ?? (() => Date.now());

  const startedAt = now();
  const deadlineAt = startedAt + totalBudgetMs;

  const remainingBeforePrimary = Math.max(0, deadlineAt - now());
  if (remainingBeforePrimary <= 0) {
    throw new ComplaintTimeoutError('Complaint letter generation time budget exhausted.', {
      primaryModel,
      primaryStatus: 504,
      fallbackAttempted: false,
      fallbackModel: null,
      fallbackStatus: null,
      primaryTimedOut: true,
      fallbackTimedOut: false,
      fallbackReason: null,
    });
  }

  const firstAttemptBudgetMs = Math.min(primaryBudgetMs, remainingBeforePrimary);

  try {
    const value = await runAttemptWithBudget({
      model: primaryModel,
      budgetMs: firstAttemptBudgetMs,
      outerSignal,
      operation,
    });

    return {
      value,
      modelUsed: primaryModel,
      usedFallback: false,
      attempts: 1,
      diagnostics: {
        primaryModel,
        primaryStatus: 200,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
        primaryTimedOut: false,
        fallbackTimedOut: false,
        fallbackReason: null,
      },
    };
  } catch (primaryErr) {
    if (outerSignal?.aborted) {
      throw primaryErr;
    }

    const primaryTimedOut = isTimeoutError(primaryErr);
    const primaryClassified = toComplaintFriendlyError(classifyGeminiError(primaryErr));
    const rawPrimaryStatus = extractRawStatus(primaryErr);

    const is429 =
      primaryClassified.httpStatus === 429 ||
      rawPrimaryStatus === 429 ||
      primaryClassified.code === 'DAILY_QUOTA_EXHAUSTED' ||
      primaryClassified.code === 'RATE_LIMIT_EXCEEDED';
    const is503 =
      primaryClassified.httpStatus === 503 ||
      rawPrimaryStatus === 503 ||
      primaryClassified.code === 'MODEL_UNAVAILABLE';

    const primaryStatus: number | 'unknown' = primaryTimedOut
      ? 504
      : rawPrimaryStatus !== 'unknown'
      ? rawPrimaryStatus
      : primaryClassified.httpStatus;

    const fallbackReason: 'timeout' | '429' | '503' | null = primaryTimedOut
      ? 'timeout'
      : is429
      ? '429'
      : is503
      ? '503'
      : null;

    if (!fallbackReason) {
      throw new GeminiExecutionError(primaryClassified, 1, [], {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
      });
    }

    const remainingForFallback = Math.max(0, deadlineAt - now());
    if (remainingForFallback < minFallbackBudgetMs) {
      const diagnostics: ComplaintFallbackDiagnostics = {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
        primaryTimedOut,
        fallbackTimedOut: false,
        fallbackReason,
      };
      if (primaryTimedOut || remainingForFallback <= 0) {
        throw new ComplaintTimeoutError(
          'Complaint letter generation timed out before fallback could run.',
          diagnostics
        );
      }
      throw new GeminiExecutionError(primaryClassified, 1, [], diagnostics);
    }

    try {
      const fallbackValue = await runAttemptWithBudget({
        model: fallbackModel,
        budgetMs: remainingForFallback,
        outerSignal,
        operation,
      });

      return {
        value: fallbackValue,
        modelUsed: fallbackModel,
        usedFallback: true,
        attempts: 2,
        diagnostics: {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: 200,
          primaryTimedOut,
          fallbackTimedOut: false,
          fallbackReason,
        },
      };
    } catch (fallbackErr) {
      if (outerSignal?.aborted) {
        throw fallbackErr;
      }

      const fallbackTimedOut = isTimeoutError(fallbackErr);
      if (fallbackTimedOut) {
        throw new ComplaintTimeoutError(
          'Complaint letter generation timed out on both primary and fallback models.',
          {
            primaryModel,
            primaryStatus,
            fallbackAttempted: true,
            fallbackModel,
            fallbackStatus: 504,
            primaryTimedOut,
            fallbackTimedOut: true,
            fallbackReason,
          }
        );
      }

      if (isFallbackUnavailableError(fallbackErr)) {
        const fbStatus = extractRawStatus(fallbackErr);
        throw new GeminiExecutionError(
          {
            code: 'FALLBACK_UNAVAILABLE',
            httpStatus: 503,
            retryable: false,
            userMessage: COMPLAINT_FALLBACK_UNAVAILABLE_MESSAGE,
          },
          2,
          [],
          {
            primaryModel,
            primaryStatus,
            fallbackAttempted: true,
            fallbackModel,
            fallbackStatus: fbStatus === 'unknown' ? 404 : fbStatus,
          }
        );
      }

      const fallbackClassified = toComplaintFriendlyError(
        classifyGeminiError(fallbackErr)
      );
      const fbStatus = extractRawStatus(fallbackErr);
      throw new GeminiExecutionError(fallbackClassified, 2, [], {
        primaryModel,
        primaryStatus,
        fallbackAttempted: true,
        fallbackModel,
        fallbackStatus: fbStatus === 'unknown' ? fallbackClassified.httpStatus : fbStatus,
      });
    }
  }
}
