import type {
  BanglaEncodingReport,
  ExtractedPdfPage,
  Language,
  LegalDocumentType,
  ThreeStageAiResponse,
} from '../types/legal';
import {
  AssistantApiError,
  buildAssistantApiErrorFromResponse,
} from '../utils/geminiReliability';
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

export async function queryLegalAssistant(
  payload: AssistantQueryRequest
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

  const idToken = await currentUser.getIdToken();

  const response = await fetch('/api/assistant/query', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw buildAssistantApiErrorFromResponse(response.status, data);
  }

  return data as AssistantQueryResponse;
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
