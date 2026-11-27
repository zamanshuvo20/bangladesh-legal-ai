import firebaseConfig from '../../firebase-applet-config.json';

export const FIRESTORE_COLLECTIONS = {
  users: 'users',
  authorizedLawyers: 'authorized_lawyers',
  faqs: 'faqs',
  legalDocuments: 'legal_documents',
  labourSections: 'labour_sections',
  legalChunks: 'legal_chunks',
  aiResponses: 'ai_responses',
  validationFeedback: 'validation_feedback',
} as const;

export interface FirebaseIntegrationStatus {
  authConfigured: boolean;
  firestoreConfigured: boolean;
  projectId: string;
  firestoreDatabaseId: string;
  mode: 'firebase_connected' | 'demonstration_preview';
  note: string;
}

export function getFirebaseIntegrationStatus(): FirebaseIntegrationStatus {
  const projectId = firebaseConfig?.projectId?.trim() ?? '';
  const firestoreDatabaseId =
    firebaseConfig?.firestoreDatabaseId?.trim() ?? '';
  const isAuthConfigured =
    Boolean(projectId) &&
    projectId !== 'remixed-project-id' &&
    Boolean(firebaseConfig?.apiKey?.trim());
  const isFirestoreConfigured =
    isAuthConfigured && Boolean(firestoreDatabaseId);

  return {
    authConfigured: isAuthConfigured,
    firestoreConfigured: isFirestoreConfigured,
    projectId,
    firestoreDatabaseId,
    mode: isFirestoreConfigured
      ? 'firebase_connected'
      : 'demonstration_preview',
    note: isFirestoreConfigured
      ? `Connected to Firebase project "${projectId}" (Firestore database: ${firestoreDatabaseId}). Sign in for verified role-based access.`
      : 'Firebase project or named Firestore database configuration is missing or uses placeholder values.',
  };
}
