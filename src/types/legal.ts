export type AppPage =
  | 'landing'
  | 'complaint-letter'
  | 'legal-journey'
  | 'assistant'
  | 'faq'
  | 'act'
  | 'lawyer-desk'
  | 'profile'
  | 'admin';

export type UserRole = 'user' | 'lawyer' | 'admin';

export type Language = 'en' | 'bn';

export type FaqLoadStatus = 'loading' | 'firestore' | 'empty' | 'error';

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  occupation?: string;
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
  subsections?: Array<{ marker: string; text: string }>;
  isOutOfOrder?: boolean;
  orderWarning?: string;
}

export interface LegalDocumentPageRecord {
  id: string;
  documentId: string;
  pageNumber: number;
  text: string;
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
  verificationStatus: LegalVerificationStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  originalOcrText?: string;
  editedText?: string;
  visualVerificationState?: VisualVerificationState;
  reviewNotes?: string;
  isMandatoryReview?: boolean;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export type LegalDocumentType = 'Act' | 'Rules' | 'Amendment';

export interface LegalDocumentRecord {
  id: string;
  actName: string;
  documentType?: LegalDocumentType;
  fileName: string;
  fileSizeBytes: number;
  mimeType: 'application/pdf';
  storageMode?: 'firestore_only';
  pageStorageMode?: 'inline_preview' | 'subcollection_pages';
  persistedPageCount?: number;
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
  verificationStatus?: LegalVerificationStatus;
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

export interface AiStatutoryBasis {
  sectionNumber: string;
  chapterLabel: string;
  actName?: string;
  documentId?: string;
  sectionId?: string;
  chunkId?: string;
  sourcePage?: number;
  subsection?: string;
  sourceType: 'verified_statute' | 'demonstration_excerpt';
  quotedText: string;
  englishTranslation?: string;
  relevanceNote: string;
}

export interface AiActionStep {
  title: string;
  detail: string;
  priority: 'immediate' | 'next' | 'optional';
}

export interface ThreeStageAiResponse {
  detectedLanguage: 'en' | 'bn' | 'banglish';
  responseLanguage?: Language;
  isUrgentSafety: boolean;
  urgentSafetyNotice?: string;
  stage1Understand: {
    issueSummary: string;
    clarifyingQuestions: string[];
  };
  stage2Analyze: {
    plainExplanation: string;
    statutoryBasis: AiStatutoryBasis[];
    uncertaintyAndGaps: string;
  };
  stage3Act: {
    initialActions: AiActionStep[];
    evidenceToPreserve: string[];
    contactsAndAuthorities: string[];
    communicationDraft?: string;
    furtherGuidanceTopics: string[];
  };
  isDemoGrounded: boolean;
  disclaimer: string;
}

export interface ChatMessage {
  id: string;
  conversationId?: string;
  role: 'user' | 'assistant';
  text: string;
  language: Language;
  timestamp: string;
  citations?: AiCitation[];
  structured?: ThreeStageAiResponse;
  disclaimer?: string;
  error?: string;
}

export interface ChatSessionSummary {
  id: string;
  ownerId?: string;
  title: string;
  language?: Language;
  updatedAt: string;
  messageCount: number;
  messages: ChatMessage[];
  isPersisted?: boolean;
}

export interface SystemActivityItem {
  id: string;
  actor: string;
  actorRole: UserRole;
  action: string;
  target: string;
  timestamp: string;
  category: 'faq' | 'document' | 'user' | 'assistant';
  isDemo: boolean;
}

export type RuleCandidateStatus = 'Pending Verification' | 'Verified';

export interface RuleCandidateRecord {
  id: string;
  documentId: string;
  type: 'rule' | 'amendment_instruction';
  ruleNumberRaw: string;
  ruleNumberNormalized: string;
  ordinal: number;
  heading: string;
  text: string;
  targetRule?: string;
  chapterNumber: string;
  chapterTitle: string;
  pageStart: number;
  pageEnd: number;
  sourcePageNumbers: number[];
  warnings: string[];
  numberConfidence: 'high' | 'medium' | 'low';
  status: RuleCandidateStatus;
  documentType: 'Rules' | 'Amendment';
  documentTitle: string;
  contentHash: string;
  sourcePageHashes: Record<string, string>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  verifiedBy?: string;
  verifiedAt?: string;
  verificationAttestations?: string[];
  revertedAt?: string;
  revertReason?: string;
}

export interface RuleCandidateConflict {
  id: string;
  ruleNumberNormalized: string;
  existingCandidate: RuleCandidateRecord;
  incomingCandidate: Omit<RuleCandidateRecord, 'createdBy' | 'createdAt' | 'updatedAt'>;
  reason: string;
}

export type LetterVerificationStatus = 'Pending' | 'Verified';

export interface LetterVerificationRequest {
  id: string;
  ownerId: string;
  title: string;
  complaintType: string;
  outputLanguage: Language;
  requesterName?: string;
  workplaceName?: string;
  designation?: string;
  originalLetter: string;
  verifiedLetter?: string;
  reviewComments?: string;
  status: LetterVerificationStatus;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  createdAtMs?: number;
}

