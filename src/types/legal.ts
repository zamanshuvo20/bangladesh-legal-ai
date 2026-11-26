export type AppPage =
  | 'landing'
  | 'faq'
  | 'act'
  | 'assistant'
  | 'lawyer'
  | 'admin';

export type UserRole = 'worker' | 'legal_professional' | 'admin';

export type Language = 'en' | 'bn';

export type FaqLoadStatus = 'loading' | 'firestore' | 'empty' | 'error';

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  role: UserRole;
  createdAt?: string;
  updatedAt?: string;
}

export interface FaqItem {
  id: string;
  category:
    | 'Employment & Contracts'
    | 'Wages & Overtime'
    | 'Leave & Holidays'
    | 'Maternity & Welfare'
    | 'Termination & Gratuity'
    | 'Workplace Safety';
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
  legalReference: string;
  published?: boolean;
  createdBy?: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface ActSection {
  id: string;
  chapterId: string;
  sectionNumber: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  keywords: string[];
  status?: 'verified' | 'demonstration' | 'draft';
  isDemo: boolean;
}

export interface ActChapter {
  id: string;
  chapterNumber: string;
  titleEn: string;
  titleBn: string;
  summaryEn: string;
  summaryBn: string;
  sections: ActSection[];
  isDemo: boolean;
}

export interface LegalChunkItem {
  id: string;
  sectionId: string;
  chapterNumber: string;
  sectionNumber: string;
  language: Language;
  content: string;
  embeddingStatus: 'pending_vector_index' | 'indexed';
  isDemo: boolean;
  createdAt?: string;
}

export interface AiCitation {
  sectionNumber: string;
  chapterLabel: string;
  note: string;
  isDemoReference: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: Language;
  timestamp: string;
  citations?: AiCitation[];
  disclaimer?: string;
  verificationStatus?: 'unverified_ai_draft' | 'pending_review';
  error?: string;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  messages: ChatMessage[];
}

export type ReviewStatus = 'pending' | 'validated' | 'flagged';

export interface LawyerReviewItem {
  id: string;
  authorId?: string;
  query: string;
  language: Language;
  aiResponse: string;
  citedSections: string[];
  status: ReviewStatus;
  submittedBy: string;
  submittedAt: string;
  reviewerName?: string;
  reviewerNotes?: string;
  reviewedAt?: string;
  isDemo: boolean;
}

export interface ValidationFeedbackItem {
  id: string;
  responseId: string;
  reviewerId: string;
  reviewerName: string;
  decision: 'validated' | 'flagged';
  notes: string;
  createdAt: string;
}

export interface AuthorizedLawyer {
  id: string;
  uid?: string;
  fullName: string;
  barCouncilId: string;
  organization: string;
  email: string;
  role: 'legal_professional' | 'admin';
  status: 'active' | 'pending_verification' | 'suspended';
  joinedAt: string;
  isDemo: boolean;
}

export interface SystemActivityItem {
  id: string;
  actor: string;
  actorRole: UserRole;
  action: string;
  target: string;
  timestamp: string;
  category: 'faq' | 'document' | 'lawyer' | 'review' | 'assistant';
  isDemo: boolean;
}
