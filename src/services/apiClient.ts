import type {
  BanglaEncodingReport,
  ExtractedPdfPage,
  Language,
  LegalDocumentType,
  ThreeStageAiResponse,
} from '../types/legal';
import {
  AssistantApiError,
  FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
  buildAssistantApiErrorFromResponse,
} from '../utils/geminiReliability';
import {
  TtlCache,
  buildAssistantCacheKey,
  buildDefaultLazyGuidanceDetails,
  resolveAssistantResponseLanguage,
  type AssistantMoreGuidanceDetails,
} from '../utils/assistantStreaming';
import { auth } from './firebase';

export { AssistantApiError };

export interface AssistantQueryRequest {
  question: string;
  language: Language;
  occupation?: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export interface AssistantQueryResponse extends ThreeStageAiResponse {
  answer: string;
  verifiedUserRole?: string;
}

export interface HealthResponse {
  status: 'ok';
  geminiConfigured: boolean;
  firebaseProjectId: string;
  firebaseAuthVerified: boolean;
  runtime?: string;
  pdfExtractorReady?: boolean;
  maxPdfBytes?: number;
}

export class PdfExtractionTransportError extends Error {
  readonly isConnectivityOrProxyError: boolean;
  readonly httpStatus?: number;
  readonly redirectedTo?: string;
  readonly contentType?: string;

