import type { AiCitation, Language } from '../types/legal';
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
