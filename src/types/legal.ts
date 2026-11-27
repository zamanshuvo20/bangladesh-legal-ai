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

export type LegalVerificationStatus =
  | 'Uploaded'
  | 'Text Extracted'
  | 'Pending Verification'
  | 'Verified'
  | 'Published';

export type PageExtractionMethod =
  | 'Native PDF Text'
  | 'OCR'
  | 'Manual Correction';

export type OcrProcessingMode = 'ben_first' | 'ben_eng' | 'table_aware';

export type OcrSuspiciousSeverity = 'high' | 'medium';

export interface OcrSuspiciousFlag {
  code:
    | 'latin_in_bangla'
    | 'mixed_numeral_script'
    | 'suspicious_section_ref'
    | 'malformed_bangla_glyph'
    | 'bijoy_or_pua_artifact'
    | 'table_serial_anomaly'
    | 'low_word_confidence'
    | 'empty_or_short_ocr'
    | 'missing_text_coverage_gap';
  severity: OcrSuspiciousSeverity;
  message: string;
  excerpt?: string;
  lineNumber?: number;
}

export type VisualVerificationState =
  | 'directly_compared'
  | 'persisted_metadata_only'
  | 'not_visually_reviewed';

export interface PageReviewAuditEntry {
  id: string;
  documentId: string;
  pageNumber: number;
  reviewerId: string;
  reviewerEmail: string;
  verificationStatus: LegalVerificationStatus;
  visualVerificationState: VisualVerificationState;
  originalOcrText: string;
  editedText: string;
  reviewNotes?: string;
  timestamp: string;
}

export interface PageExtractionSummary {
  pageNumber: number;
  extractionMethod: PageExtractionMethod;
  ocrConfidence?: number;
  rawOcrConfidence?: number;
  ocrMode?: OcrProcessingMode;
  dpi?: number;
  hadCorruptedNativeText?: boolean;
  uncertain?: boolean;
  suspiciousFlagCount?: number;
  uncertainReason?: string;
  completenessWarning?: string;
  textCoverageRatio?: number;
  verificationStatus?: LegalVerificationStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  originalOcrText?: string;
  editedText?: string;
  visualVerificationState?: VisualVerificationState;
  reviewNotes?: string;
  isMandatoryReview?: boolean;
}

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  extractionMethod?: PageExtractionMethod;
  ocrConfidence?: number;
  rawOcrConfidence?: number;
  ocrMode?: OcrProcessingMode;
  dpi?: number;
  hadCorruptedNativeText?: boolean;
  hasCorruptedBangla?: boolean;
  needsOcrFallback?: boolean;
  uncertain?: boolean;
  uncertainReason?: string;
  suspiciousFlags?: OcrSuspiciousFlag[];
  tableDetected?: boolean;
  corruptedReason?: string;
  completenessWarning?: string;
  textCoverageRatio?: number;
  verificationStatus?: LegalVerificationStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  originalOcrText?: string;
  editedText?: string;
  visualVerificationState?: VisualVerificationState;
  reviewNotes?: string;
  isMandatoryReview?: boolean;
  auditHistory?: PageReviewAuditEntry[];
}

export type BanglaEncodingStatus =
  | 'ok'
  | 'suspected_corrupted_bangla'
  | 'no_text_layer';

export interface BanglaEncodingReport {
  status: BanglaEncodingStatus;
  hasCorruptedBangla: boolean;
  suspectedBijoyEncoding: boolean;
  affectedPages: number[];
  banglaUnicodeCharCount: number;
  corruptedTokenCount: number;
  replacementCharCount: number;
  orphanedMatraCount: number;
  sampleCorruptedTokens: string[];
  warningMessage?: string;
}

export interface DetectedLegalSection {
  id: string;
  actName: string;
  chapterNumber: string;
  chapterTitle: string;
  sectionNumber: string;
  sectionTitle: string;
  contentBangla: string;
  contentEnglish: string;
  sourcePage: number;
}

export interface LegalDocumentRecord {
  id: string;
  actName: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: 'application/pdf';
  storageMode?: 'firestore_only';
  fileSha256?: string;
  storagePath?: string;
  downloadUrl?: string;
  pageCount: number;
  extractedText: string;
  sourceLanguage: 'en' | 'bn' | 'bilingual';
  detectedSectionCount: number;
  pageExtractions?: PageExtractionSummary[];
  verificationStatus: LegalVerificationStatus;
  uploadedBy: string;
  verifiedBy?: string;
  auditTrail?: PageReviewAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ActSection {
  id: string;
  chapterId: string;
  actName?: string;
  chapterNumber?: string;
  chapterTitle?: string;
  sectionNumber: string;
  sectionTitle?: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  contentEnglish?: string;
  contentBangla?: string;
  keywords: string[];
  sourceDocumentId?: string;
  sourcePage?: number;
  verificationStatus?: LegalVerificationStatus;
  status?: 'published' | 'verified' | 'demonstration' | 'draft';
  isDemo: boolean;
}

export interface ActChapter {
  id: string;
  actName?: string;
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