  constructor(
    message: string,
    options: {
      isConnectivityOrProxyError: boolean;
      httpStatus?: number;
      redirectedTo?: string;
      contentType?: string;
    }
  ) {
    super(message);
    this.name = 'PdfExtractionTransportError';
    this.isConnectivityOrProxyError = options.isConnectivityOrProxyError;
    this.httpStatus = options.httpStatus;
    this.redirectedTo = options.redirectedTo;
    this.contentType = options.contentType;
  }
}

export interface ExtractPdfResponse {
  fileName: string;
  fileSizeBytes: number;
  fileSha256?: string;
  pageCount: number;
  actName: string;
  documentType?: LegalDocumentType;
  sourceLanguage: 'en' | 'bn' | 'bilingual';
  fullText: string;
  textTruncatedForFirestore?: boolean;
  pages: ExtractedPdfPage[];
  ocrFallbackRequiredPages?: number[];
  sections: Array<{
    id: string;
    actName: string;
    chapterNumber: string;
    chapterTitle: string;
    sectionNumber: string;
    sectionTitle: string;
    contentBangla: string;
    contentEnglish: string;
    sourcePage: number;
  }>;
  encodingReport?: BanglaEncodingReport;
  ocrWarning?: string;
  extractionOrigin?: 'server' | 'client_fallback';
}

export function isProxyHtmlOrGatewayError(params: {
  status: number;
  contentType: string | null;
  url?: string;
  rawBody: string;
}): boolean {
  const { status, contentType, url = '', rawBody } = params;
  if (status === 502 || status === 503 || status === 504 || status === 0) {
    return true;
  }
  const lowerUrl = url.toLowerCase();
  if (
    lowerUrl.includes('__cookie_check') ||
    lowerUrl.includes('warmup.html') ||
    lowerUrl.includes('applet-auth-bridge')
  ) {
    return true;
  }
  const lowerType = (contentType || '').toLowerCase();
  const trimmed = rawBody.trimStart().toLowerCase();
  const looksLikeHtml =
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.includes('<title>ai studio') ||
    trimmed.includes('__cookie_check');
  if (lowerType.includes('text/html') || looksLikeHtml) {
    return true;
  }
  return false;
}

export function classifyPdfServerResponse(params: {
  ok: boolean;
  status: number;
  contentType: string | null;
  url?: string;
  rawBody: string;
}):
  | { ok: true; data: ExtractPdfResponse }
  | {
      ok: false;
      errorMessage: string;
      isConnectivityOrProxyError: boolean;
    } {
  const { ok, status, contentType, url, rawBody } = params;
  const proxyOrHtml = isProxyHtmlOrGatewayError({
    status,
    contentType,
    url,
    rawBody,
  });

  let parsedData: unknown = null;
  if (rawBody.trim().length > 0 && !proxyOrHtml) {
    try {
      parsedData = JSON.parse(rawBody);
    } catch {
      parsedData = null;
    }
  }

  const record =
    parsedData && typeof parsedData === 'object'
      ? (parsedData as Record<string, unknown>)
      : null;

  if (!ok) {
    if (proxyOrHtml) {
      return {
        ok: false,
        errorMessage: `Preview proxy or gateway returned non-JSON HTTP ${status} for /api/admin/documents/extract-pdf.`,
        isConnectivityOrProxyError: true,
      };
    }

    const message =
      record && typeof record.error === 'string'
        ? record.error
        : `Server PDF extraction failed (HTTP ${status}).`;

    // 401/403 (auth/permissions) and 400/413/422 (PDF validation) must NEVER trigger fallback
    const isAuthOrValidation =
      status === 400 ||
      status === 401 ||
      status === 403 ||
      status === 413 ||
      status === 422;

    return {
      ok: false,
      errorMessage: message,
      isConnectivityOrProxyError: !isAuthOrValidation && status >= 500,
    };
  }

  if (!record || proxyOrHtml) {
    return {
      ok: false,
      errorMessage:
        'Unexpected non-JSON response from the PDF extraction server (preview auth bridge or warmup HTML returned instead of JSON).',
      isConnectivityOrProxyError: true,
    };
  }

  if (
    typeof record.fileName !== 'string' ||
    typeof record.pageCount !== 'number' ||
    typeof record.fullText !== 'string' ||
    !Array.isArray(record.pages) ||
    !Array.isArray(record.sections)
  ) {
    return {
      ok: false,
      errorMessage:
        'Server PDF extraction returned an incomplete response (missing extracted pages or sections).',
      isConnectivityOrProxyError: false,
    };
  }

  return {
    ok: true,
    data: {
      ...(record as unknown as ExtractPdfResponse),
      extractionOrigin: 'server',
    },
  };
}

export async function fetchApiHealth(): Promise<HealthResponse> {
  const response = await fetch('/api/health', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('application/json')) {
    throw new Error('Failed to check backend health status');
  }
  return (await response.json()) as HealthResponse;
}

const assistantClientCache = new TtlCache<AssistantQueryResponse>(5 * 60_000, 50);
const assistantDetailsClientCache = new TtlCache<AssistantMoreGuidanceDetails>(
  10 * 60_000,
  50
);

export interface AssistantStreamCallbacks {
  onStatus?: (phase: 'searching' | 'writing', message: string) => void;
  onPartial?: (partial: ThreeStageAiResponse) => void;
  onReset?: () => void;
}

export async function queryLegalAssistant(
  payload: AssistantQueryRequest,
  callbacks?: AssistantStreamCallbacks
): Promise<AssistantQueryResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new AssistantApiError({
      status: 401,
      errorCode: 'AUTH_REQUIRED',
      retryable: false,
      message:
        'Please sign in or create a free account to ask the AI Legal Assistant.',
    });
  }

  const effectiveResponseLanguage = resolveAssistantResponseLanguage(
    payload.question
  );
  const cacheKey = buildAssistantCacheKey({
    question: payload.question,
    language: effectiveResponseLanguage,
    occupation: payload.occupation,
    history: payload.history,
  });
  const cached = assistantClientCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const idToken = await currentUser.getIdToken();

  const controller = new AbortController();
  const initialTimeoutMs = 45_000;
  const sseIdleTimeoutMs = 30_000;
  let timedOut = false;
  let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
  const resetClientTimeout = (ms: number) => {
    if (timeoutTimer) clearTimeout(timeoutTimer);
    timeoutTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
  };
  resetClientTimeout(initialTimeoutMs);

  let response: Response;
  try {
    response = await fetch('/api/assistant/query', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ ...payload, stream: true }),
      signal: controller.signal,
    });
  } catch (err) {
    if (timeoutTimer) clearTimeout(timeoutTimer);
    console.error(
      '[Assistant Network/Timeout Error]',
      timedOut ? 'Client request timed out waiting for server' : err instanceof Error ? err.message : err
    );
    throw new AssistantApiError({
      status: timedOut ? 504 : 503,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    });
  }

  const contentType = response.headers.get('content-type') || '';

  if (!response.ok) {
    if (timeoutTimer) clearTimeout(timeoutTimer);
    const data = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : {};
    throw buildAssistantApiErrorFromResponse(response.status, data);
  }

  if (!contentType.includes('text/event-stream') || !response.body) {
    try {
      const data = (await response.json().catch(() => ({}))) as AssistantQueryResponse;
      if (data && data.stage1Understand && data.stage2Analyze) {
        assistantClientCache.set(cacheKey, data);
      }
      return data;
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
    }
  }

  resetClientTimeout(sseIdleTimeoutMs);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResponse: AssistantQueryResponse | null = null;

  const processEventBlock = (block: string) => {
    const dataLines = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
    if (dataLines.length === 0) return;
    const rawJson = dataLines.join('\n');
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      return;
    }

    if (evt.type === 'status') {
      const phase = evt.phase === 'writing' ? 'writing' : 'searching';
      callbacks?.onStatus?.(phase, String(evt.message ?? ''));
    } else if (evt.type === 'reset') {
      callbacks?.onReset?.();
    } else if (evt.type === 'partial' && evt.response) {
      callbacks?.onPartial?.(evt.response as ThreeStageAiResponse);
    } else if (evt.type === 'complete' && evt.response) {
      finalResponse = evt.response as AssistantQueryResponse;
    } else if (evt.type === 'error') {
      throw buildAssistantApiErrorFromResponse(
        typeof evt.status === 'number' ? evt.status : 503,
        evt
      );
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      resetClientTimeout(sseIdleTimeoutMs);
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        if (part.trim()) {
          processEventBlock(part);
        }
      }
    }

    if (buffer.trim()) {
      processEventBlock(buffer);
    }
  } catch (streamErr) {
    if (streamErr instanceof AssistantApiError) {
      throw streamErr;
    }
    console.error(
      '[Assistant Stream Interrupted]',
      timedOut ? 'Client stream idle timed out' : streamErr instanceof Error ? streamErr.message : streamErr
    );
    throw new AssistantApiError({
      status: timedOut ? 504 : 503,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    });
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer);
  }

  if (!finalResponse) {
    throw buildAssistantApiErrorFromResponse(503, {
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      error: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    });
  }

  assistantClientCache.set(cacheKey, finalResponse);
  return finalResponse;
}

