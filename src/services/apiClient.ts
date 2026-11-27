import type {
  AiCitation,
  BanglaEncodingReport,
  ExtractedPdfPage,
  Language,
} from '../types/legal';
import { auth } from './firebase';

export interface AssistantQueryRequest {
  question: string;
  language: Language;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export interface AssistantQueryResponse {
  answer: string;
  citations: AiCitation[];
  disclaimer: string;
  requiresLawyerReview: boolean;
  isDemoGrounded: boolean;
  verifiedUserRole?: string;
}

export interface HealthResponse {
  status: 'ok';
  geminiConfigured: boolean;
  firebaseProjectId: string;
  firebaseAuthVerified: boolean;
}

export async function fetchApiHealth(): Promise<HealthResponse> {
  const response = await fetch('/api/health');
  if (!response.ok) {
    throw new Error('Failed to check backend health status');
  }
  return (await response.json()) as HealthResponse;
}

export async function queryLegalAssistant(
  payload: AssistantQueryRequest
): Promise<AssistantQueryResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(
      'Real Firebase Authentication is required to call the AI Legal Assistant. Please sign in with an authorized Legal Professional or Admin account.'
    );
  }

  const idToken = await currentUser.getIdToken();

  const response = await fetch('/api/assistant/query', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : 'Unable to reach AI Legal Assistant service.';
    throw new Error(message);
  }

  return data as AssistantQueryResponse;
}

export interface ExtractPdfResponse {
  fileName: string;
  fileSizeBytes: number;
  fileSha256?: string;
  pageCount: number;
  actName: string;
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
}

export async function extractLegalPdfOnServer(
  file: File,
  actName?: string
): Promise<ExtractPdfResponse> {
  if (!file || file.size <= 0) {
    throw new Error('Selected PDF file is empty or unreadable.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(
      'Administrator authentication is required to extract legal PDF text.'
    );
  }

  const idToken = await currentUser.getIdToken();
  const formData = new FormData();
  formData.append('file', file, file.name || 'document.pdf');
  if (actName?.trim()) {
    formData.append('actName', actName.trim());
  }

  const response = await fetch('/api/admin/documents/extract-pdf', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
  });

  const rawBody = await response.text();
  let parsedData: unknown = null;
  if (rawBody.trim().length > 0) {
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

  if (!response.ok) {
    const message =
      record && typeof record.error === 'string'
        ? record.error
        : `Server PDF extraction failed (HTTP ${response.status}).`;
    throw new Error(message);
  }

  if (!record) {
    throw new Error(
      'Unexpected non-JSON response from the PDF extraction server. Please verify the backend API server is running and try again.'
    );
  }

  if (
    typeof record.fileName !== 'string' ||
    typeof record.pageCount !== 'number' ||
    typeof record.fullText !== 'string' ||
    !Array.isArray(record.pages) ||
    !Array.isArray(record.sections)
  ) {
    throw new Error(
      'Server PDF extraction returned an incomplete response (missing extracted pages or sections).'
    );
  }

  return record as unknown as ExtractPdfResponse;
}