export async function fetchAssistantMoreGuidance(params: {
  question: string;
  issueSummary: string;
  language: Language;
  detectedLanguage?: 'en' | 'bn' | 'banglish';
  statutorySections: string[];
}): Promise<AssistantMoreGuidanceDetails> {
  const effectiveLanguage = resolveAssistantResponseLanguage(params.question);
  const detailsKey = `${effectiveLanguage}::${params.statutorySections.join(',')}::${params.issueSummary.toLowerCase()}`;
  const cached = assistantDetailsClientCache.get(detailsKey);
  if (cached) return cached;

  const fallback = buildDefaultLazyGuidanceDetails({
    language: effectiveLanguage,
    detectedInputScript: params.detectedLanguage,
    issueSummary: params.issueSummary,
    statutorySectionLabels: params.statutorySections,
  });

  const currentUser = auth.currentUser;
  if (!currentUser) {
    return fallback;
  }

  try {
    const idToken = await currentUser.getIdToken();
    const response = await fetch('/api/assistant/details', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ ...params, language: effectiveLanguage }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.includes('application/json')) {
      return fallback;
    }

    const data = (await response.json()) as AssistantMoreGuidanceDetails;
    assistantDetailsClientCache.set(detailsKey, data);
    return data;
  } catch {
    return fallback;
  }
}

const PDF_UPLOAD_TIMEOUT_MS = 120_000;

export async function extractLegalPdfOnServer(
  file: File,
  actName?: string,
  documentType?: LegalDocumentType
): Promise<ExtractPdfResponse> {
  if (!file || file.size <= 0) {
    throw new PdfExtractionTransportError(
      'Selected PDF file is empty or unreadable.',
      { isConnectivityOrProxyError: false }
    );
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new PdfExtractionTransportError(
      'Administrator authentication is required to extract legal PDF text.',
      { isConnectivityOrProxyError: false }
    );
  }

  const executeAttempt = async (forceRefreshToken: boolean) => {
    const idToken = await currentUser.getIdToken(forceRefreshToken);
    const formData = new FormData();
    formData.append('file', file, file.name || 'document.pdf');
    if (actName?.trim()) {
      formData.append('actName', actName.trim());
    }
    if (documentType) {
      formData.append('documentType', documentType);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PDF_UPLOAD_TIMEOUT_MS);

    try {
      const response = await fetch('/api/admin/documents/extract-pdf', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'follow',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
        signal: controller.signal,
      });

      const rawBody = await response.text();
      return {
        status: response.status,
        ok: response.ok,
        contentType: response.headers.get('content-type'),
        url: response.url,
        rawBody,
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'PDF extraction server request timed out after 120 seconds.'
          : err instanceof Error
          ? err.message
          : 'Failed to reach PDF extraction server.';
      throw new PdfExtractionTransportError(msg, {
        isConnectivityOrProxyError: true,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let attempt = await executeAttempt(false);
  if (
    attempt.status === 401 &&
    !isProxyHtmlOrGatewayError({
      status: attempt.status,
      contentType: attempt.contentType,
      url: attempt.url,
      rawBody: attempt.rawBody,
    })
  ) {
    attempt = await executeAttempt(true);
  }

  const classified = classifyPdfServerResponse(attempt);
  if (!classified.ok) {
    throw new PdfExtractionTransportError(classified.errorMessage, {
      isConnectivityOrProxyError: classified.isConnectivityOrProxyError,
      httpStatus: attempt.status,
      redirectedTo: attempt.url,
      contentType: attempt.contentType ?? undefined,
    });
  }

  return classified.data;
}
