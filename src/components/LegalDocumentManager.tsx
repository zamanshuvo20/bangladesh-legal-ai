import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ScanText,
  ShieldAlert,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  extractLegalPdfOnServer,
  PdfExtractionTransportError,
} from '../services/apiClient';
import {
  extractLegalPdfInBrowserFallback,
  extractSpecificPagesFromLocalPdf,
} from '../services/clientPdfExtractor';
import {
  DEFAULT_OCR_TARGET_DPI,
  renderPdfPageVisualComparison,
  runFreeTesseractOcrOnPdfPages,
  type OcrPageProgress,
} from '../services/ocrService';
import type {
  ActChapter,
  ActSection,
  DetectedLegalSection,
  ExtractedPdfPage,
  LegalChunkItem,
  LegalDocumentRecord,
  LegalDocumentType,
  LegalVerificationStatus,
  OcrProcessingMode,
  PageExtractionMethod,
  PageExtractionSummary,
  RuleCandidateConflict,
  RuleCandidateRecord,
} from '../types/legal';
import {
  analyzeBanglaEncodingQuality,
  analyzePageEncodingQuality,
  buildFullTextFromPages,
  buildMetadataOnlyDocumentUpdate,
  buildPageExtractionSummaries,
  buildSamplePagesDiagnosticReport,
  detectExtractedTextTruncation,
  detectTextLanguage,
  hasCorruptedBanglaEncoding,
  hasUncertainOcrResults,
  isUncertainOcrPage,
  LEGAL_DOCUMENT_TYPES,
  mergeOcrResultsIntoPages,
  mergePersistedSubcollectionPages,
  parseExtractedLegalPages,
  splitTextIntoPages,
  suggestUnconfirmedTitleFromFileName,
  UNCERTAIN_OCR_CONFIDENCE_THRESHOLD,
  validateLegalDocumentUploadMeta,
  validateLegalSectionSaveInput,
  validatePdfUploadMeta,
  type LegalSectionSaveInput,
  type SamplePagesDiagnosticReport,
  type TextTruncationReport,
} from '../utils/legalDocumentParser';
import {
  detectSuspiciousOcrIssues,
  recalibratePagesNonDestructive,
  type NonDestructiveRecalibrationResult,
} from '../utils/ocrCalibration';
import {
  computeSourcePagesApproved,
  parseRulesOrAmendmentPages,
  type RulesParseResult,
} from '../utils/rulesParser';
import {
  applyPageManualApproval,
  countHighSeverityFlags,
  formatPageApprovalActivityTarget,
  formatPageReviewedStatusLabel,
  HIGH_FLAG_REVIEW_ATTESTATION,
  resetPageApprovalOnTextEdit,
} from '../utils/pageApprovalAudit';
import {
  applyCandidateRevertsInMemory,
  computeSourcePageHashes,
  detectCandidatesNeedingSourceRevert,
  evaluateCandidateVerificationEligibility,
  formatCandidateActivityTarget,
  planRuleCandidateStaging,
  REQUIRED_CANDIDATE_ATTESTATIONS,
  type CandidateSourceRevertInfo,
  type CandidateStagingPlan,
} from '../utils/ruleCandidateStaging';

interface LegalDocumentManagerProps {
  isFirebaseAuthenticated: boolean;
  legalDocuments: LegalDocumentRecord[];
  adminSections: ActSection[];
  chapters: ActChapter[];
  legalChunks: LegalChunkItem[];
  onCreateDocumentRecord: (
    params: {
      documentId: string;
      actName: string;
      documentType?: LegalDocumentType;
      fileName: string;
      fileSizeBytes: number;
      fileSha256?: string;
      pageCount: number;
      extractedText: string;
      sourceLanguage: 'en' | 'bn' | 'bilingual';
      detectedSectionCount: number;
      pageExtractions?: PageExtractionSummary[];
      pages?: ExtractedPdfPage[];
      verificationStatus: LegalVerificationStatus;
    },
    options?: {
      onDocumentTypeRulesFallback?: (warning: string) => void;
    }
  ) => Promise<string>;
  onUpdateDocumentRecord: (
    documentId: string,
    updates: {
      actName?: string;
      documentType?: LegalDocumentType;
      pageCount?: number;
      extractedText?: string;
      sourceLanguage?: 'en' | 'bn' | 'bilingual';
      detectedSectionCount?: number;
      pageExtractions?: PageExtractionSummary[];
      pages?: ExtractedPdfPage[];
      verificationStatus?: LegalVerificationStatus;
    },
    options?: {
      onDocumentTypeRulesFallback?: (warning: string) => void;
    }
  ) => Promise<void>;
  onDeleteDocumentRecord: (documentId: string) => Promise<void>;
  onFetchDocumentPages?: (
    documentId: string
  ) => Promise<{ pages: ExtractedPdfPage[]; chunkCount: number }>;
  onBackfillMissingPages?: (
    documentId: string,
    missingPages: ExtractedPdfPage[]
  ) => Promise<{
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    totalPersistedPages: number;
  }>;
  onSaveExtractedSections: (
    sections: LegalSectionSaveInput[]
  ) => Promise<string[]>;
  onUpdateLabourSection: (
    sectionId: string,
    input: LegalSectionSaveInput
  ) => Promise<void>;
  onSetSectionVerificationStatus: (
    sectionId: string,
    status: LegalVerificationStatus
  ) => Promise<void>;
  onDeleteLabourSection: (sectionId: string) => Promise<void>;
  onAddDemoSection: (
    chapterId: string,
    sectionNumber: string,
    titleEn: string,
    bodyEn: string
  ) => Promise<void> | void;
  adminUid?: string;
  onFetchRuleCandidates?: (
    documentId: string
  ) => Promise<RuleCandidateRecord[]>;
  onCommitRuleCandidateStaging?: (
    documentId: string,
    plan: CandidateStagingPlan
  ) => Promise<RuleCandidateRecord[]>;
  onVerifyRuleCandidate?: (params: {
    documentId: string;
    candidateId: string;
    sourcePageHashes: Record<string, string>;
    attestations: string[];
  }) => Promise<{ verifiedBy: string; verifiedAt: string }>;
  onRevertRuleCandidates?: (
    documentId: string,
    reverts: CandidateSourceRevertInfo[]
  ) => Promise<void>;
  onRecordDocumentActivity?: (action: string, target: string) => void;
}

const VERIFICATION_BADGE_STYLES: Record<LegalVerificationStatus, string> = {
  Uploaded: 'bg-slate-100 text-slate-700',
  'Text Extracted': 'bg-blue-50 text-blue-700',
  'Pending Verification': 'bg-amber-50 text-amber-800',
  Verified: 'bg-indigo-50 text-indigo-800',
  Published: 'bg-emerald-50 text-emerald-700',
};

const EXTRACTION_METHOD_STYLES: Record<PageExtractionMethod, string> = {
  'Native PDF Text': 'bg-slate-100 text-slate-700',
  OCR: 'bg-indigo-50 text-indigo-800',
  'Manual Correction': 'bg-emerald-50 text-emerald-800',
};

const DOCUMENT_TYPE_BADGE_STYLES: Record<LegalDocumentType, string> = {
  Act: 'bg-navy-900 text-white',
  Rules: 'bg-teal-50 text-teal-800 border border-teal-200',
  Amendment: 'bg-purple-50 text-purple-800 border border-purple-200',
};

const DOCUMENT_TYPE_LABELS: Record<LegalDocumentType, string> = {
  Act: 'Act',
  Rules: 'Rules (বিধিমালা)',
  Amendment: 'Amendment (সংশোধন)',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const OCR_MODE_LABELS: Record<OcrProcessingMode, string> = {
  ben_first: 'Bengali-First (ben)',
  ben_eng: 'Bengali-First + Selective EN',
  table_aware: 'Table-Aware OCR',
};

interface CachedPageVisualPreview {
  originalPreviewDataUrl: string;
  preprocessedPreviewDataUrl: string;
  dpi: number;
  skewAngleDegrees: number;
  tableDetected: boolean;
}

function summarizePageMethods(summaries?: PageExtractionSummary[]) {
  if (!Array.isArray(summaries) || summaries.length === 0) {
    return null;
  }
  let nativeCount = 0;
  let ocrCount = 0;
  let manualCount = 0;
  let uncertainCount = 0;
  for (const s of summaries) {
    if (s.extractionMethod === 'OCR') ocrCount += 1;
    else if (s.extractionMethod === 'Manual Correction') manualCount += 1;
    else nativeCount += 1;
    if (s.uncertain) uncertainCount += 1;
  }
  return { nativeCount, ocrCount, manualCount, uncertainCount };
}

export function LegalDocumentManager({
  isFirebaseAuthenticated,
  legalDocuments,
  adminSections,
  chapters,
  legalChunks,
  onCreateDocumentRecord,
  onUpdateDocumentRecord,
  onDeleteDocumentRecord,
  onFetchDocumentPages,
  onBackfillMissingPages,
  onSaveExtractedSections,
  onUpdateLabourSection,
  onSetSectionVerificationStatus,
  onDeleteLabourSection,
  onAddDemoSection,
  adminUid,
  onFetchRuleCandidates,
  onCommitRuleCandidateStaging,
  onVerifyRuleCandidate,
  onRevertRuleCandidates,
  onRecordDocumentActivity,
}: LegalDocumentManagerProps) {
  // Upload & extraction state (no hardcoded Act defaults)
  const [actNameInput, setActNameInput] = useState('');
  const [documentTypeInput, setDocumentTypeInput] = useState<
    LegalDocumentType | ''
  >('');
  const [unconfirmedTitleSuggestion, setUnconfirmedTitleSuggestion] = useState<
    string | null
  >(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ocrTargetDpi, setOcrTargetDpi] = useState<number>(DEFAULT_OCR_TARGET_DPI);
  const [uploadStepMessage, setUploadStepMessage] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<OcrPageProgress | null>(null);
  const [isProcessingPdf, setIsProcessingPdf] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docSuccess, setDocSuccess] = useState<string | null>(null);
  const [ocrWarning, setOcrWarning] = useState<string | null>(null);
  const [rulesFallbackWarning, setRulesFallbackWarning] = useState<string | null>(
    null
  );
  const [extractionFallbackNotice, setExtractionFallbackNotice] = useState<
    string | null
  >(null);

  // In-memory session PDF & rendered visual previews (Spark plan: never stored in Firebase Storage)
  const [sessionPdfFiles, setSessionPdfFiles] = useState<Record<string, File>>({});
  const [sessionPdfShaVerifiedByDoc, setSessionPdfShaVerifiedByDoc] = useState<
    Record<string, boolean>
  >({});
  const [pageVisualPreviews, setPageVisualPreviews] = useState<
    Record<string, Record<number, CachedPageVisualPreview>>
  >({});
  const [highFlagCheckedByPage, setHighFlagCheckedByPage] = useState<
    Record<string, boolean>
  >({});
  const [pageReviewNotesByPage, setPageReviewNotesByPage] = useState<
    Record<string, string>
  >({});
  const [isLoadingPagePreview, setIsLoadingPagePreview] = useState(false);
  const [isReRunningPageOcr, setIsReRunningPageOcr] = useState(false);

  // Active document preview / OCR text editor state
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [editorActName, setEditorActName] = useState('');
  const [editorDocumentType, setEditorDocumentType] = useState<
    LegalDocumentType | ''
  >('');
  const [isSavingTitleAndType, setIsSavingTitleAndType] = useState(false);
  const [confirmMetadataSave, setConfirmMetadataSave] = useState<{
    actName: string;
    documentType?: LegalDocumentType;
  } | null>(null);
  const [editorText, setEditorText] = useState('');
  const [editorPages, setEditorPages] = useState<ExtractedPdfPage[]>([]);
  const [editorViewMode, setEditorViewMode] = useState<'pages' | 'full'>('pages');
  const [pageFilterMode, setPageFilterMode] = useState<'all' | 'ocr' | 'uncertain'>('all');
  const [selectedPageNumber, setSelectedPageNumber] = useState<number>(1);
  const [showVisualComparison, setShowVisualComparison] = useState(true);
  const [previewLayer, setPreviewLayer] = useState<'original' | 'preprocessed'>('original');
  const [previewZoom, setPreviewZoom] = useState<number>(100);
  const [isSavingText, setIsSavingText] = useState(false);
  const [isSavingMetadataOnly, setIsSavingMetadataOnly] = useState(false);
  const [isLoadingSubcollectionPages, setIsLoadingSubcollectionPages] =
    useState(false);
  const [isBackfillingMissingPages, setIsBackfillingMissingPages] =
    useState(false);
  const [detectedDrafts, setDetectedDrafts] = useState<DetectedLegalSection[]>([]);
  const [acknowledgeOutOfOrderSave, setAcknowledgeOutOfOrderSave] = useState(false);
  const [readOnlyPreviewSections, setReadOnlyPreviewSections] = useState<
    DetectedLegalSection[] | null
  >(null);
  const [readOnlyRulesPreview, setReadOnlyRulesPreview] =
    useState<RulesParseResult | null>(null);
  const [readOnlyPreviewTab, setReadOnlyPreviewTab] = useState<
    'candidates' | 'blocks' | 'unattached'
  >('candidates');
  const [readOnlyPreviewPage, setReadOnlyPreviewPage] = useState<number>(1);
  const [readOnlyPreviewShowAll, setReadOnlyPreviewShowAll] =
    useState<boolean>(false);
  const [recalibrationSummary, setRecalibrationSummary] =
    useState<NonDestructiveRecalibrationResult | null>(null);
  const [sampleDiagnosticReport, setSampleDiagnosticReport] =
    useState<SamplePagesDiagnosticReport | null>(null);
  const [truncationReport, setTruncationReport] =
    useState<TextTruncationReport | null>(null);
  const [isSavingSections, setIsSavingSections] = useState(false);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  // Rule & Amendment candidate staging & single-candidate verification state (Admin-only, NO Publish)
  const [stagedCandidates, setStagedCandidates] = useState<RuleCandidateRecord[]>([]);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);
  const [isStagingCandidates, setIsStagingCandidates] = useState(false);
  const [candidateError, setCandidateError] = useState<string | null>(null);
  const [candidateRevertNotice, setCandidateRevertNotice] = useState<string | null>(null);
  const [stagingConflicts, setStagingConflicts] = useState<RuleCandidateConflict[]>([]);
  const [pendingCandidateStagePlan, setPendingCandidateStagePlan] = useState<{
    plan: CandidateStagingPlan;
    rulesResult: RulesParseResult;
  } | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [candidateFilter, setCandidateFilter] = useState<
    'all' | 'Pending Verification' | 'Verified'
  >('all');
  const [candidateAttestations, setCandidateAttestations] = useState<string[]>([]);
  const [confirmVerifyCandidateId, setConfirmVerifyCandidateId] = useState<string | null>(null);
  const [isVerifyingCandidate, setIsVerifyingCandidate] = useState(false);
  const [pendingCandidateReverts, setPendingCandidateReverts] = useState<
    Record<string, CandidateSourceRevertInfo>
  >({});

  // Stored sections filter & inline editor state
  const [sectionFilter, setSectionFilter] = useState<
    'all' | LegalVerificationStatus | 'demo'
  >('all');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editSecForm, setEditSecForm] = useState<LegalSectionSaveInput>({
    actName: '',
    chapterNumber: '',
    chapterTitle: '',
    sectionNumber: '',
    sectionTitle: '',
    contentBangla: '',
    contentEnglish: '',
    sourcePage: 1,
    verificationStatus: 'Pending Verification',
  });
  const [isUpdatingSection, setIsUpdatingSection] = useState(false);
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<
    string | null
  >(null);

  // Legacy quick demonstration excerpt form (preserved cleanly)
  const [showLegacyForm, setShowLegacyForm] = useState(false);
  const [targetChapterId, setTargetChapterId] = useState(chapters[0]?.id ?? '');
  const [secNum, setSecNum] = useState('');
  const [secTitle, setSecTitle] = useState('');
  const [secBody, setSecBody] = useState('');
  const [secError, setSecError] = useState<string | null>(null);

  const activeDocument = useMemo(
    () => legalDocuments.find((d) => d.id === activeDocId) ?? null,
    [legalDocuments, activeDocId]
  );

  const filteredAdminSections = useMemo(() => {
    const sourceList: ActSection[] =
      adminSections.length > 0
        ? adminSections
        : chapters.flatMap((c) => c.sections);

    return sourceList.filter((sec) => {
      if (sectionFilter === 'all') return true;
      if (sectionFilter === 'demo') return sec.isDemo;
      return !sec.isDemo && sec.verificationStatus === sectionFilter;
    });
  }, [adminSections, chapters, sectionFilter]);

  const filteredEditorPages = useMemo(() => {
    return editorPages.filter((p) => {
      if (pageFilterMode === 'ocr') {
        return p.extractionMethod === 'OCR' || p.hadCorruptedNativeText;
      }
      if (pageFilterMode === 'uncertain') {
        return isUncertainOcrPage(p);
      }
      return true;
    });
  }, [editorPages, pageFilterMode]);

  const activeEditorPage = useMemo(() => {
    return (
      editorPages.find((p) => p.pageNumber === selectedPageNumber) ??
      filteredEditorPages[0] ??
      editorPages[0] ??
      null
    );
  }, [editorPages, filteredEditorPages, selectedPageNumber]);

  const PAGE_WINDOW_SIZE = 50;
  const pageWindowRanges = useMemo(() => {
    const ranges: Array<{ startIdx: number; endIdx: number; label: string }> =
      [];
    for (let i = 0; i < filteredEditorPages.length; i += PAGE_WINDOW_SIZE) {
      const slice = filteredEditorPages.slice(i, i + PAGE_WINDOW_SIZE);
      const firstNum = slice[0]?.pageNumber ?? i + 1;
      const lastNum =
        slice[slice.length - 1]?.pageNumber ?? i + slice.length;
      ranges.push({
        startIdx: i,
        endIdx: Math.min(filteredEditorPages.length, i + PAGE_WINDOW_SIZE),
        label:
          firstNum === lastNum ? `p.${firstNum}` : `${firstNum}–${lastNum}`,
      });
    }
    return ranges;
  }, [filteredEditorPages]);

  const activeWindowIndex = useMemo(() => {
    if (!activeEditorPage || filteredEditorPages.length === 0) return 0;
    const idx = filteredEditorPages.findIndex(
      (p) => p.pageNumber === activeEditorPage.pageNumber
    );
    return idx >= 0 ? Math.floor(idx / PAGE_WINDOW_SIZE) : 0;
  }, [activeEditorPage, filteredEditorPages]);

  const windowedEditorPages = useMemo(() => {
    const activeRange = pageWindowRanges[activeWindowIndex];
    if (!activeRange) return filteredEditorPages;
    return filteredEditorPages.slice(activeRange.startIdx, activeRange.endIdx);
  }, [filteredEditorPages, pageWindowRanges, activeWindowIndex]);

  const editorUncertainCount = useMemo(
    () => editorPages.filter((p) => isUncertainOcrPage(p)).length,
    [editorPages]
  );

  const editorPendingOcrApprovalCount = useMemo(
    () => editorPages.filter((p) => p.extractionMethod === 'OCR').length,
    [editorPages]
  );

  const activeSessionPdfFile = activeDocId
    ? sessionPdfFiles[activeDocId] ?? null
    : null;

  const activePageVisualPreview =
    activeDocId && activeEditorPage
      ? pageVisualPreviews[activeDocId]?.[activeEditorPage.pageNumber] ?? null
      : null;

  const activePageSuspiciousFlags = useMemo(() => {
    if (!activeEditorPage) return [];
    return detectSuspiciousOcrIssues({
      text: activeEditorPage.text,
      ocrMode: activeEditorPage.ocrMode,
      tableDetected: activeEditorPage.tableDetected,
    });
  }, [activeEditorPage]);

  const activePageHighFlagCount = useMemo(
    () => countHighSeverityFlags(activePageSuspiciousFlags),
    [activePageSuspiciousFlags]
  );
  const activePageHasHighFlags = activePageHighFlagCount > 0;
  const activePageAuditKey =
    activeDocId && activeEditorPage
      ? `${activeDocId}:${activeEditorPage.pageNumber}`
      : null;
  const activePageHighFlagChecked = activePageAuditKey
    ? Boolean(highFlagCheckedByPage[activePageAuditKey])
    : false;
  const activePageReviewNotes = activePageAuditKey
    ? pageReviewNotesByPage[activePageAuditKey] ?? activeEditorPage?.reviewNotes ?? ''
    : '';
  const activePageReviewedLabel = activeEditorPage
    ? formatPageReviewedStatusLabel(activeEditorPage)
    : null;
  const activePageCanProveDirectComparison = Boolean(
    activeDocId &&
      activeSessionPdfFile &&
      sessionPdfShaVerifiedByDoc[activeDocId] &&
      activePageVisualPreview?.originalPreviewDataUrl?.trim()
  );

  const editorPageLookup = useMemo(() => {
    return new Map(editorPages.map((p) => [p.pageNumber, p]));
  }, [editorPages]);

  // Lazily render original + preprocessed page preview when switching pages with a session PDF attached
  useEffect(() => {
    if (
      !activeDocId ||
      !activeEditorPage ||
      !activeSessionPdfFile ||
      !showVisualComparison ||
      editorViewMode !== 'pages'
    ) {
      return;
    }
    const pageNum = activeEditorPage.pageNumber;
    if (pageVisualPreviews[activeDocId]?.[pageNum]) {
      return;
    }

    let cancelled = false;
    setIsLoadingPagePreview(true);
    void renderPdfPageVisualComparison(activeSessionPdfFile, pageNum, ocrTargetDpi)
      .then((preview) => {
        if (cancelled) return;
        setPageVisualPreviews((prev) => ({
          ...prev,
          [activeDocId]: {
            ...(prev[activeDocId] ?? {}),
            [pageNum]: {
              originalPreviewDataUrl: preview.originalPreviewDataUrl,
              preprocessedPreviewDataUrl: preview.preprocessedPreviewDataUrl,
              dpi: preview.dpi,
              skewAngleDegrees: preview.skewAngleDegrees,
              tableDetected: preview.tableDetected,
            },
          },
        }));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsLoadingPagePreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeDocId,
    activeEditorPage,
    activeSessionPdfFile,
    showVisualComparison,
    editorViewMode,
    pageVisualPreviews,
    ocrTargetDpi,
  ]);

  const runCandidateSourceSafetyCheckAndRevert = async (
    docId: string,
    candidates: RuleCandidateRecord[],
    pagesToCheck: ExtractedPdfPage[],
    persistImmediately: boolean
  ): Promise<RuleCandidateRecord[]> => {
    const reverts = detectCandidatesNeedingSourceRevert(candidates, pagesToCheck);
    if (reverts.length === 0) {
      return candidates;
    }
    const nowIso = new Date().toISOString();
    const updatedCandidates = applyCandidateRevertsInMemory(
      candidates,
      reverts,
      nowIso
    );
    setStagedCandidates(updatedCandidates);
    setCandidateRevertNotice(
      `${reverts.length} Verified candidate(s) automatically reverted to Pending Verification because source page text changed or became unapproved: ${reverts
        .map((r) => `${r.candidate.ruleNumberNormalized} (p.${r.changedPages.join(',')})`)
        .join('; ')}.${
        persistImmediately
          ? ''
          : ' Click "Save Text Corrections" to persist updated page hashes.'
      }`
    );

    if (persistImmediately && onRevertRuleCandidates) {
      try {
        await onRevertRuleCandidates(docId, reverts);
        onRecordDocumentActivity?.(
          `Auto-reverted ${reverts.length} Verified candidate(s) after source page change`,
          formatCandidateActivityTarget({
            adminUid: adminUid || 'admin',
            documentId: docId,
            actionType: 'revert',
            candidateIds: reverts.map((r) => r.candidate.id),
            pageNumbers: reverts.flatMap((r) => r.changedPages),
            hashes: reverts.flatMap((r) => Object.values(r.currentHashes)),
          })
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to persist automatic candidate safety revert.';
        setCandidateError(msg);
        setDocError(msg);
      }
    } else {
      setPendingCandidateReverts((prev) => {
        const next = { ...prev };
        for (const r of reverts) {
          next[r.candidate.id] = r;
        }
        return next;
      });
    }
    return updatedCandidates;
  };

  const loadCandidatesForDocumentEditor = async (
    docId: string,
    pagesToCheck: ExtractedPdfPage[]
  ) => {
    if (!onFetchRuleCandidates) return;
    setIsLoadingCandidates(true);
    setCandidateError(null);
    try {
      const loaded = await onFetchRuleCandidates(docId);
      const checked = await runCandidateSourceSafetyCheckAndRevert(
        docId,
        loaded,
        pagesToCheck,
        true
      );
      setStagedCandidates(checked);
      setSelectedCandidateId((prev) =>
        prev && checked.some((c) => c.id === prev)
          ? prev
          : checked[0]?.id ?? null
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to load staged rule candidates.';
      setCandidateError(msg);
      setDocError(msg);
      setStagedCandidates([]);
    } finally {
      setIsLoadingCandidates(false);
    }
  };

  const handleOpenDocumentEditor = async (docRecord: LegalDocumentRecord) => {
    const rawText = docRecord.extractedText || '';
    const pages = splitTextIntoPages(rawText, docRecord.pageExtractions);
    const parsed = parseExtractedLegalPages(pages, {
      fallbackTitle: docRecord.actName,
      documentType: docRecord.documentType,
    });
    const trunc = detectExtractedTextTruncation({
      fullText: rawText,
      expectedPageCount: docRecord.pageCount,
      pageExtractions: docRecord.pageExtractions,
      pages,
      pageStorageMode: docRecord.pageStorageMode,
      persistedPageCount: docRecord.persistedPageCount,
    });
    const uncertain = hasUncertainOcrResults(pages);
    const unapprovedOcrCount = pages.filter(
      (p) => p.extractionMethod === 'OCR'
    ).length;

    setActiveDocId(docRecord.id);
    setEditorActName(docRecord.actName || '');
    setEditorDocumentType(docRecord.documentType ?? '');
    setConfirmMetadataSave(null);
    setEditorText(rawText);
    setEditorPages(pages);
    setSelectedPageNumber(pages[0]?.pageNumber ?? 1);
    setPageFilterMode('all');
    setEditorViewMode('pages');
    setDocError(null);
    setDocSuccess(null);
    setRecalibrationSummary(null);
    setReadOnlyPreviewSections(null);
    setReadOnlyRulesPreview(null);
    setSampleDiagnosticReport(null);
    setTruncationReport(trunc);
    setStagedCandidates([]);
    setCandidateError(null);
    setCandidateRevertNotice(null);
    setStagingConflicts([]);
    setPendingCandidateStagePlan(null);
    setSelectedCandidateId(null);
    setCandidateFilter('all');
    setCandidateAttestations([]);
    setConfirmVerifyCandidateId(null);
    setPendingCandidateReverts({});
    setHighFlagCheckedByPage({});
    setPageReviewNotesByPage({});

    if (!rawText.trim()) {
      setOcrWarning(
        'This document currently has no extracted text. Enter or correct text manually below.'
      );
      setDetectedDrafts([]);
      setAcknowledgeOutOfOrderSave(false);
    } else if (parsed.encodingReport.hasCorruptedBangla) {
      setOcrWarning(parsed.encodingReport.warningMessage ?? null);
      setDetectedDrafts([]);
      setAcknowledgeOutOfOrderSave(false);
    } else if (uncertain || unapprovedOcrCount > 0) {
      setOcrWarning(
        `${unapprovedOcrCount} OCR page(s) remain Pending Verification (${pages.filter((p) => isUncertainOcrPage(p)).length} flagged/uncertain). Legal sections are held back until every OCR page is visually compared and manually approved.`
      );
      setDetectedDrafts([]);
      setAcknowledgeOutOfOrderSave(false);
    } else {
      setOcrWarning(null);
      setDetectedDrafts(Array.isArray(parsed.sections) ? parsed.sections : []);
      setAcknowledgeOutOfOrderSave(false);
    }

    let latestPages = pages;
    if (isFirebaseAuthenticated && onFetchDocumentPages) {
      setIsLoadingSubcollectionPages(true);
      try {
        const subRes = await onFetchDocumentPages(docRecord.id);
        if (subRes.pages.length > 0) {
          const mergedPages = mergePersistedSubcollectionPages(
            pages,
            subRes.pages
          );
          latestPages = mergedPages;
          const mergedFullText = buildFullTextFromPages(mergedPages);
          const mergedParsed = parseExtractedLegalPages(mergedPages, {
            fallbackTitle: docRecord.actName,
            documentType: docRecord.documentType,
          });
          const mergedTrunc = detectExtractedTextTruncation({
            fullText: mergedFullText,
            expectedPageCount: docRecord.pageCount,
            pageExtractions: docRecord.pageExtractions,
            pages: mergedPages,
            pageStorageMode: 'subcollection_pages',
            persistedPageCount: subRes.pages.length,
          });
          const mergedUncertain = hasUncertainOcrResults(mergedPages);
          const mergedUnapprovedOcr = mergedPages.filter(
            (p) => p.extractionMethod === 'OCR'
          ).length;

          setEditorPages(mergedPages);
          setEditorText(mergedFullText);
          setTruncationReport(mergedTrunc);

          if (mergedParsed.encodingReport.hasCorruptedBangla) {
            setOcrWarning(mergedParsed.encodingReport.warningMessage ?? null);
            setDetectedDrafts([]);
            setAcknowledgeOutOfOrderSave(false);
          } else if (mergedUncertain || mergedUnapprovedOcr > 0) {
            setOcrWarning(
              `${mergedUnapprovedOcr} OCR page(s) remain Pending Verification (${mergedPages.filter((p) => isUncertainOcrPage(p)).length} flagged/uncertain). Legal sections are held back until every OCR page is visually compared and manually approved.`
            );
            setDetectedDrafts([]);
            setAcknowledgeOutOfOrderSave(false);
          } else {
            setOcrWarning(null);
            setDetectedDrafts(
              Array.isArray(mergedParsed.sections) ? mergedParsed.sections : []
            );
            setAcknowledgeOutOfOrderSave(false);
          }
        }
      } catch (err) {
        console.warn('Subcollection page load notice:', err);
      } finally {
        setIsLoadingSubcollectionPages(false);
      }
    }

    if (
      docRecord.documentType === 'Rules' ||
      docRecord.documentType === 'Amendment'
    ) {
      await loadCandidatesForDocumentEditor(docRecord.id, latestPages);
    }
  };

  const handlePageTextChange = (pageNumber: number, nextText: string) => {
    const updated = editorPages.map((p) => {
      if (p.pageNumber !== pageNumber) return p;
      const analysis = analyzePageEncodingQuality({
        pageNumber,
        text: nextText,
      });
      const liveFlags = detectSuspiciousOcrIssues({
        text: nextText,
        ocrMode: p.ocrMode,
        tableDetected: p.tableDetected,
      });
      const basePage: ExtractedPdfPage = {
        ...p,
        text: nextText,
        extractionMethod: 'Manual Correction',
        hasCorruptedBangla: analysis.hasCorruptedBangla,
        needsOcrFallback: analysis.needsOcrFallback,
        corruptedReason: analysis.reason,
        suspiciousFlags: liveFlags,
      };
      const nextPage = resetPageApprovalOnTextEdit(basePage);
      nextPage.uncertain = isUncertainOcrPage(nextPage);
      return nextPage;
    });
    if (activeDocId) {
      const key = `${activeDocId}:${pageNumber}`;
      setHighFlagCheckedByPage((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    setEditorPages(updated);
    setEditorText(buildFullTextFromPages(updated));
    if (activeDocId && stagedCandidates.some((c) => c.status === 'Verified')) {
      void runCandidateSourceSafetyCheckAndRevert(
        activeDocId,
        stagedCandidates,
        updated,
        false
      );
    }
  };

  const handleMarkPageReviewed = (pageNumber: number) => {
    const targetPage = editorPages.find((p) => p.pageNumber === pageNumber);
    if (!targetPage || !activeDocId) return;

    const auditKey = `${activeDocId}:${pageNumber}`;
    const approval = applyPageManualApproval({
      page: targetPage,
      adminUid: adminUid || 'admin',
      reviewNotes:
        pageReviewNotesByPage[auditKey] !== undefined
          ? pageReviewNotesByPage[auditKey]
          : targetPage.reviewNotes,
      visualProof: {
        hasLocalPdfForDoc: Boolean(sessionPdfFiles[activeDocId]),
        sha256MatchedStoredFingerprint: Boolean(
          sessionPdfShaVerifiedByDoc[activeDocId]
        ),
        hasRenderedOriginalPageImage: Boolean(
          pageVisualPreviews[activeDocId]?.[pageNumber]?.originalPreviewDataUrl?.trim()
        ),
      },
      highFlagChecked: Boolean(highFlagCheckedByPage[auditKey]),
    });

    if (!approval.ok) {
      setDocError(approval.error);
      return;
    }

    setEditorPages((prev) =>
      prev.map((p) => (p.pageNumber === pageNumber ? approval.updatedPage : p))
    );

    onRecordDocumentActivity?.(
      `Approved page ${pageNumber} (${
        approval.visualVerificationState === 'directly_compared'
          ? 'visually compared'
          : 'NOT visually compared'
      })`,
      formatPageApprovalActivityTarget({
        adminUid: adminUid || 'admin',
        documentId: activeDocId,
        pageNumber,
        visualVerificationState: approval.visualVerificationState,
        highFlagCount: approval.highFlagCount,
      })
    );

    setDocError(null);
    const visualNote =
      approval.visualVerificationState === 'directly_compared'
        ? 'Visually compared against matching local PDF.'
        : 'Marked NOT visually compared (requires matching local PDF + SHA-256 + rendered page image for candidate verification).';
    setDocSuccess(
      `Page ${pageNumber} approved in-memory only (${visualNote})${
        approval.highFlagCount > 0
          ? ` Verified with ${approval.highFlagCount} HIGH flag(s) acknowledged.`
          : ''
      } Click "Save Text Corrections" to persist to Firestore.`
    );
  };

  const handleAttachLocalPdfForComparison = async (file: File | null) => {
    if (!file || !activeDocId) return;
    setDocError(null);
    setDocSuccess(null);
    const headerSlice = await file.slice(0, 8).text();
    const metaCheck = validatePdfUploadMeta({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      headerAscii: headerSlice,
    });
    if (!metaCheck.valid) {
      setDocError(metaCheck.error);
      return;
    }

    try {
      const arrayBuf = await file.arrayBuffer();
      const hashBuf = await crypto.subtle.digest('SHA-256', arrayBuf);
      const attachedSha256 = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      const storedSha = activeDocument?.fileSha256?.trim() ?? '';
      if (storedSha.length > 0) {
        if (storedSha.toLowerCase() !== attachedSha256.toLowerCase()) {
          setDocError(
            `SHA-256 hash mismatch: The attached PDF ("${file.name}") does not match Document "${activeDocument?.actName ?? activeDocId}" (${activeDocument?.fileName ?? ''}) original file fingerprint (Expected: ${storedSha.slice(0, 12)}..., Got: ${attachedSha256.slice(0, 12)}...). Attachment rejected.`
          );
          return;
        }
      }

      const shaMatchedStored =
        storedSha.length > 0 &&
        storedSha.toLowerCase() === attachedSha256.toLowerCase();

      setSessionPdfFiles((prev) => ({ ...prev, [activeDocId]: file }));
      setSessionPdfShaVerifiedByDoc((prev) => ({
        ...prev,
        [activeDocId]: shaMatchedStored,
      }));
      setShowVisualComparison(true);
      setDocSuccess(
        shaMatchedStored
          ? `Attached matching PDF "${file.name}" (SHA-256 verified: ${attachedSha256.slice(0, 12)}...) for side-by-side visual comparison and page re-OCR.`
          : `Attached PDF "${file.name}" for visual inspection, but this document has no stored fileSha256 fingerprint — page approvals will remain NOT visually compared.`
      );
    } catch (err) {
      setDocError('Failed to compute or verify PDF SHA-256 hash.');
    }
  };

  const handleReRunPageOcr = async (
    pageNumber: number,
    mode: 'auto' | 'ben_first' | 'table_aware'
  ) => {
    if (!activeDocId || !activeSessionPdfFile) {
      setDocError(
        'Attach the local PDF file first to render at high DPI and re-run OCR on this page.'
      );
      return;
    }
    setDocError(null);
    setDocSuccess(null);
    setIsReRunningPageOcr(true);
    try {
      const results = await runFreeTesseractOcrOnPdfPages({
        file: activeSessionPdfFile,
        pageNumbers: [pageNumber],
        targetDpi: ocrTargetDpi,
        forceMode: mode,
      });
      const res = results[0];
      if (!res) {
        throw new Error(`Could not render or OCR page ${pageNumber}.`);
      }

      if (res.originalPreviewDataUrl && res.preprocessedPreviewDataUrl) {
        setPageVisualPreviews((prev) => ({
          ...prev,
          [activeDocId]: {
            ...(prev[activeDocId] ?? {}),
            [pageNumber]: {
              originalPreviewDataUrl: res.originalPreviewDataUrl!,
              preprocessedPreviewDataUrl: res.preprocessedPreviewDataUrl!,
              dpi: res.dpi,
              skewAngleDegrees: res.skewAngleDegrees,
              tableDetected: res.tableDetected,
            },
          },
        }));
      }

      const merged = mergeOcrResultsIntoPages(editorPages, [res]);
      const updated = merged.map((p) =>
        p.pageNumber === pageNumber ? resetPageApprovalOnTextEdit(p) : p
      );
      setHighFlagCheckedByPage((prev) => {
        const key = `${activeDocId}:${pageNumber}`;
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setEditorPages(updated);
      setEditorText(buildFullTextFromPages(updated));
      if (stagedCandidates.some((c) => c.status === 'Verified')) {
        await runCandidateSourceSafetyCheckAndRevert(
          activeDocId,
          stagedCandidates,
          updated,
          true
        );
      }
      setDocSuccess(
        `Re-ran ${OCR_MODE_LABELS[res.ocrMode]} at ${res.dpi} DPI on Page ${pageNumber} (Calibrated: ${res.confidence}%, Raw: ${res.rawConfidence}%). Status remains Pending Verification until manually approved.`
      );
    } catch (err) {
      setDocError(
        err instanceof Error ? err.message : 'Failed to re-run page OCR.'
      );
    } finally {
      setIsReRunningPageOcr(false);
    }
  };

  const handleFullTextChange = (nextFullText: string) => {
    setEditorText(nextFullText);
    const prevByPage = new Map(editorPages.map((p) => [p.pageNumber, p]));
    const nextRaw = splitTextIntoPages(nextFullText);
    const changedPageNums: number[] = [];
    const updated = nextRaw.map((p) => {
      const prev = prevByPage.get(p.pageNumber);
      const changed = prev ? prev.text.trim() !== p.text.trim() : true;
      if (changed) {
        changedPageNums.push(p.pageNumber);
      }
      const method: PageExtractionMethod = changed
        ? 'Manual Correction'
        : prev?.extractionMethod ?? 'Native PDF Text';
      const basePage: ExtractedPdfPage = {
        ...p,
        extractionMethod: method,
        ocrConfidence: prev?.ocrConfidence,
        rawOcrConfidence: prev?.rawOcrConfidence,
        ocrMode: prev?.ocrMode,
        dpi: prev?.dpi,
        hadCorruptedNativeText:
          prev?.hadCorruptedNativeText ?? p.hadCorruptedNativeText,
        reviewedBy: prev?.reviewedBy,
        reviewedAt: prev?.reviewedAt,
        visualVerificationState: prev?.visualVerificationState,
        reviewNotes: prev?.reviewNotes,
      };
      const nextPage = changed
        ? resetPageApprovalOnTextEdit(basePage)
        : basePage;
      nextPage.uncertain = isUncertainOcrPage(nextPage);
      return nextPage;
    });
    if (activeDocId && changedPageNums.length > 0) {
      setHighFlagCheckedByPage((prev) => {
        let mutated = false;
        const next = { ...prev };
        for (const pNum of changedPageNums) {
          const key = `${activeDocId}:${pNum}`;
          if (next[key]) {
            delete next[key];
            mutated = true;
          }
        }
        return mutated ? next : prev;
      });
    }
    setEditorPages(updated);
    if (activeDocId && stagedCandidates.some((c) => c.status === 'Verified')) {
      void runCandidateSourceSafetyCheckAndRevert(
        activeDocId,
        stagedCandidates,
        updated,
        false
      );
    }
  };

  const handleUploadAndExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocError(null);
    setDocSuccess(null);
    setOcrWarning(null);
    setRulesFallbackWarning(null);
    setExtractionFallbackNotice(null);
    setOcrProgress(null);

    if (!isFirebaseAuthenticated) {
      setDocError(
        'Real Firebase Authentication as the verified Administrator (ss6170025@gmail.com) is required to extract PDF text on the server and save legal documents in Cloud Firestore.'
      );
      return;
    }

    if (!selectedFile) {
      setDocError('Please select a PDF document (.pdf, max 15 MB) to upload.');
      return;
    }

    const uploadMetaCheck = validateLegalDocumentUploadMeta({
      title: actNameInput,
      documentType: documentTypeInput,
    });
    if (!uploadMetaCheck.valid) {
      setDocError(uploadMetaCheck.error);
      return;
    }
    const { actName: confirmedTitle, documentType: confirmedDocType } =
      uploadMetaCheck.data;

    const headerSlice = await selectedFile.slice(0, 8).text();
    const metaCheck = validatePdfUploadMeta({
      fileName: selectedFile.name,
      mimeType: selectedFile.type,
      sizeBytes: selectedFile.size,
      headerAscii: headerSlice,
    });

    if (!metaCheck.valid) {
      setDocError(metaCheck.error);
      return;
    }

    const docId = `doc-${Date.now()}`;
    setIsProcessingPdf(true);

    try {
      setUploadStepMessage('Extracting native PDF text & checking Bangla encoding...');
      let extracted;
      let usedBrowserFallback = false;
      try {
        extracted = await extractLegalPdfOnServer(
          selectedFile,
          confirmedTitle,
          confirmedDocType
        );
      } catch (serverErr) {
        if (
          serverErr instanceof PdfExtractionTransportError &&
          serverErr.isConnectivityOrProxyError
        ) {
          usedBrowserFallback = true;
          setUploadStepMessage(
            'Preview proxy interrupted /api/admin/documents/extract-pdf; switching to authenticated browser PDF.js extraction...'
          );
          extracted = await extractLegalPdfInBrowserFallback(
            selectedFile,
            confirmedTitle,
            confirmedDocType
          );
          setExtractionFallbackNotice(
            `Server upload route (/api/admin/documents/extract-pdf) encountered a preview proxy or gateway response (${serverErr.message}). Authenticated browser PDF.js extraction completed safely and all pages are persisted under Firebase Admin verification.`
          );
        } else {
          throw serverErr;
        }
      }

      const nativePages: ExtractedPdfPage[] = Array.isArray(extracted.pages)
        ? extracted.pages.map((p, idx) => {
            const pageNumber = p.pageNumber || idx + 1;
            const analysis = analyzePageEncodingQuality({
              pageNumber,
              text: p.text || '',
            });
            return {
              ...p,
              pageNumber,
              extractionMethod: 'Native PDF Text',
              hasCorruptedBangla:
                p.hasCorruptedBangla ?? analysis.hasCorruptedBangla,
              hadCorruptedNativeText:
                p.hadCorruptedNativeText ?? analysis.hasCorruptedBangla,
              needsOcrFallback: p.needsOcrFallback ?? analysis.needsOcrFallback,
              corruptedReason: p.corruptedReason ?? analysis.reason,
            };
          })
        : [];

      // Never let auto-detection silently overwrite the Admin-entered title or invent a parent Act title
      const safeActName = confirmedTitle;
      const safePageCount =
        typeof extracted.pageCount === 'number' && extracted.pageCount > 0
          ? extracted.pageCount
          : Math.max(1, nativePages.length);

      const fallbackPageNums = Array.isArray(extracted.ocrFallbackRequiredPages)
        ? extracted.ocrFallbackRequiredPages
        : nativePages
            .filter((p) => p.needsOcrFallback)
            .map((p) => p.pageNumber);

      let finalPages = nativePages;
      let ocrRanCount = 0;

      if (fallbackPageNums.length > 0) {
        const nativeTextsMap: Record<number, string> = {};
        for (const np of nativePages) {
          nativeTextsMap[np.pageNumber] = np.text;
        }
        setUploadStepMessage(
          `Corrupted Bijoy or image-only text on ${fallbackPageNums.length} page(s). Running ${ocrTargetDpi} DPI Bengali-first OCR...`
        );
        const ocrResults = await runFreeTesseractOcrOnPdfPages({
          file: selectedFile,
          pageNumbers: fallbackPageNums,
          targetDpi: ocrTargetDpi,
          forceMode: 'auto',
          nativePageTexts: nativeTextsMap,
          onProgress: (prog) => {
            setOcrProgress(prog);
            setUploadStepMessage(
              `Running ${prog.targetDpi ?? ocrTargetDpi} DPI Bengali-first OCR: Page ${prog.currentPageNumber} (${prog.completed}/${prog.total})...`
            );
          },
        });
        ocrRanCount = ocrResults.length;

        const previewMap: Record<number, CachedPageVisualPreview> = {};
        for (const r of ocrResults) {
          if (r.originalPreviewDataUrl && r.preprocessedPreviewDataUrl) {
            previewMap[r.pageNumber] = {
              originalPreviewDataUrl: r.originalPreviewDataUrl,
              preprocessedPreviewDataUrl: r.preprocessedPreviewDataUrl,
              dpi: r.dpi,
              skewAngleDegrees: r.skewAngleDegrees,
              tableDetected: r.tableDetected,
            };
          }
        }
        setPageVisualPreviews((prev) => ({ ...prev, [docId]: previewMap }));
        finalPages = mergeOcrResultsIntoPages(nativePages, ocrResults);
      }

      // Keep the uploaded File in session memory only (never Firebase Storage) for side-by-side visual verification
      setSessionPdfFiles((prev) => ({ ...prev, [docId]: selectedFile }));
      setSessionPdfShaVerifiedByDoc((prev) => ({
        ...prev,
        [docId]: Boolean(extracted.fileSha256?.trim()),
      }));

      const finalFullText = buildFullTextFromPages(finalPages);
      const parsedAfterOcr = parseExtractedLegalPages(finalPages, {
        fallbackTitle: safeActName,
        documentType: confirmedDocType,
      });
      const pageSummaries = buildPageExtractionSummaries(finalPages);
      const uncertainOcr = hasUncertainOcrResults(finalPages);
      const unapprovedOcrCount = finalPages.filter(
        (p) => p.extractionMethod === 'OCR'
      ).length;

      // Keep ALL OCR/extracted documents in 'Pending Verification' and NEVER auto-create sections
      // while any OCR page remains uncertain or unapproved.
      const initialDrafts =
        ocrRanCount > 0 || uncertainOcr
          ? []
          : Array.isArray(parsedAfterOcr.sections)
          ? parsedAfterOcr.sections
          : [];

      setUploadStepMessage(
        `Saving ${finalPages.length} pages to page-level Cloud Firestore subcollection & calibrated metadata...`
      );
      await onCreateDocumentRecord(
        {
          documentId: docId,
          actName: safeActName,
          documentType: confirmedDocType,
          fileName: extracted.fileName || selectedFile.name,
          fileSizeBytes: extracted.fileSizeBytes || selectedFile.size,
          fileSha256: extracted.fileSha256,
          pageCount: safePageCount,
          extractedText: finalFullText,
          sourceLanguage:
            parsedAfterOcr.sourceLanguage || extracted.sourceLanguage || 'en',
          detectedSectionCount: initialDrafts.length,
          pageExtractions: pageSummaries,
          pages: finalPages,
          verificationStatus: 'Pending Verification',
        },
        {
          onDocumentTypeRulesFallback: (warning) =>
            setRulesFallbackWarning(warning),
        }
      );

      const truncReport = detectExtractedTextTruncation({
        fullText: finalFullText,
        expectedPageCount: safePageCount,
        pageExtractions: pageSummaries,
        pages: finalPages,
        pageStorageMode: 'subcollection_pages',
        persistedPageCount: finalPages.length,
      });

      setActiveDocId(docId);
      setEditorActName(safeActName);
      setEditorDocumentType(confirmedDocType);
      setConfirmMetadataSave(null);
      setEditorText(finalFullText);
      setEditorPages(finalPages);
      setSelectedPageNumber(finalPages[0]?.pageNumber ?? 1);
      setPageFilterMode(ocrRanCount > 0 ? 'ocr' : 'all');
      setEditorViewMode('pages');
      setShowVisualComparison(true);
      setDetectedDrafts(initialDrafts);
      setAcknowledgeOutOfOrderSave(false);
      setRecalibrationSummary(null);
      setReadOnlyPreviewSections(null);
      setReadOnlyRulesPreview(null);
      setSampleDiagnosticReport(null);
      setTruncationReport(truncReport);

      if (ocrRanCount > 0) {
        const flaggedPagesCount = finalPages.filter(
          (p) => isUncertainOcrPage(p) || (p.suspiciousFlags?.length ?? 0) > 0
        ).length;
        const truncSuffix = truncReport.isTruncated && truncReport.warningMessage
          ? ` ${truncReport.warningMessage}`
          : '';
        setOcrWarning(
          `High-DPI Bengali-first OCR (${ocrTargetDpi} DPI) processed ${ocrRanCount} page(s). ${unapprovedOcrCount} page(s) remain Pending Verification (${flaggedPagesCount} flagged for suspicious legal numbers, Bengali glyphs, or table structure). Compare each page visually against the original before approving or generating sections.${truncSuffix}`
        );
      } else if (parsedAfterOcr.encodingReport.hasCorruptedBangla) {
        setOcrWarning(parsedAfterOcr.encodingReport.warningMessage ?? null);
      } else if (truncReport.isTruncated || truncReport.isNearLimit) {
        setOcrWarning(truncReport.warningMessage ?? null);
      }

      setSelectedFile(null);
      setActNameInput('');
      setDocumentTypeInput('');
      setUnconfirmedTitleSuggestion(null);
      setDocSuccess(
        `Processed "${extracted.fileName || selectedFile.name}" (${confirmedDocType} · ${safePageCount} pages · ${ocrRanCount} OCR page(s) at ${ocrTargetDpi} DPI · ${usedBrowserFallback ? 'browser fallback' : 'server'} extraction · status: Pending Verification). All pages saved individually in Firestore subcollection.`
      );
    } catch (err) {
      setDocError(
        err instanceof Error
          ? err.message
          : 'Failed to extract, OCR, or save PDF document.'
      );
    } finally {
      setIsProcessingPdf(false);
      setUploadStepMessage(null);
      setOcrProgress(null);
    }
  };

  const handleBackfillMissingPages = async () => {
    if (
      !activeDocId ||
      !activeDocument ||
      !activeSessionPdfFile ||
      !truncationReport ||
      truncationReport.missingPageNumbers.length === 0 ||
      !onBackfillMissingPages
    ) {
      return;
    }

    const missingNums = [...truncationReport.missingPageNumbers];
    setDocError(null);
    setDocSuccess(null);
    setIsBackfillingMissingPages(true);

    try {
      const nativeMissing = await extractSpecificPagesFromLocalPdf({
        file: activeSessionPdfFile,
        pageNumbers: missingNums,
      });
      const ocrNeededNums = nativeMissing
        .filter((p) => p.needsOcrFallback)
        .map((p) => p.pageNumber);

      let processedMissing = nativeMissing;
      if (ocrNeededNums.length > 0) {
        const nativeTextsMap: Record<number, string> = {};
        for (const np of nativeMissing) {
          nativeTextsMap[np.pageNumber] = np.text;
        }
        const ocrResults = await runFreeTesseractOcrOnPdfPages({
          file: activeSessionPdfFile,
          pageNumbers: ocrNeededNums,
          targetDpi: ocrTargetDpi,
          forceMode: 'auto',
          nativePageTexts: nativeTextsMap,
          onProgress: (prog) => setOcrProgress(prog),
        });
        processedMissing = mergeOcrResultsIntoPages(nativeMissing, ocrResults);
      }

      const taggedMissing = processedMissing.map((p) => ({
        ...p,
        verificationStatus: 'Pending Verification' as LegalVerificationStatus,
      }));

      const result = await onBackfillMissingPages(activeDocId, taggedMissing);
      const mergedPages = mergePersistedSubcollectionPages(
        editorPages,
        taggedMissing
      );
      const mergedFullText = buildFullTextFromPages(mergedPages);
      const nextTrunc = detectExtractedTextTruncation({
        fullText: mergedFullText,
        expectedPageCount: Math.max(
          activeDocument.pageCount,
          mergedPages.length
        ),
        pageExtractions: activeDocument.pageExtractions,
        pages: mergedPages,
        pageStorageMode: 'subcollection_pages',
        persistedPageCount: result.totalPersistedPages,
      });

      setEditorPages(mergedPages);
      setEditorText(mergedFullText);
      setTruncationReport(nextTrunc);
      setDocSuccess(
        `Safely backfilled ${result.createdCount} missing page(s) to /legal_documents/${activeDocId}/pages (preserved ${result.skippedCount} existing page(s) untouched; status remains Pending Verification).`
      );
    } catch (err) {
      setDocError(
        err instanceof Error
          ? err.message
          : 'Failed to backfill missing PDF pages.'
      );
    } finally {
      setIsBackfillingMissingPages(false);
      setOcrProgress(null);
    }
  };

  const handleRequestSaveTitleAndType = () => {
    if (!activeDocId) return;
    setDocError(null);
    setDocSuccess(null);
    const check = buildMetadataOnlyDocumentUpdate({
      actName: editorActName,
      documentType: editorDocumentType,
    });
    if (!check.valid) {
      setDocError(check.error);
      return;
    }
    setConfirmMetadataSave(check.data);
  };

  const handleConfirmSaveTitleAndType = async () => {
    if (!activeDocId || !confirmMetadataSave) return;
    setDocError(null);
    setDocSuccess(null);
    setRulesFallbackWarning(null);
    setIsSavingTitleAndType(true);
    try {
      let fallbackTriggered = false;
      await onUpdateDocumentRecord(
        activeDocId,
        {
          actName: confirmMetadataSave.actName,
          ...(confirmMetadataSave.documentType
            ? { documentType: confirmMetadataSave.documentType }
            : {}),
        },
        {
          onDocumentTypeRulesFallback: (warning) => {
            fallbackTriggered = true;
            setRulesFallbackWarning(warning);
          },
        }
      );
      setEditorActName(confirmMetadataSave.actName);
      if (!fallbackTriggered && confirmMetadataSave.documentType) {
        setEditorDocumentType(confirmMetadataSave.documentType);
      }
      setConfirmMetadataSave(null);
      setDocSuccess(
        `Saved document title${
          !fallbackTriggered && confirmMetadataSave.documentType
            ? ` and type (${confirmMetadataSave.documentType})`
            : ''
        } only. Extracted text, /pages subcollection, fileSha256, and verification status remain untouched.`
      );
    } catch (err) {
      setDocError(
        err instanceof Error
          ? err.message
          : 'Failed to save document title and type.'
      );
    } finally {
      setIsSavingTitleAndType(false);
    }
  };

  const handleSaveEditedText = async () => {
    if (!activeDocId) return;
    setDocError(null);
    setDocSuccess(null);
    const safeEditorTitle =
      editorActName.trim() || activeDocument?.actName?.trim() || '';
    if (safeEditorTitle.length < 2 || safeEditorTitle.length > 200) {
      setDocError('Document title must be 2–200 characters before saving.');
      return;
    }
    setIsSavingText(true);
    try {
      const pages =
        editorPages.length > 0 ? editorPages : splitTextIntoPages(editorText);
      const syncedFullText = buildFullTextFromPages(pages);
      const effectiveDocType =
        (editorDocumentType || activeDocument?.documentType) || undefined;
      const parsed = parseExtractedLegalPages(pages, {
        fallbackTitle: safeEditorTitle,
        documentType: effectiveDocType,
      });
      const uncertain = hasUncertainOcrResults(pages);
      const pendingOcrApproval = pages.some((p) => p.extractionMethod === 'OCR');
      const holdSections = uncertain || pendingOcrApproval;
      const pageSummaries = buildPageExtractionSummaries(pages);

      await onUpdateDocumentRecord(
        activeDocId,
        {
          actName: safeEditorTitle,
          ...(effectiveDocType ? { documentType: effectiveDocType } : {}),
          pageCount: Math.max(1, pages.length),
          extractedText: syncedFullText,
          sourceLanguage: detectTextLanguage(syncedFullText),
          detectedSectionCount: holdSections ? 0 : parsed.sections.length,
          pageExtractions: pageSummaries,
          pages,
          verificationStatus: 'Pending Verification',
        },
        {
          onDocumentTypeRulesFallback: (warning) =>
            setRulesFallbackWarning(warning),
        }
      );

      const trunc = detectExtractedTextTruncation({
        fullText: syncedFullText,
        expectedPageCount: Math.max(pages.length, activeDocument?.pageCount ?? 0),
        pageExtractions: pageSummaries,
        pages,
        pageStorageMode: 'subcollection_pages',
        persistedPageCount: pages.length,
      });
      setTruncationReport(trunc);
      setEditorText(syncedFullText);
      if (holdSections) {
        setDetectedDrafts([]);
        setAcknowledgeOutOfOrderSave(false);
        setOcrWarning(
          `Saved text edits (Pending Verification). ${pages.filter((p) => p.extractionMethod === 'OCR' || isUncertainOcrPage(p)).length} OCR/flagged page(s) still require visual comparison and manual approval before detecting sections.${
            trunc.isTruncated && trunc.warningMessage ? ` ${trunc.warningMessage}` : ''
          }`
        );
      } else {
        setDetectedDrafts(parsed.sections);
        setAcknowledgeOutOfOrderSave(false);
        setOcrWarning(trunc.isTruncated ? trunc.warningMessage ?? null : null);
      }

      const directReverts = detectCandidatesNeedingSourceRevert(
        stagedCandidates,
        pages
      );
      const revertMap = new Map<string, CandidateSourceRevertInfo>();
      for (const r of Object.values(pendingCandidateReverts)) {
        revertMap.set(r.candidate.id, {
          ...r,
          currentHashes: computeSourcePageHashes(
            r.candidate.sourcePageNumbers,
            new Map(pages.map((p) => [p.pageNumber, p]))
          ),
        });
      }
      for (const r of directReverts) {
        revertMap.set(r.candidate.id, r);
      }
      const allReverts = Array.from(revertMap.values());
      if (allReverts.length > 0 && onRevertRuleCandidates) {
        await onRevertRuleCandidates(activeDocId, allReverts);
        setStagedCandidates((prev) =>
          applyCandidateRevertsInMemory(prev, allReverts)
        );
        setPendingCandidateReverts({});
        setCandidateRevertNotice(
          `${allReverts.length} Verified candidate(s) automatically reverted to Pending Verification after saving source page edits: ${allReverts
            .map((r) => `${r.candidate.ruleNumberNormalized} (p.${r.changedPages.join(',')})`)
            .join('; ')}.`
        );
        onRecordDocumentActivity?.(
          `Auto-reverted ${allReverts.length} Verified candidate(s) after saving page edits`,
          formatCandidateActivityTarget({
            adminUid: adminUid || 'admin',
            documentId: activeDocId,
            actionType: 'revert',
            candidateIds: allReverts.map((r) => r.candidate.id),
            pageNumbers: allReverts.flatMap((r) => r.changedPages),
            hashes: allReverts.flatMap((r) => Object.values(r.currentHashes)),
          })
        );
      }

      setDocSuccess(
        holdSections
          ? 'Saved text corrections to page subcollection (status remains Pending Verification). Approve remaining OCR pages after visual comparison before detecting sections.'
          : `Saved text corrections and detected ${parsed.sections.length} candidate sections (Pending Verification).`
      );
    } catch (err) {
      setDocError(
        err instanceof Error ? err.message : 'Failed to save edited text.'
      );
    } finally {
      setIsSavingText(false);
    }
  };

  const handleRunNonDestructiveRecalibration = () => {
    if (editorPages.length === 0) return;
    setDocError(null);
    const result = recalibratePagesNonDestructive(editorPages, {
      confidenceThreshold: UNCERTAIN_OCR_CONFIDENCE_THRESHOLD,
    });
    setEditorPages(result.pages);
    setRecalibrationSummary(result);
    if (sampleDiagnosticReport) {
      const effectiveDocType =
        (editorDocumentType || activeDocument?.documentType) || undefined;
      setSampleDiagnosticReport(
        buildSamplePagesDiagnosticReport(result.pages, {
          fallbackTitle: editorActName.trim() || activeDocument?.actName,
          documentType: effectiveDocType,
        })
      );
    }
    setDocSuccess(
      `Non-destructive recalibration complete (${result.totalOcrPages} OCR pages; original text & Pending Verification status untouched): avg confidence ${result.avgBeforeConfidence}% -> ${result.avgAfterConfidence}%, uncertain pages ${result.beforeUncertainCount} -> ${result.afterUncertainCount}.`
    );
  };

  const handlePersistRecalibratedMetadata = async () => {
    if (!activeDocId || editorPages.length === 0) return;
    setDocError(null);
    setDocSuccess(null);
    setIsSavingMetadataOnly(true);
    try {
      const pageSummaries = buildPageExtractionSummaries(editorPages);
      // Persists ONLY recalibrated pageExtractions metadata; never overwrites extractedText or verificationStatus
      await onUpdateDocumentRecord(activeDocId, {
        pageExtractions: pageSummaries,
        verificationStatus: 'Pending Verification',
      });
      setDocSuccess(
        'Saved recalibrated confidence & flag metadata to Firestore (original extractedText and Pending Verification status kept untouched).'
      );
    } catch (err) {
      setDocError(
        err instanceof Error
          ? err.message
          : 'Failed to save recalibrated page metadata.'
      );
    } finally {
      setIsSavingMetadataOnly(false);
    }
  };

  const handlePreviewCandidateSectionsReadOnly = () => {
    const pages =
      editorPages.length > 0 ? editorPages : splitTextIntoPages(editorText);
    const effectiveDocType =
      (editorDocumentType || activeDocument?.documentType) || undefined;
    const fallbackTitle = editorActName.trim() || activeDocument?.actName;

    setReadOnlyPreviewPage(1);
    setReadOnlyPreviewShowAll(false);
    setReadOnlyPreviewTab('candidates');

    if (effectiveDocType === 'Rules' || effectiveDocType === 'Amendment') {
      const rulesResult = parseRulesOrAmendmentPages(pages, {
        documentType: effectiveDocType,
        fallbackTitle,
      });
      setReadOnlyPreviewSections(null);
      setReadOnlyRulesPreview(rulesResult);
      setDocError(null);
      setDocSuccess(
        `READ-ONLY — NOTHING SAVED: ${effectiveDocType} preview detected ${rulesResult.totalCandidates} candidate(s), ${rulesResult.blocks.length} schedule/form/table block(s), and ${rulesResult.unattachedNumberedLines.length} unattached numbered line(s) across ${pages.length} page(s).`
      );
      return;
    }

    const parsed = parseExtractedLegalPages(pages, {
      fallbackTitle,
      documentType: effectiveDocType,
    });
    setReadOnlyRulesPreview(null);
    setReadOnlyPreviewSections(parsed.sections);
    setDocError(null);
    setDocSuccess(
      `Read-only preview detected ${parsed.sections.length} candidate section(s) across extracted text (Not saved or published — all OCR pages remain Pending Verification).`
    );
  };

  const handleRunSamplePageDiagnostic = () => {
    const pages =
      editorPages.length > 0 ? editorPages : splitTextIntoPages(editorText);
    const effectiveDocType =
      (editorDocumentType || activeDocument?.documentType) || undefined;
    const report = buildSamplePagesDiagnosticReport(pages, {
      fallbackTitle: editorActName.trim() || activeDocument?.actName,
      documentType: effectiveDocType,
    });
    setSampleDiagnosticReport(report);
    setTruncationReport(report.truncationReport);
    setDocError(null);
  };

  const handleReParseSections = () => {
    const pages =
      editorPages.length > 0 ? editorPages : splitTextIntoPages(editorText);
    const effectiveDocType =
      (editorDocumentType || activeDocument?.documentType) || undefined;
    const fallbackTitle =
      editorActName.trim() || activeDocument?.actName || '';

    if (effectiveDocType === 'Rules' || effectiveDocType === 'Amendment') {
      // Rules & Amendment staging NEVER blocks on the document-wide OCR gate because staged
      // records are written only as Admin-only 'Pending Verification' candidates in rule_candidates.
      const docId = activeDocId || activeDocument?.id || 'draft-doc';
      const rulesResult = parseRulesOrAmendmentPages(pages, {
        documentType: effectiveDocType,
        fallbackTitle,
      });
      const plan = planRuleCandidateStaging({
        documentId: docId,
        documentType: effectiveDocType,
        documentTitle: fallbackTitle || 'Untitled Rules/Amendment Document',
        parsedResult: rulesResult,
        pages,
        existingCandidates: stagedCandidates,
      });
      setReadOnlyRulesPreview(rulesResult);
      setReadOnlyPreviewSections(null);
      setReadOnlyPreviewTab('candidates');
      setReadOnlyPreviewPage(1);
      setOcrWarning(null);
      setDocError(null);
      setCandidateError(null);
      setPendingCandidateStagePlan({ plan, rulesResult });
      return;
    }

    const parsed = parseExtractedLegalPages(pages, {
      fallbackTitle,
      documentType: effectiveDocType,
    });
    const uncertain = hasUncertainOcrResults(pages);
    const pendingOcrCount = pages.filter(
      (p) => p.extractionMethod === 'OCR'
    ).length;

    if (uncertain || pendingOcrCount > 0) {
      setDetectedDrafts([]);
      setAcknowledgeOutOfOrderSave(false);
      setReadOnlyPreviewSections(parsed.sections);
      setOcrWarning(
        `Cannot stage sections for saving while ${pendingOcrCount} OCR page(s) remain Pending Verification or ${pages.filter((p) => isUncertainOcrPage(p)).length} page(s) are flagged. Use the Read-Only Candidate Preview below to inspect parser output without modifying records.`
      );
      return;
    }

    setDetectedDrafts(parsed.sections);
    setAcknowledgeOutOfOrderSave(false);
    setReadOnlyPreviewSections(null);
    setOcrWarning(null);
    setDocError(null);
    setDocSuccess(
      parsed.outOfOrderWarnings.length > 0
        ? `Detected ${parsed.sections.length} candidate sections (${parsed.outOfOrderWarnings.length} out-of-order section warning(s) flagged below). Review before saving.`
        : `Detected ${parsed.sections.length} candidate sections from the manually reviewed text. Verify fields below before saving as Pending Verification.`
    );
  };

  const handleConfirmStageCandidates = async () => {
    if (!activeDocId || !pendingCandidateStagePlan || !onCommitRuleCandidateStaging) {
      return;
    }
    const { plan } = pendingCandidateStagePlan;
    setIsStagingCandidates(true);
    setCandidateError(null);
    setDocError(null);
    setDocSuccess(null);
    try {
      const nextCandidates = await onCommitRuleCandidateStaging(activeDocId, plan);
      setStagedCandidates(nextCandidates);
      setStagingConflicts(plan.conflicts);
      setSelectedCandidateId((prev) =>
        prev && nextCandidates.some((c) => c.id === prev)
          ? prev
          : nextCandidates[0]?.id ?? null
      );
      setCandidateAttestations([]);
      setConfirmVerifyCandidateId(null);

      const mutatedIds = [
        ...plan.toCreate.map((c) => c.id),
        ...plan.toUpdate.map((c) => c.id),
        ...plan.toDeleteIds,
      ];
      const affectedPages = [
        ...plan.toCreate.flatMap((c) => c.sourcePageNumbers),
        ...plan.toUpdate.flatMap((c) => c.sourcePageNumbers),
      ];
      const affectedHashes = [
        ...plan.toCreate.map((c) => c.contentHash),
        ...plan.toUpdate.map((c) => c.contentHash),
      ];
      onRecordDocumentActivity?.(
        `Staged rule candidates (${plan.summaryLine})`,
        formatCandidateActivityTarget({
          adminUid: adminUid || 'admin',
          documentId: activeDocId,
          actionType: 'stage',
          candidateIds:
            mutatedIds.length > 0
              ? mutatedIds
              : nextCandidates.slice(0, 5).map((c) => c.id),
          pageNumbers: affectedPages,
          hashes: affectedHashes,
        })
      );

      setPendingCandidateStagePlan(null);
      setDocSuccess(
        `Staged to ${plan.collectionPath}: ${plan.summaryLine}${
          plan.toDeleteIds.length > 0
            ? ` (${plan.toDeleteIds.length} obsolete pending removed)`
            : ''
        }. Parent document status and public labour_sections remain untouched.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to stage candidates to rule_candidates.';
      setCandidateError(msg);
      setDocError(msg);
    } finally {
      setIsStagingCandidates(false);
    }
  };

  const handleConfirmVerifyCandidate = async () => {
    if (!activeDocId || !selectedCandidateId || !onVerifyRuleCandidate) return;
    const candidate = stagedCandidates.find((c) => c.id === selectedCandidateId);
    if (!candidate) return;

    const eligibility = evaluateCandidateVerificationEligibility({
      candidate,
      pageLookup: editorPageLookup,
      attestationsChecked: candidateAttestations,
    });
    if (!eligibility.eligible) {
      setCandidateError(
        eligibility.blockReason || 'Candidate is not eligible for verification yet.'
      );
      setConfirmVerifyCandidateId(null);
      return;
    }

    const sourcePageHashes = computeSourcePageHashes(
      candidate.sourcePageNumbers,
      editorPageLookup
    );

    setIsVerifyingCandidate(true);
    setCandidateError(null);
    setDocError(null);
    setDocSuccess(null);
    try {
      const verifiedMeta = await onVerifyRuleCandidate({
        documentId: activeDocId,
        candidateId: candidate.id,
        sourcePageHashes,
        attestations: [...candidateAttestations],
      });
      setStagedCandidates((prev) =>
        prev.map((c) => {
          if (c.id !== candidate.id) return c;
          const next: RuleCandidateRecord = {
            ...c,
            status: 'Verified',
            sourcePageHashes,
            verifiedBy: verifiedMeta.verifiedBy,
            verifiedAt: verifiedMeta.verifiedAt,
            verificationAttestations: [...candidateAttestations],
            updatedAt: verifiedMeta.verifiedAt,
          };
          delete next.revertedAt;
          delete next.revertReason;
          return next;
        })
      );
      onRecordDocumentActivity?.(
        `Verified rule candidate ${candidate.ruleNumberNormalized}`,
        formatCandidateActivityTarget({
          adminUid: adminUid || 'admin',
          documentId: activeDocId,
          actionType: 'verify',
          candidateIds: [candidate.id],
          pageNumbers: candidate.sourcePageNumbers,
          hashes: [
            candidate.contentHash,
            ...Object.values(sourcePageHashes),
          ],
        })
      );
      setConfirmVerifyCandidateId(null);
      setCandidateAttestations([]);
      setDocSuccess(
        `Marked candidate "${candidate.ruleNumberNormalized}" Verified (Admin-only). Not published to public collections.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to mark candidate Verified.';
      setCandidateError(msg);
      setDocError(msg);
    } finally {
      setIsVerifyingCandidate(false);
    }
  };

  const handleAddBlankDetectedSection = () => {
    setDetectedDrafts((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        actName: editorActName.trim() || activeDocument?.actName || '',
        chapterNumber: '',
        chapterTitle: '',
        sectionNumber: '',
        sectionTitle: '',
        contentBangla: '',
        contentEnglish: '',
        sourcePage: 1,
      },
    ]);
  };

  const handleUpdateDraftField = (
    draftId: string,
    field: keyof DetectedLegalSection,
    value: string | number
  ) => {
    setDetectedDrafts((prev) =>
      prev.map((d) => (d.id === draftId ? { ...d, [field]: value } : d))
    );
  };

  const handleRemoveDraft = (draftId: string) => {
    setDetectedDrafts((prev) => prev.filter((d) => d.id !== draftId));
  };

  const handleSaveDraftSectionsToFirestore = async () => {
    setDocError(null);
    setDocSuccess(null);

    if (detectedDrafts.length === 0) {
      setDocError('Add or detect at least one legal section before saving.');
      return;
    }

    const outOfOrderDrafts = detectedDrafts.filter((d) => d.isOutOfOrder);
    if (outOfOrderDrafts.length > 0 && !acknowledgeOutOfOrderSave) {
      setDocError(
        `${outOfOrderDrafts.length} detected section(s) are flagged out of ascending order (${outOfOrderDrafts
          .map((d) => d.sectionNumber)
          .slice(0, 5)
          .join(', ')}). Fix or remove them, or check the review confirmation box below before saving.`
      );
      return;
    }

    const payload: LegalSectionSaveInput[] = [];
    for (const draft of detectedDrafts) {
      const check = validateLegalSectionSaveInput({
        actName: draft.actName,
        chapterNumber: draft.chapterNumber.trim() || '-',
        chapterTitle: draft.chapterTitle.trim() || '-',
        sectionNumber: draft.sectionNumber,
        sectionTitle: draft.sectionTitle,
        contentBangla: draft.contentBangla,
        contentEnglish: draft.contentEnglish,
        sourceDocumentId: activeDocId ?? undefined,
        sourcePage: Number(draft.sourcePage) || 1,
        verificationStatus: 'Pending Verification',
      });
      if (!check.valid) {
        setDocError(`${draft.sectionNumber || 'Section'}: ${check.error}`);
        return;
      }
      payload.push(check.data);
    }

    if (activeDocId) {
      const existingDocSections = adminSections.filter(
        (s) => s.sourceDocumentId === activeDocId
      );
      const existingSecNums = new Set(
        existingDocSections.map((s) => s.sectionNumber.trim().toLowerCase())
      );
      const duplicates = payload.filter((p) =>
        existingSecNums.has(p.sectionNumber.trim().toLowerCase())
      );
      if (duplicates.length > 0 && !acknowledgeOutOfOrderSave) {
        setDocError(
          `Document already contains ${duplicates.length} section(s) in Firestore (${duplicates
            .map((d) => d.sectionNumber)
            .slice(0, 5)
            .join(', ')}). Repeated extraction is blocked to prevent duplicate records. Check review confirmation below to proceed.`
        );
        return;
      }
    }

    setIsSavingSections(true);
    try {
      const createdIds = await onSaveExtractedSections(payload);
      if (activeDocId) {
        await onUpdateDocumentRecord(activeDocId, {
          detectedSectionCount: payload.length,
          verificationStatus: 'Pending Verification',
        });
      }
      setDocSuccess(
        `Saved ${createdIds.length} sections into Firestore (labour_sections) with status "Pending Verification". They remain private until Verified and Published.`
      );
    } catch (err) {
      setDocError(
        err instanceof Error
          ? err.message
          : 'Failed to save structured legal sections.'
      );
    } finally {
      setIsSavingSections(false);
    }
  };

  const startEditingSavedSection = (sec: ActSection) => {
    setEditingSectionId(sec.id);
    setEditSecForm({
      actName:
        sec.actName ||
        activeDocument?.actName ||
        (sec.isDemo ? 'Bangladesh Labour Act, 2006' : ''),
      chapterNumber: sec.chapterNumber === '-' ? '' : sec.chapterNumber || '',
      chapterTitle: sec.chapterTitle === '-' ? '' : sec.chapterTitle || '',
      sectionNumber: sec.sectionNumber,
      sectionTitle: sec.sectionTitle || sec.titleEn || sec.titleBn,
      contentBangla: sec.contentBangla ?? sec.bodyBn,
      contentEnglish: sec.contentEnglish ?? sec.bodyEn,
      sourceDocumentId: sec.sourceDocumentId,
      sourcePage: sec.sourcePage ?? 1,
      verificationStatus: sec.verificationStatus ?? 'Pending Verification',
    });
    setDocError(null);
  };

  const handleSaveEditedSavedSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSectionId) return;
    setDocError(null);
    setDocSuccess(null);
    setIsUpdatingSection(true);
    try {
      await onUpdateLabourSection(editingSectionId, {
        ...editSecForm,
        chapterNumber: editSecForm.chapterNumber.trim() || '-',
        chapterTitle: editSecForm.chapterTitle.trim() || '-',
      });
      setEditingSectionId(null);
      setDocSuccess('Updated legal section in Cloud Firestore.');
    } catch (err) {
      setDocError(
        err instanceof Error ? err.message : 'Failed to update legal section.'
      );
    } finally {
      setIsUpdatingSection(false);
    }
  };

  const handleDemoSectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !targetChapterId ||
      !secNum.trim() ||
      !secTitle.trim() ||
      !secBody.trim()
    ) {
      setSecError(
        'Chapter, section number, title, and excerpt body are required.'
      );
      return;
    }
    try {
      await onAddDemoSection(
        targetChapterId,
        secNum.trim(),
        secTitle.trim(),
        secBody.trim()
      );
      setSecNum('');
      setSecTitle('');
      setSecBody('');
      setSecError(null);
    } catch (err) {
      setSecError(
        err instanceof Error
          ? err.message
          : 'Failed to save demonstration section.'
      );
    }
  };

  return (
    <div className="mt-8 space-y-8">
      {/* Feedback Alerts */}
      {docError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{docError}</span>
        </div>
      )}

      {ocrWarning && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{ocrWarning}</span>
        </div>
      )}

      {rulesFallbackWarning && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{rulesFallbackWarning}</span>
        </div>
      )}

      {extractionFallbackNotice && (
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          <ScanText className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
          <span>{extractionFallbackNotice}</span>
        </div>
      )}

      {docSuccess && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{docSuccess}</span>
        </div>
      )}

      {/* Top Grid: PDF Upload + Uploaded Legal Documents Registry */}
      <div className="grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={(e) => void handleUploadAndExtract(e)}
          className="h-fit rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
        >
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-blue-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-navy-900">
              Upload Legal PDF &amp; Extract Text
            </h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Upload official Bangladesh Labour Act, Rules, or Amendment PDFs (Bangla Unicode, legacy Bijoy/SutonnyMJ, or English, max 15 MB). Server extraction uses <span className="font-mono">pdfjs-dist</span>; pages with corrupted Bijoy text or scanned images automatically run high-DPI (350–400 DPI) Bengali-first &amp; table-aware Tesseract.js OCR with confidence calibration and visual comparison. All extracted pages remain <span className="font-semibold">Pending Verification</span> until manually approved.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="legal-doc-type"
                className="block text-xs font-semibold text-slate-700"
              >
                Document Type <span className="text-red-600">*</span>
              </label>
              <select
                id="legal-doc-type"
                required
                value={documentTypeInput}
                onChange={(e) =>
                  setDocumentTypeInput(
                    (e.target.value as LegalDocumentType | '') || ''
                  )
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="">Select Document Type...</option>
                {LEGAL_DOCUMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {DOCUMENT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="legal-doc-act-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Document Title <span className="text-red-600">*</span>
              </label>
              <input
                id="legal-doc-act-name"
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={actNameInput}
                onChange={(e) => setActNameInput(e.target.value)}
                placeholder="e.g., বাংলাদেশ শ্রম বিধিমালা, ২০১৫ or Bangladesh Labour (Amendment) Act, 2022"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              {unconfirmedTitleSuggestion && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-900">
                  <span>
                    <span className="font-semibold">Unconfirmed</span> suggestion:{' '}
                    <span className="font-mono">{unconfirmedTitleSuggestion}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActNameInput(unconfirmedTitleSuggestion);
                      setUnconfirmedTitleSuggestion(null);
                    }}
                    className="rounded border border-amber-300 bg-white px-2 py-0.5 font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    Use Suggestion
                  </button>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="legal-doc-pdf-input"
                className="block text-xs font-semibold text-slate-700"
              >
                PDF Document (.pdf, up to 15 MB)
              </label>
              <input
                id="legal-doc-pdf-input"
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setSelectedFile(file);
                  if (file && !actNameInput.trim()) {
                    const suggested = suggestUnconfirmedTitleFromFileName(
                      file.name
                    );
                    setUnconfirmedTitleSuggestion(suggested || null);
                  } else if (!file) {
                    setUnconfirmedTitleSuggestion(null);
                  }
                }}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-navy-900 hover:file:bg-slate-200"
              />
              {selectedFile && (
                <p className="mt-1.5 text-xs text-slate-500">
                  Selected: {selectedFile.name} ({formatFileSize(selectedFile.size)})
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="legal-doc-ocr-dpi"
                className="block text-xs font-semibold text-slate-700"
              >
                OCR Render Resolution (350–400 DPI)
              </label>
              <select
                id="legal-doc-ocr-dpi"
                value={ocrTargetDpi}
                onChange={(e) => setOcrTargetDpi(Number(e.target.value) || DEFAULT_OCR_TARGET_DPI)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value={350}>350 DPI (Fast high-DPI)</option>
                <option value={375}>375 DPI (Recommended for Bengali Gazette)</option>
                <option value={400}>400 DPI (Maximum Bengali ligature &amp; table clarity)</option>
              </select>
            </div>

            {!isFirebaseAuthenticated && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                UI Preview Mode: Sign in as verified Admin (<span className="font-mono">ss6170025@gmail.com</span>) to extract PDFs on the server and save records to Cloud Firestore.
              </div>
            )}

            {ocrProgress && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2.5 text-xs text-indigo-950">
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <ScanText className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                    Bengali-First OCR ({ocrProgress.targetDpi ?? ocrTargetDpi} DPI)
                  </span>
                  <span className="tabular-nums">
                    {ocrProgress.completed}/{ocrProgress.total} pages
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-indigo-200">
                  <div
                    className="h-full bg-indigo-700 transition-all"
                    style={{
                      width: `${Math.max(
                        5,
                        Math.round(
                          (ocrProgress.completed / Math.max(1, ocrProgress.total)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-indigo-800">
                  Page {ocrProgress.currentPageNumber} · {ocrProgress.stage.replace('_', ' ')}
                  {ocrProgress.ocrMode ? ` · ${OCR_MODE_LABELS[ocrProgress.ocrMode]}` : ''}
                  {typeof ocrProgress.lastConfidence === 'number'
                    ? ` · Calibrated: ${ocrProgress.lastConfidence}%${
                        typeof ocrProgress.lastRawConfidence === 'number' &&
                        ocrProgress.lastRawConfidence !== ocrProgress.lastConfidence
                          ? ` (Raw: ${ocrProgress.lastRawConfidence}%)`
                          : ''
                      }`
                    : ''}
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={isProcessingPdf}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-50"
            >
              {isProcessingPdf ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {uploadStepMessage || 'Processing PDF...'}
                </>
              ) : (
                <>
                  <FileUp className="h-4 w-4" aria-hidden="true" />
                  Upload PDF &amp; Extract Text
                </>
              )}
            </button>
          </div>
        </form>

        {/* Uploaded Legal Documents List */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy-900">
              Uploaded Legal Documents ({legalDocuments.length})
            </h2>
            <span className="text-xs text-slate-500">
              Collection: <span className="font-mono">legal_documents</span>
            </span>
          </div>

          {legalDocuments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              {isFirebaseAuthenticated
                ? 'No legal PDF documents uploaded yet. Upload a PDF on the left to begin text extraction and verification.'
                : 'No live legal PDF documents loaded in UI Preview. Sign in as verified Admin to manage uploaded PDFs.'}
            </div>
          ) : (
            legalDocuments.map((docRecord) => {
              const isSelected = activeDocId === docRecord.id;
              const isConfirming = confirmDeleteDocId === docRecord.id;
              const methodSummary = summarizePageMethods(docRecord.pageExtractions);

              return (
                <div
                  key={docRecord.id}
                  className={`rounded-xl border bg-white p-4 transition-colors ${
                    isSelected ? 'border-blue-700' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {docRecord.documentType ? (
                          <span
                            className={`rounded px-2 py-0.5 font-semibold ${
                              DOCUMENT_TYPE_BADGE_STYLES[docRecord.documentType]
                            }`}
                          >
                            {docRecord.documentType}
                          </span>
                        ) : (
                          <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                            Legacy (Type Unset)
                          </span>
                        )}
                        <span
                          className={`rounded px-2 py-0.5 font-semibold ${
                            VERIFICATION_BADGE_STYLES[docRecord.verificationStatus]
                          }`}
                        >
                          {docRecord.verificationStatus}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                          {docRecord.sourceLanguage.toUpperCase()}
                        </span>
                        {methodSummary && (
                          <span className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800 tabular-nums">
                            {methodSummary.nativeCount > 0
                              ? `Native: ${methodSummary.nativeCount}p`
                              : ''}
                            {methodSummary.nativeCount > 0 &&
                            (methodSummary.ocrCount > 0 ||
                              methodSummary.manualCount > 0)
                              ? ' · '
                              : ''}
                            {methodSummary.ocrCount > 0
                              ? `OCR: ${methodSummary.ocrCount}p`
                              : ''}
                            {methodSummary.ocrCount > 0 &&
                            methodSummary.manualCount > 0
                              ? ' · '
                              : ''}
                            {methodSummary.manualCount > 0
                              ? `Manual: ${methodSummary.manualCount}p`
                              : ''}
                          </span>
                        )}
                        {methodSummary && methodSummary.uncertainCount > 0 && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                            {methodSummary.uncertainCount} uncertain page(s)
                          </span>
                        )}
                        <span className="text-slate-500 tabular-nums">
                          {docRecord.pageCount}{' '}
                          {docRecord.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                          {formatFileSize(docRecord.fileSizeBytes)} ·{' '}
                          {docRecord.detectedSectionCount} sections
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm font-semibold text-navy-900">
                        {docRecord.actName}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-500">
                        {docRecord.fileName}
                        {docRecord.fileSha256
                          ? ` · SHA-256 ${docRecord.fileSha256.slice(0, 12)}...`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Firestore metadata &amp; extracted text only (Spark plan: original PDF file not stored)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenDocumentEditor(docRecord)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        Preview / Edit Text
                      </button>

                      {docRecord.verificationStatus !== 'Verified' &&
                        docRecord.verificationStatus !== 'Published' && (
                          <button
                            type="button"
                            onClick={() => {
                              const docPages = splitTextIntoPages(
                                docRecord.extractedText || '',
                                docRecord.pageExtractions
                              );
                              if (
                                hasCorruptedBanglaEncoding(
                                  docRecord.extractedText || ''
                                )
                              ) {
                                setDocError(
                                  'Cannot mark this document as Verified while its extracted text contains suspected corrupted Bangla / legacy Bijoy encoding. Open "Preview / Edit Text" and replace corrupted passages with clean Bangla Unicode first.'
                                );
                                return;
                              }
                              const unapprovedOcr = docPages.filter(
                                (p) => p.extractionMethod === 'OCR'
                              ).length;
                              if (
                                unapprovedOcr > 0 ||
                                hasUncertainOcrResults(docPages)
                              ) {
                                setDocError(
                                  `Cannot mark this document as Verified while ${unapprovedOcr} OCR page(s) or uncertain pages remain in Pending Verification. Open "Preview / Edit Text", compare against the original page, and manually approve each page first.`
                                );
                                return;
                              }
                              void onUpdateDocumentRecord(docRecord.id, {
                                verificationStatus: 'Verified',
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Mark Verified
                          </button>
                        )}

                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDocId(docRecord.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteDocumentRecord(docRecord.id);
                              setConfirmDeleteDocId(null);
                              if (activeDocId === docRecord.id) {
                                setActiveDocId(null);
                              }
                            }}
                            className="rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDocId(null)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Extracted Text Preview, Manual OCR Correction & Structured Section Builder */}
      {activeDocument && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-blue-700">
                  Extracted Text Review &amp; OCR Error Correction
                </p>
                {activeDocument.documentType ? (
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      DOCUMENT_TYPE_BADGE_STYLES[activeDocument.documentType]
                    }`}
                  >
                    {activeDocument.documentType}
                  </span>
                ) : (
                  <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    Legacy (Type Unset)
                  </span>
                )}
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    VERIFICATION_BADGE_STYLES[activeDocument.verificationStatus]
                  }`}
                >
                  {activeDocument.verificationStatus}
                </span>
              </div>
              <h3 className="mt-1 text-lg font-semibold text-navy-900">
                {activeDocument.actName} ({activeDocument.fileName})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveDocId(null);
                setConfirmMetadataSave(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Close Editor
            </button>
          </div>

          {isLoadingSubcollectionPages && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
              Loading persisted page-level records from Firestore subcollection...
            </div>
          )}

          {truncationReport &&
            truncationReport.hasSubcollectionPages &&
            !truncationReport.isTruncated &&
            truncationReport.warningMessage && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    Page-Level Subcollection Persistence Active ({truncationReport.parsedPageCount} / {truncationReport.expectedPageCount} Pages Preserved)
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    {truncationReport.warningMessage}
                  </p>
                </div>
              </div>
            )}

          {truncationReport &&
            (truncationReport.isTruncated || truncationReport.isNearLimit) && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <div className="flex-1 space-y-2">
                  <p className="font-semibold">
                    {truncationReport.isTruncated
                      ? 'Firestore 400,000-Character Parent Preview Limit Reached'
                      : 'Approaching Firestore 400,000-Character Parent Preview Limit'}
                  </p>
                  <p className="leading-relaxed">
                    {truncationReport.warningMessage}
                  </p>
                  {truncationReport.missingPageNumbers.length > 0 &&
                    isFirebaseAuthenticated &&
                    onBackfillMissingPages && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {activeSessionPdfFile ? (
                          <button
                            type="button"
                            disabled={isBackfillingMissingPages}
                            onClick={() => void handleBackfillMissingPages()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            {isBackfillingMissingPages ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Backfilling Pages {truncationReport.missingPageNumbers[0]}–{truncationReport.missingPageNumbers[truncationReport.missingPageNumbers.length - 1]}...
                              </>
                            ) : (
                              <>
                                <FileUp className="h-3.5 w-3.5" />
                                Backfill {truncationReport.missingPageNumbers.length} Missing Pages Only (Keep Existing Intact)
                              </>
                            )}
                          </button>
                        ) : (
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100">
                            <FileUp className="h-3.5 w-3.5 text-red-700" />
                            Attach Matching Local PDF to Backfill Pages {truncationReport.missingPageNumbers[0]}–{truncationReport.missingPageNumbers[truncationReport.missingPageNumbers.length - 1]}
                            <input
                              type="file"
                              accept=".pdf,application/pdf"
                              className="sr-only"
                              onChange={(e) =>
                                void handleAttachLocalPdfForComparison(
                                  e.target.files?.[0] ?? null
                                )
                              }
                            />
                          </label>
                        )}
                      </div>
                    )}
                </div>
              </div>
            )}

          <div className="mt-5 grid gap-6 lg:grid-cols-12">
            {/* Raw Extracted Text & Side-by-Side Visual Comparison Editor */}
            <div
              className={`space-y-3 ${
                editorViewMode === 'pages' && showVisualComparison
                  ? 'lg:col-span-12'
                  : 'lg:col-span-6'
              }`}
            >
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="editor-act-name"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Document Title
                    </label>
                    <input
                      id="editor-act-name"
                      type="text"
                      value={editorActName}
                      onChange={(e) => {
                        setEditorActName(e.target.value);
                        setConfirmMetadataSave(null);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="editor-document-type"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Document Type
                    </label>
                    <select
                      id="editor-document-type"
                      value={editorDocumentType}
                      onChange={(e) => {
                        const nextType =
                          (e.target.value as LegalDocumentType | '') || '';
                        setEditorDocumentType(nextType);
                        setConfirmMetadataSave(null);
                        if (
                          activeDocId &&
                          (nextType === 'Rules' || nextType === 'Amendment') &&
                          stagedCandidates.length === 0
                        ) {
                          void loadCandidatesForDocumentEditor(
                            activeDocId,
                            editorPages
                          );
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                    >
                      <option value="">Legacy (Type Unset)</option>
                      {LEGAL_DOCUMENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {DOCUMENT_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-2 sm:col-span-4">
                    <button
                      type="button"
                      disabled={isSavingTitleAndType}
                      onClick={handleRequestSaveTitleAndType}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      Save Title &amp; Type
                    </button>
                    {editorViewMode === 'pages' && (
                      <button
                        type="button"
                        onClick={() => setShowVisualComparison((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                          showVisualComparison
                            ? 'border-blue-700 bg-blue-50 text-blue-800'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {showVisualComparison
                          ? 'Hide Visual'
                          : 'Visual Compare'}
                      </button>
                    )}
                  </div>
                </div>

                {confirmMetadataSave && (
                  <div
                    role="dialog"
                    aria-label="Confirm document metadata update"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-950"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold">
                        Confirm Metadata-Only Update
                      </p>
                      <p className="text-[11px] text-blue-900">
                        Update title to{' '}
                        <span className="font-semibold">
                          "{confirmMetadataSave.actName}"
                        </span>
                        {confirmMetadataSave.documentType
                          ? ` and type to "${confirmMetadataSave.documentType}"`
                          : ' (keeping documentType unset)'}
                        ? Extracted text, /pages, fileSha256, and verification status will NOT be modified.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingTitleAndType}
                        onClick={() => void handleConfirmSaveTitleAndType()}
                        className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                      >
                        {isSavingTitleAndType ? 'Saving...' : 'Confirm Save'}
                      </button>
                      <button
                        type="button"
                        disabled={isSavingTitleAndType}
                        onClick={() => setConfirmMetadataSave(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-[11px] font-medium text-amber-900">
                  Pending Manual Approval:{' '}
                  <span className="font-semibold tabular-nums">
                    {editorPendingOcrApprovalCount}
                  </span>{' '}
                  OCR page(s) · Flagged:{' '}
                  <span className="font-semibold tabular-nums">
                    {editorUncertainCount}
                  </span>
                </div>
              </div>

              {/* Editor Mode & Page Filters */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditorViewMode('pages')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      editorViewMode === 'pages'
                        ? 'bg-navy-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Page-by-Page ({editorPages.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorViewMode('full')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      editorViewMode === 'full'
                        ? 'bg-navy-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Full Document Text
                  </button>
                </div>

                {editorViewMode === 'pages' && (
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: `All (${editorPages.length})` },
                        {
                          id: 'ocr',
                          label: `OCR (${
                            editorPages.filter(
                              (p) =>
                                p.extractionMethod === 'OCR' ||
                                p.hadCorruptedNativeText
                            ).length
                          })`,
                        },
                        {
                          id: 'uncertain',
                          label: `Uncertain / Flagged (${editorUncertainCount})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setPageFilterMode(f.id);
                          const firstMatch = editorPages.find((p) => {
                            if (f.id === 'ocr') {
                              return (
                                p.extractionMethod === 'OCR' ||
                                p.hadCorruptedNativeText
                              );
                            }
                            if (f.id === 'uncertain') {
                              return isUncertainOcrPage(p);
                            }
                            return true;
                          });
                          if (firstMatch) {
                            setSelectedPageNumber(firstMatch.pageNumber);
                          }
                        }}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          pageFilterMode === f.id
                            ? 'bg-blue-700 text-white'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {editorViewMode === 'pages' ? (
                activeEditorPage ? (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                    {/* Page Selector Navigation & Calibrated Quality Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={
                            filteredEditorPages.findIndex(
                              (p) => p.pageNumber === activeEditorPage.pageNumber
                            ) <= 0
                          }
                          onClick={() => {
                            const idx = filteredEditorPages.findIndex(
                              (p) => p.pageNumber === activeEditorPage.pageNumber
                            );
                            if (idx > 0) {
                              setSelectedPageNumber(
                                filteredEditorPages[idx - 1].pageNumber
                              );
                            }
                          }}
                          aria-label="Previous page"
                          className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>

                        <select
                          aria-label="Select page number"
                          value={activeEditorPage.pageNumber}
                          onChange={(e) =>
                            setSelectedPageNumber(Number(e.target.value) || 1)
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy-900"
                        >
                          {windowedEditorPages.map((p) => (
                            <option key={p.pageNumber} value={p.pageNumber}>
                              Page {p.pageNumber} — {p.extractionMethod ?? 'Native PDF Text'}
                              {typeof p.ocrConfidence === 'number'
                                ? ` (Calibrated: ${p.ocrConfidence}%)`
                                : ''}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={
                            filteredEditorPages.findIndex(
                              (p) => p.pageNumber === activeEditorPage.pageNumber
                            ) >=
                            filteredEditorPages.length - 1
                          }
                          onClick={() => {
                            const idx = filteredEditorPages.findIndex(
                              (p) => p.pageNumber === activeEditorPage.pageNumber
                            );
                            if (idx >= 0 && idx < filteredEditorPages.length - 1) {
                              setSelectedPageNumber(
                                filteredEditorPages[idx + 1].pageNumber
                              );
                            }
                          }}
                          aria-label="Next page"
                          className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>

                        {pageWindowRanges.length > 1 && (
                          <div
                            className="flex flex-wrap items-center gap-1 pl-1"
                            role="group"
                            aria-label="50-page window selector"
                          >
                            {pageWindowRanges.map((range, rIdx) => (
                              <button
                                key={range.label}
                                type="button"
                                onClick={() => {
                                  const target = filteredEditorPages[range.startIdx];
                                  if (target) {
                                    setSelectedPageNumber(target.pageNumber);
                                  }
                                }}
                                className={`rounded px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                                  rIdx === activeWindowIndex
                                    ? 'bg-navy-900 text-white'
                                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {range.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          className={`rounded px-2 py-0.5 font-semibold ${
                            EXTRACTION_METHOD_STYLES[
                              activeEditorPage.extractionMethod ?? 'Native PDF Text'
                            ]
                          }`}
                        >
                          {activeEditorPage.extractionMethod ?? 'Native PDF Text'}
                        </span>

                        {activeEditorPage.ocrMode && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {OCR_MODE_LABELS[activeEditorPage.ocrMode]}
                          </span>
                        )}

                        {typeof activeEditorPage.dpi === 'number' && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                            {activeEditorPage.dpi} DPI
                          </span>
                        )}

                        {typeof activeEditorPage.ocrConfidence === 'number' && (
                          <span
                            className={`rounded px-2 py-0.5 font-semibold tabular-nums ${
                              activeEditorPage.ocrConfidence >=
                                UNCERTAIN_OCR_CONFIDENCE_THRESHOLD &&
                              activePageSuspiciousFlags.length === 0
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            Calibrated: {activeEditorPage.ocrConfidence}%
                            {typeof activeEditorPage.rawOcrConfidence === 'number' &&
                            activeEditorPage.rawOcrConfidence !==
                              activeEditorPage.ocrConfidence
                              ? ` (Raw: ${activeEditorPage.rawOcrConfidence}%)`
                              : ''}
                          </span>
                        )}

                        {activeEditorPage.extractionMethod === 'OCR' && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                            Pending Verification
                          </span>
                        )}

                        {activePageReviewedLabel && (
                          <span
                            className={`rounded px-2 py-0.5 font-semibold ${
                              activeEditorPage.visualVerificationState ===
                              'directly_compared'
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {activePageReviewedLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    {activeEditorPage.reviewNotes && (
                      <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-700">
                        <span className="font-semibold text-navy-900">Review Notes: </span>
                        {activeEditorPage.reviewNotes}
                      </div>
                    )}

                    {/* Side-by-Side Visual Comparison & Page Text Grid */}
                    <div
                      className={`grid gap-4 ${
                        showVisualComparison ? 'xl:grid-cols-12' : 'grid-cols-1'
                      }`}
                    >
                      {showVisualComparison && (
                        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 xl:col-span-6">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900">
                              <ImageIcon className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                              Original Page Visual Comparison (Page {activeEditorPage.pageNumber})
                            </div>

                            {activePageVisualPreview && (
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewLayer('original')}
                                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                                    previewLayer === 'original'
                                      ? 'bg-navy-900 text-white'
                                      : 'border border-slate-200 bg-white text-slate-600'
                                  }`}
                                >
                                  Original
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPreviewLayer('preprocessed')}
                                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                                    previewLayer === 'preprocessed'
                                      ? 'bg-navy-900 text-white'
                                      : 'border border-slate-200 bg-white text-slate-600'
                                  }`}
                                >
                                  Preprocessed (OCR)
                                </button>
                                <button
                                  type="button"
                                  aria-label="Zoom out page preview"
                                  onClick={() =>
                                    setPreviewZoom((z) => Math.max(75, z - 25))
                                  }
                                  className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                                >
                                  <ZoomOut className="h-3 w-3" />
                                </button>
                                <span className="px-1 font-mono text-[11px] text-slate-600">
                                  {previewZoom}%
                                </span>
                                <button
                                  type="button"
                                  aria-label="Zoom in page preview"
                                  onClick={() =>
                                    setPreviewZoom((z) => Math.min(200, z + 25))
                                  }
                                  className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                                >
                                  <ZoomIn className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {activeSessionPdfFile ? (
                            <>
                              {isLoadingPagePreview && !activePageVisualPreview ? (
                                <div className="flex h-64 items-center justify-center text-xs text-slate-500">
                                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  Rendering Page {activeEditorPage.pageNumber} at {ocrTargetDpi} DPI...
                                </div>
                              ) : activePageVisualPreview ? (
                                <div className="max-h-[460px] overflow-auto rounded border border-slate-200 bg-slate-100 p-2">
                                  <img
                                    src={
                                      previewLayer === 'preprocessed'
                                        ? activePageVisualPreview.preprocessedPreviewDataUrl
                                        : activePageVisualPreview.originalPreviewDataUrl
                                    }
                                    alt={`Page ${activeEditorPage.pageNumber} (${previewLayer} view)`}
                                    style={{ width: `${previewZoom}%` }}
                                    className="mx-auto block rounded bg-white shadow-sm"
                                  />
                                </div>
                              ) : (
                                <div className="flex h-48 items-center justify-center text-xs text-slate-500">
                                  Preparing visual preview...
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                                <span className="text-slate-500">
                                  {activePageVisualPreview
                                    ? `${activePageVisualPreview.dpi} DPI · Skew: ${activePageVisualPreview.skewAngleDegrees}°${
                                        activePageVisualPreview.tableDetected
                                          ? ' · Table layout detected'
                                          : ''
                                      }`
                                    : `${ocrTargetDpi} DPI local PDF attached`}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isReRunningPageOcr}
                                    onClick={() =>
                                      void handleReRunPageOcr(
                                        activeEditorPage.pageNumber,
                                        'ben_first'
                                      )
                                    }
                                    className="rounded border border-slate-300 bg-white px-2 py-1 font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
                                  >
                                    {isReRunningPageOcr
                                      ? 'Running OCR...'
                                      : 'Re-OCR (Bengali-First)'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isReRunningPageOcr}
                                    onClick={() =>
                                      void handleReRunPageOcr(
                                        activeEditorPage.pageNumber,
                                        'table_aware'
                                      )
                                    }
                                    className="rounded border border-indigo-300 bg-indigo-50 px-2 py-1 font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                                  >
                                    {isReRunningPageOcr
                                      ? 'Running OCR...'
                                      : 'Re-OCR (Table-Aware)'}
                                  </button>
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-600 space-y-2.5">
                              <p>
                                Spark plan does not store the original PDF binary in Firebase Storage. Attach your local PDF file to inspect Page {activeEditorPage.pageNumber} side-by-side and run Table-Aware or Bengali-First re-OCR.
                              </p>
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-100">
                                <FileUp className="h-3.5 w-3.5 text-blue-700" />
                                Attach Local PDF for Visual Comparison
                                <input
                                  type="file"
                                  accept=".pdf,application/pdf"
                                  className="sr-only"
                                  onChange={(e) =>
                                    void handleAttachLocalPdfForComparison(
                                      e.target.files?.[0] ?? null
                                    )
                                  }
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      )}

                      <div
                        className={`space-y-2.5 ${
                          showVisualComparison ? 'xl:col-span-6' : ''
                        }`}
                      >
                        {activeEditorPage.hadCorruptedNativeText && (
                          <p className="text-[11px] text-slate-600">
                            Original PDF text on Page {activeEditorPage.pageNumber} had legacy Bijoy or corrupted glyphs and was processed with high-DPI Bengali-first OCR instead of guessing character mappings.
                          </p>
                        )}

                        {activeEditorPage.completenessWarning && (
                          <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-950 space-y-1">
                            <div className="flex items-center gap-1.5 font-semibold text-red-900">
                              <AlertTriangle className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                              OCR Text Completeness Warning
                            </div>
                            <p>{activeEditorPage.completenessWarning}</p>
                          </div>
                        )}

                        {activePageSuspiciousFlags.length > 0 && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950 space-y-1.5">
                            <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                              <ShieldAlert className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                              Suspicious Legal / Bengali OCR Flags ({activePageSuspiciousFlags.length})
                            </div>
                            <ul className="max-h-28 space-y-1 overflow-y-auto pr-1">
                              {activePageSuspiciousFlags.map((flag, fIdx) => (
                                <li
                                  key={`${flag.code}-${flag.lineNumber ?? 0}-${fIdx}`}
                                  className="flex items-start gap-1.5"
                                >
                                  <span
                                    className={`mt-0.5 shrink-0 rounded px-1 py-0.2 text-[10px] font-semibold uppercase ${
                                      flag.severity === 'high'
                                        ? 'bg-red-100 text-red-800'
                                        : 'bg-amber-200 text-amber-900'
                                    }`}
                                  >
                                    {flag.severity}
                                  </span>
                                  <span>
                                    {flag.message}
                                    {flag.excerpt ? (
                                      <span className="ml-1 font-mono text-[10px] text-slate-700">
                                        [{flag.excerpt}]
                                      </span>
                                    ) : null}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="editor-page-text"
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Page {activeEditorPage.pageNumber} Text (Bangla Unicode &amp; English Editable)
                          </label>
                          <textarea
                            id="editor-page-text"
                            rows={16}
                            value={activeEditorPage.text}
                            onChange={(e) =>
                              handlePageTextChange(
                                activeEditorPage.pageNumber,
                                e.target.value
                              )
                            }
                            placeholder="Edit or enter Bangla Unicode / English text for this page..."
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none"
                          />
                        </div>

                        {(activeEditorPage.extractionMethod !== 'Manual Correction' ||
                          activeEditorPage.uncertain === true ||
                          !activeEditorPage.reviewedBy ||
                          !activeEditorPage.reviewedAt ||
                          activeEditorPage.visualVerificationState !==
                            'directly_compared') && (
                          <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] text-slate-600">
                                {activePageCanProveDirectComparison
                                  ? 'Matching local PDF attached (SHA-256 verified) and this page image is rendered — approving will record Visual Comparison.'
                                  : 'No matching local PDF + SHA-256 + rendered page image in this session — approving now will record NOT visually compared and will NOT unlock candidate verification.'}
                              </span>
                            </div>

                            <div>
                              <label
                                htmlFor="editor-page-review-notes"
                                className="block text-[11px] font-medium text-slate-700"
                              >
                                Optional Page Review Notes
                              </label>
                              <input
                                id="editor-page-review-notes"
                                type="text"
                                maxLength={2000}
                                value={activePageReviewNotes}
                                onChange={(e) => {
                                  if (!activePageAuditKey) return;
                                  const val = e.target.value;
                                  setPageReviewNotesByPage((prev) => ({
                                    ...prev,
                                    [activePageAuditKey]: val,
                                  }));
                                }}
                                placeholder="Optional verification note (e.g., compared against printed Gazette page)"
                                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-900 focus:border-blue-700 focus:outline-none"
                              />
                            </div>

                            {activePageHasHighFlags && (
                              <label className="flex cursor-pointer items-start gap-2 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-900">
                                <input
                                  type="checkbox"
                                  checked={activePageHighFlagChecked}
                                  onChange={(e) => {
                                    if (!activePageAuditKey) return;
                                    const checked = e.target.checked;
                                    setHighFlagCheckedByPage((prev) => ({
                                      ...prev,
                                      [activePageAuditKey]: checked,
                                    }));
                                  }}
                                  className="mt-0.5 h-3.5 w-3.5 rounded border-red-300 text-red-700 focus:ring-red-600"
                                />
                                <span>
                                  {HIGH_FLAG_REVIEW_ATTESTATION} ({activePageHighFlagCount} HIGH flag(s) on this page)
                                </span>
                              </label>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-amber-800">
                                In-memory only: click &ldquo;Save Text Corrections&rdquo; below to persist page approval to Firestore.
                              </span>
                              <button
                                type="button"
                                disabled={
                                  activePageHasHighFlags && !activePageHighFlagChecked
                                }
                                onClick={() =>
                                  handleMarkPageReviewed(activeEditorPage.pageNumber)
                                }
                                className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Approve Page Text (Manual Verification)
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-600">
                    No pages match the selected page filter.
                  </div>
                )
              ) : (
                <div>
                  <label
                    htmlFor="editor-extracted-text"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Extracted Text (Full Document · Bangla Unicode &amp; English Editable)
                  </label>
                  <textarea
                    id="editor-extracted-text"
                    rows={14}
                    value={editorText}
                    onChange={(e) => handleFullTextChange(e.target.value)}
                    placeholder="--- Page 1 ---&#10;CHAPTER IX&#10;108. Extra-allowance for overtime..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50/50 px-3 py-2 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSavingText}
                  onClick={() => void handleSaveEditedText()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {isSavingText ? 'Saving Text...' : 'Save Text Corrections'}
                </button>

                <button
                  type="button"
                  onClick={handleReParseSections}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-Detect Sections
                </button>

                <button
                  type="button"
                  onClick={handleRunNonDestructiveRecalibration}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-900 hover:bg-indigo-100"
                >
                  <ScanText className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-Calibrate Scores (Non-Destructive)
                </button>

                {recalibrationSummary && isFirebaseAuthenticated && (
                  <button
                    type="button"
                    disabled={isSavingMetadataOnly}
                    onClick={() => void handlePersistRecalibratedMetadata()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    {isSavingMetadataOnly
                      ? 'Saving Metadata...'
                      : 'Save Recalibrated Metadata Only'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handlePreviewCandidateSectionsReadOnly}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview Sections (Read-Only)
                </button>

                <button
                  type="button"
                  onClick={handleRunSamplePageDiagnostic}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Begin / Mid / End Diagnostic
                </button>
              </div>

              {pendingCandidateStagePlan && (
                <div
                  role="dialog"
                  aria-label="Confirm Rule Candidate Staging"
                  className="rounded-xl border border-blue-300 bg-blue-50/80 p-4 text-xs text-blue-950 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-navy-900">
                        Confirm Candidate Staging (Admin-Only · Pending Verification)
                      </p>
                      <p className="mt-0.5 text-[11px] text-blue-900">
                        Target Firestore path:{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-navy-900">
                          {pendingCandidateStagePlan.plan.collectionPath}
                        </code>
                      </p>
                    </div>
                  </div>

                  <p className="rounded-lg border border-blue-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-navy-900">
                    {pendingCandidateStagePlan.plan.summaryLine}
                    {pendingCandidateStagePlan.plan.toDeleteIds.length > 0
                      ? ` · ${pendingCandidateStagePlan.plan.toDeleteIds.length} obsolete pending cleanup`
                      : ''}
                  </p>

                  <p className="text-[11px] text-blue-900">
                    Only new, changed, or obsolete <span className="font-semibold">Pending Verification</span> candidates will be written (max 450/batch). Existing <span className="font-semibold">Verified</span> candidates are NEVER overwritten or deleted. Parent document status and <code className="font-mono">labour_sections</code> remain untouched.
                  </p>

                  {pendingCandidateStagePlan.rulesResult.ruleLikeLinesInsideSchedule
                    .length > 0 && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950">
                      <span className="font-semibold">
                        Schedule Containment Alert:
                      </span>{' '}
                      {
                        pendingCandidateStagePlan.rulesResult
                          .ruleLikeLinesInsideSchedule.length
                      }{' '}
                      rule-like lines inside schedule/form/table blocks were kept isolated and NOT parsed as rules. Review them under Schedules / Forms / Tables.
                    </div>
                  )}

                  {pendingCandidateStagePlan.plan.conflicts.length > 0 && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950 space-y-1">
                      <p className="font-semibold">
                        Verified Candidate Conflicts ({pendingCandidateStagePlan.plan.conflicts.length}) — Kept Untouched:
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {pendingCandidateStagePlan.plan.conflicts
                          .slice(0, 10)
                          .map((conf) => (
                            <li key={`stage-conf-${conf.id}`}>{conf.reason}</li>
                          ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isStagingCandidates}
                      onClick={() => void handleConfirmStageCandidates()}
                      className="rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                    >
                      {isStagingCandidates
                        ? 'Staging Candidates...'
                        : 'Confirm Stage Candidates'}
                    </button>
                    <button
                      type="button"
                      disabled={isStagingCandidates}
                      onClick={() => setPendingCandidateStagePlan(null)}
                      className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {recalibrationSummary && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950">
                  <p className="font-semibold">
                    Non-Destructive Calibration Preview ({recalibrationSummary.totalOcrPages} OCR pages · Original text &amp; Pending Verification preserved)
                  </p>
                  <p className="mt-1 tabular-nums text-indigo-900">
                    Average confidence: <span className="font-semibold">{recalibrationSummary.avgBeforeConfidence}%</span> →{' '}
                    <span className="font-semibold">{recalibrationSummary.avgAfterConfidence}%</span> · Flagged uncertain:{' '}
                    <span className="font-semibold">{recalibrationSummary.beforeUncertainCount}</span> →{' '}
                    <span className="font-semibold">{recalibrationSummary.afterUncertainCount}</span> ({recalibrationSummary.changedPagesCount} pages updated).
                  </p>
                </div>
              )}

              {sampleDiagnosticReport && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-navy-900">
                      Representative Page Diagnostic ({sampleDiagnosticReport.totalPages} total pages · Read-Only)
                    </p>
                    <button
                      type="button"
                      onClick={() => setSampleDiagnosticReport(null)}
                      className="text-[11px] font-medium text-slate-500 hover:text-navy-900"
                    >
                      Close Diagnostic
                    </button>
                  </div>
                  <div className="grid gap-2.5 md:grid-cols-2">
                    {sampleDiagnosticReport.samples.map((sample) => (
                      <div
                        key={`${sample.position}-${sample.pageNumber}`}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-navy-900">
                            {sample.position.replace('_', ' ').toUpperCase()} — Page {sample.pageNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditorViewMode('pages');
                              setPageFilterMode('all');
                              setSelectedPageNumber(sample.pageNumber);
                            }}
                            className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                          >
                            Inspect Page
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-600 tabular-nums">
                          {sample.extractionMethod} · Raw: {sample.rawConfidence ?? 'N/A'}% · Stored: {sample.storedCalibratedConfidence ?? 'N/A'}% → Recalibrated: {sample.recalibratedConfidence ?? 'N/A'}%
                        </p>
                        <p className="text-[11px] text-slate-600 tabular-nums">
                          Chars: {sample.charCount} (Bangla: {sample.banglaCharCount}) · High flags: {sample.highFlagCount} · Medium flags: {sample.mediumFlagCount} · Sections: {sample.detectedSectionsCount} ({sample.detectedSubsectionsCount} subsections)
                        </p>
                        {sample.isTruncatedOrEmpty ? (
                          <p className="text-[11px] font-medium text-red-700">
                            No persisted text for this page (blank or truncated past 400,000-character limit).
                          </p>
                        ) : (
                          <p className="line-clamp-2 rounded bg-slate-50 p-1.5 font-mono text-[10px] text-slate-700">
                            {sample.textPreview}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Structured Section Cards */}
            <div
              className={`space-y-3 ${
                editorViewMode === 'pages' && showVisualComparison
                  ? 'lg:col-span-12 border-t border-slate-200 pt-5'
                  : 'lg:col-span-6'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold tracking-wide text-slate-600">
                  Detected &amp; Structured Sections ({detectedDrafts.length})
                </h4>
                <button
                  type="button"
                  onClick={handleAddBlankDetectedSection}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Section Manually
                </button>
              </div>

              {readOnlyRulesPreview !== null && (
                <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-900 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                        READ-ONLY — NOTHING SAVED
                      </span>
                      <p className="text-xs font-semibold text-amber-950">
                        {readOnlyRulesPreview.documentType} Parser Preview ({readOnlyRulesPreview.totalCandidates} candidate{readOnlyRulesPreview.totalCandidates === 1 ? '' : 's'})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReadOnlyRulesPreview(null)}
                      className="text-[11px] font-medium text-slate-600 hover:text-navy-900"
                    >
                      Hide Preview
                    </button>
                  </div>

                  {/* Summary Metrics */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 bg-white p-2">
                      <span className="block text-slate-500">Total Candidates</span>
                      <span className="font-mono text-sm font-bold text-navy-900">
                        {readOnlyRulesPreview.totalCandidates}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2">
                      <span className="block text-slate-500">Schedules / Forms / Tables</span>
                      <span className="font-mono text-sm font-bold text-navy-900">
                        {readOnlyRulesPreview.blocks.length}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        S:{readOnlyRulesPreview.blocks.filter((b) => b.blockType === 'schedule').length}{' '}
                        F:{readOnlyRulesPreview.blocks.filter((b) => b.blockType === 'form').length}{' '}
                        T:{readOnlyRulesPreview.blocks.filter((b) => b.blockType === 'table').length}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2">
                      <span className="block text-slate-500">Unattached Lines</span>
                      <span className="font-mono text-sm font-bold text-navy-900">
                        {readOnlyRulesPreview.unattachedNumberedLines.length}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2">
                      <span className="block text-slate-500">Sequence Issues</span>
                      <span className="font-mono text-xs font-semibold text-amber-900">
                        {readOnlyRulesPreview.sequenceSummary.gaps.length} gap ·{' '}
                        {readOnlyRulesPreview.sequenceSummary.duplicates.length} dup ·{' '}
                        {readOnlyRulesPreview.sequenceSummary.outOfOrder.length} order
                      </span>
                    </div>
                  </div>

                  {/* Per-Chapter Counts */}
                  {readOnlyRulesPreview.chapterCounts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {readOnlyRulesPreview.chapterCounts.map((ch, chIdx) => (
                        <span
                          key={`ro-ch-${chIdx}`}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                        >
                          {ch.chapterNumber}: <strong className="font-mono">{ch.count}</strong>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Sequence Gaps / Duplicates / Warnings */}
                  {readOnlyRulesPreview.warnings.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-white p-2.5 text-[11px] text-amber-950 space-y-1">
                      <p className="font-semibold">
                        Parser &amp; Sequence Diagnostics ({readOnlyRulesPreview.warnings.length})
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {readOnlyRulesPreview.warnings.slice(0, 20).map((w, wIdx) => (
                          <li key={`ro-warn-${wIdx}`}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Preview Section Sub-Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 pb-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setReadOnlyPreviewTab('candidates');
                          setReadOnlyPreviewPage(1);
                        }}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          readOnlyPreviewTab === 'candidates'
                            ? 'bg-navy-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Candidates ({readOnlyRulesPreview.candidates.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReadOnlyPreviewTab('blocks');
                          setReadOnlyPreviewPage(1);
                        }}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          readOnlyPreviewTab === 'blocks'
                            ? 'bg-navy-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Schedules / Forms / Tables ({readOnlyRulesPreview.blocks.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReadOnlyPreviewTab('unattached');
                          setReadOnlyPreviewPage(1);
                        }}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          readOnlyPreviewTab === 'unattached'
                            ? 'bg-navy-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Unattached Lines ({readOnlyRulesPreview.unattachedNumberedLines.length})
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setReadOnlyPreviewShowAll((prev) => !prev);
                        setReadOnlyPreviewPage(1);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {readOnlyPreviewShowAll ? 'Paginate (25/page)' : 'Show All Items'}
                    </button>
                  </div>

                  {/* Tab 1: Candidates */}
                  {readOnlyPreviewTab === 'candidates' && (() => {
                    const items = readOnlyRulesPreview.candidates;
                    const pageSize = 25;
                    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
                    const safePage = Math.min(readOnlyPreviewPage, totalPages);
                    const visible = readOnlyPreviewShowAll
                      ? items
                      : items.slice((safePage - 1) * pageSize, safePage * pageSize);

                    if (items.length === 0) {
                      return (
                        <p className="rounded bg-white p-3 text-xs font-medium text-amber-950">
                          {readOnlyRulesPreview.emptyMessage || '0 candidates: manual review required'}
                        </p>
                      );
                    }

                    return (
                      <div className="space-y-2">
                        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                          {visible.map((cand) => {
                            const liveApproved = computeSourcePagesApproved(
                              cand.sourcePageNumbers,
                              editorPageLookup
                            );
                            const pageLabel =
                              cand.pageStart === cand.pageEnd
                                ? `Page ${cand.pageStart}`
                                : `Pages ${cand.pageStart}–${cand.pageEnd}`;

                            return (
                              <div
                                key={cand.id}
                                className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 uppercase">
                                      {cand.type === 'amendment_instruction' ? 'Amendment' : 'Rule'}
                                    </span>
                                    <span className="font-mono font-semibold text-blue-700">
                                      {cand.ruleLabel}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      (Raw: {cand.ruleNumberRaw} · Norm: {cand.ruleNumberNormalized})
                                    </span>
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                                      {pageLabel}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                        liveApproved
                                          ? 'bg-emerald-100 text-emerald-900'
                                          : 'bg-amber-100 text-amber-900'
                                      }`}
                                    >
                                      {liveApproved ? 'Source Pages Approved' : 'Source Pages Pending'}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                        cand.numberConfidence === 'high'
                                          ? 'bg-emerald-50 text-emerald-800'
                                          : cand.numberConfidence === 'medium'
                                          ? 'bg-amber-50 text-amber-800'
                                          : 'bg-red-100 text-red-800'
                                      }`}
                                    >
                                      No. Conf: {cand.numberConfidence}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditorViewMode('pages');
                                      setPageFilterMode('all');
                                      setSelectedPageNumber(cand.pageStart);
                                    }}
                                    className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    Jump to Page {cand.pageStart}
                                  </button>
                                </div>

                                <p className="text-[11px] text-slate-500">
                                  {cand.chapterNumber}
                                  {cand.chapterTitle && cand.chapterTitle !== cand.chapterNumber
                                    ? ` · ${cand.chapterTitle}`
                                    : ''}
                                  {cand.structureItems.length > 0
                                    ? ` · ${cand.structureItems.length} sub-item(s)`
                                    : ''}
                                  {cand.targetRule ? ` · Target: ${cand.targetRule}` : ''}
                                </p>

                                <p className="font-semibold text-navy-900">{cand.heading}</p>
                                <p className="line-clamp-3 whitespace-pre-wrap text-[11px] text-slate-600">
                                  {cand.text}
                                </p>

                                {cand.warnings.length > 0 && (
                                  <ul className="list-disc pl-4 text-[11px] text-amber-800">
                                    {cand.warnings.map((w, wIdx) => (
                                      <li key={`${cand.id}-w-${wIdx}`}>{w}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {!readOnlyPreviewShowAll && totalPages > 1 && (
                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span>
                              Showing {(safePage - 1) * pageSize + 1}–
                              {Math.min(safePage * pageSize, items.length)} of {items.length} candidates
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={safePage <= 1}
                                onClick={() => setReadOnlyPreviewPage((p) => Math.max(1, p - 1))}
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40"
                              >
                                Prev
                              </button>
                              <span className="font-mono">
                                {safePage} / {totalPages}
                              </span>
                              <button
                                type="button"
                                disabled={safePage >= totalPages}
                                onClick={() =>
                                  setReadOnlyPreviewPage((p) => Math.min(totalPages, p + 1))
                                }
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40"
                              >
                                Next
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Tab 2: Schedules / Forms / Tables */}
                  {readOnlyPreviewTab === 'blocks' && (
                    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                      {readOnlyRulesPreview.ruleLikeLinesInsideSchedule.length > 0 && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs space-y-1.5">
                          <p className="font-semibold text-amber-950">
                            rule-like lines inside schedule ({readOnlyRulesPreview.ruleLikeLinesInsideSchedule.length}) — kept isolated, NOT parsed as rules
                          </p>
                          <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                            {readOnlyRulesPreview.ruleLikeLinesInsideSchedule.map((rl) => (
                              <div
                                key={rl.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-white px-2 py-1 text-[11px]"
                              >
                                <span className="font-mono text-slate-800">
                                  p.{rl.pageNumber} ({rl.blockTitle}): {rl.rawLine}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditorViewMode('pages');
                                    setPageFilterMode('all');
                                    setSelectedPageNumber(rl.pageNumber);
                                  }}
                                  className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Jump to Page {rl.pageNumber}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {readOnlyRulesPreview.blocks.length === 0 ? (
                        <p className="rounded bg-white p-3 text-xs text-slate-600">
                          No schedule, form, or table blocks detected.
                        </p>
                      ) : (
                        readOnlyRulesPreview.blocks.map((blk) => {
                          const liveApproved = computeSourcePagesApproved(
                            blk.sourcePageNumbers,
                            editorPageLookup
                          );
                          const rangeText =
                            blk.pageStart === blk.pageEnd
                              ? `Page ${blk.pageStart}`
                              : `Pages ${blk.pageStart}–${blk.pageEnd}`;
                          return (
                            <div
                              key={blk.id}
                              className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 uppercase">
                                    {blk.blockType}
                                  </span>
                                  <span className="font-semibold text-navy-900">{blk.title}</span>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                                    {rangeText}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      liveApproved
                                        ? 'bg-emerald-100 text-emerald-900'
                                        : 'bg-amber-100 text-amber-900'
                                    }`}
                                  >
                                    {liveApproved ? 'Source Pages Approved' : 'Source Pages Pending'}
                                  </span>
                                  {blk.ruleLikeLines && blk.ruleLikeLines.length > 0 && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                      {blk.ruleLikeLines.length} rule-like lines inside schedule
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditorViewMode('pages');
                                    setPageFilterMode('all');
                                    setSelectedPageNumber(blk.pageStart);
                                  }}
                                  className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Jump to Page {blk.pageStart}
                                </button>
                              </div>
                              {blk.warnings && blk.warnings.length > 0 && (
                                <ul className="list-disc pl-4 text-[11px] text-amber-800">
                                  {blk.warnings.map((w, bwIdx) => (
                                    <li key={`${blk.id}-bw-${bwIdx}`}>{w}</li>
                                  ))}
                                </ul>
                              )}
                              <pre className="line-clamp-4 whitespace-pre-wrap rounded bg-slate-50 p-2 font-mono text-[10px] text-slate-700">
                                {blk.rawText}
                              </pre>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* Tab 3: Unattached Numbered Lines */}
                  {readOnlyPreviewTab === 'unattached' && (
                    <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                      {readOnlyRulesPreview.unattachedNumberedLines.length === 0 ? (
                        <p className="rounded bg-white p-3 text-xs text-slate-600">
                          No unattached numbered lines detected outside rule headings and blocks.
                        </p>
                      ) : (
                        readOnlyRulesPreview.unattachedNumberedLines.map((u) => (
                          <div
                            key={u.id}
                            className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-semibold text-amber-900">
                                  Page {u.pageNumber} · Token: {u.tokenRaw} ({u.tokenNormalized})
                                </span>
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                                  No. Conf: {u.numberConfidence}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditorViewMode('pages');
                                  setPageFilterMode('all');
                                  setSelectedPageNumber(u.pageNumber);
                                }}
                                className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Jump to Page {u.pageNumber}
                              </button>
                            </div>
                            <p className="text-[11px] text-amber-800">{u.reason}</p>
                            <p className="rounded bg-slate-50 p-1.5 font-mono text-[11px] text-slate-700">
                              {u.rawLine}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {readOnlyPreviewSections !== null && (
                <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-900 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                        READ-ONLY — NOTHING SAVED
                      </span>
                      <p className="text-xs font-semibold text-amber-950">
                        Read-Only Candidate Section Preview ({readOnlyPreviewSections.length} detected)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {readOnlyPreviewSections.length > 25 && (
                        <button
                          type="button"
                          onClick={() => {
                            setReadOnlyPreviewShowAll((prev) => !prev);
                            setReadOnlyPreviewPage(1);
                          }}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {readOnlyPreviewShowAll ? 'Paginate (25/page)' : 'Show All'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setReadOnlyPreviewSections(null)}
                        className="text-[11px] font-medium text-slate-600 hover:text-navy-900"
                      >
                        Hide Preview
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-amber-900">
                    Diagnostic preview only. Saving or publishing remains locked until source OCR pages are visually verified and approved.
                  </p>
                  {readOnlyPreviewSections.length === 0 ? (
                    <p className="rounded bg-white p-3 text-xs text-slate-600">
                      No chapter/section headings matched in the currently loaded text. Run Beginning/Middle/End Diagnostic to inspect extracted text or truncation.
                    </p>
                  ) : (() => {
                    const pageSize = 25;
                    const totalPages = Math.max(
                      1,
                      Math.ceil(readOnlyPreviewSections.length / pageSize)
                    );
                    const safePage = Math.min(readOnlyPreviewPage, totalPages);
                    const visibleSections = readOnlyPreviewShowAll
                      ? readOnlyPreviewSections
                      : readOnlyPreviewSections.slice(
                          (safePage - 1) * pageSize,
                          safePage * pageSize
                        );
                    return (
                      <div className="space-y-2">
                        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                          {visibleSections.map((sec) => (
                            <div
                              key={`ro-${sec.id}`}
                              className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono font-semibold text-blue-700">
                                    Page {sec.sourcePage}
                                    {sec.chapterNumber ? ` · ${sec.chapterNumber}` : ''}
                                    {' · '}
                                    {sec.sectionNumber}
                                    {sec.subsections && sec.subsections.length > 0
                                      ? ` (${sec.subsections.length} subsections)`
                                      : ''}
                                  </span>
                                  {sec.isOutOfOrder && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                                      Out of Order
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditorViewMode('pages');
                                    setPageFilterMode('all');
                                    setSelectedPageNumber(sec.sourcePage);
                                  }}
                                  className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Jump to Page {sec.sourcePage}
                                </button>
                              </div>
                              <p className="font-semibold text-navy-900">
                                {sec.sectionTitle}
                              </p>
                              <p className="line-clamp-2 text-[11px] text-slate-600">
                                {sec.contentBangla || sec.contentEnglish}
                              </p>
                            </div>
                          ))}
                        </div>
                        {!readOnlyPreviewShowAll && totalPages > 1 && (
                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span>
                              Showing {(safePage - 1) * pageSize + 1}–
                              {Math.min(
                                safePage * pageSize,
                                readOnlyPreviewSections.length
                              )}{' '}
                              of {readOnlyPreviewSections.length} candidate sections
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={safePage <= 1}
                                onClick={() =>
                                  setReadOnlyPreviewPage((p) => Math.max(1, p - 1))
                                }
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40"
                              >
                                Prev
                              </button>
                              <span className="font-mono">
                                {safePage} / {totalPages}
                              </span>
                              <button
                                type="button"
                                disabled={safePage >= totalPages}
                                onClick={() =>
                                  setReadOnlyPreviewPage((p) =>
                                    Math.min(totalPages, p + 1)
                                  )
                                }
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40"
                              >
                                Next
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {(() => {
                const outOfOrderDrafts = detectedDrafts.filter((d) => d.isOutOfOrder);
                return outOfOrderDrafts.length > 0 ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1.5">
                    <p className="font-semibold">
                      Out-of-Order Section Warning ({outOfOrderDrafts.length} flagged)
                    </p>
                    <p className="text-[11px] text-amber-900">
                      Sections should appear in ascending order. Review or remove flagged cross-reference false detections before saving:
                    </p>
                    <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                      {outOfOrderDrafts.slice(0, 5).map((d) => (
                        <li key={`warn-${d.id}`}>
                          {d.orderWarning ?? `Page ${d.sourcePage}: ${d.sectionNumber}`}
                        </li>
                      ))}
                    </ul>
                    {outOfOrderDrafts.length > 5 && (
                      <p className="text-[11px] font-medium">
                        ...and {outOfOrderDrafts.length - 5} more flagged draft(s).
                      </p>
                    )}
                  </div>
                ) : null;
              })()}

              <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
                {detectedDrafts.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-600">
                    {editorUncertainCount > 0 || editorPendingOcrApprovalCount > 0
                      ? `Sections cannot be staged for saving while ${editorPendingOcrApprovalCount} OCR page(s) remain Pending Verification (${editorUncertainCount} flagged). Use "Preview Sections (Read-Only)" above to inspect parser results safely, or approve pages visually.`
                      : 'No sections detected automatically. Ensure headings use standard Chapter/Section or অধ্যায়/ধারা lines and click "Re-Detect Sections", or click "Add Section Manually".'}
                  </div>
                ) : (
                  detectedDrafts.map((draft) => {
                    const draftCorrupted = hasCorruptedBanglaEncoding(
                      [
                        draft.sectionTitle,
                        draft.contentBangla,
                        draft.contentEnglish,
                      ].join('\n')
                    );
                    const hasDraftWarning = draftCorrupted || Boolean(draft.isOutOfOrder);
                    return (
                    <div
                      key={draft.id}
                      className={`rounded-lg border p-3.5 space-y-2.5 ${
                        hasDraftWarning
                          ? 'border-amber-300 bg-amber-50/40'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-blue-700">
                            Page {draft.sourcePage} · {draft.sectionNumber}
                          </span>
                          {draft.isOutOfOrder && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                              Out of Order
                            </span>
                          )}
                          {draftCorrupted && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                              Encoding Check Needed
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraft(draft.id)}
                          aria-label={`Remove detected ${draft.sectionNumber}`}
                          className="rounded p-1 text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {draft.orderWarning && (
                        <p className="text-[11px] font-medium text-amber-900">
                          {draft.orderWarning}
                        </p>
                      )}

                      <div className="grid gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={draft.chapterNumber}
                          onChange={(e) =>
                            handleUpdateDraftField(
                              draft.id,
                              'chapterNumber',
                              e.target.value
                            )
                          }
                          placeholder="Chapter No."
                          aria-label="Chapter number"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={draft.chapterTitle}
                          onChange={(e) =>
                            handleUpdateDraftField(
                              draft.id,
                              'chapterTitle',
                              e.target.value
                            )
                          }
                          placeholder="Chapter Title"
                          aria-label="Chapter title"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                        />
                      </div>

                      <div className="grid gap-2 sm:grid-cols-4">
                        <input
                          type="text"
                          value={draft.sectionNumber}
                          onChange={(e) =>
                            handleUpdateDraftField(
                              draft.id,
                              'sectionNumber',
                              e.target.value
                            )
                          }
                          placeholder="Section No."
                          aria-label="Section number"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={draft.sectionTitle}
                          onChange={(e) =>
                            handleUpdateDraftField(
                              draft.id,
                              'sectionTitle',
                              e.target.value
                            )
                          }
                          placeholder="Section Title"
                          aria-label="Section title"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                        />
                        <input
                          type="number"
                          min={1}
                          max={2000}
                          value={draft.sourcePage}
                          onChange={(e) =>
                            handleUpdateDraftField(
                              draft.id,
                              'sourcePage',
                              Number(e.target.value) || 1
                            )
                          }
                          placeholder="Page"
                          aria-label="Source page number"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>

                      <textarea
                        rows={2}
                        value={draft.contentEnglish}
                        onChange={(e) =>
                          handleUpdateDraftField(
                            draft.id,
                            'contentEnglish',
                            e.target.value
                          )
                        }
                        placeholder="English statutory text..."
                        aria-label="English statutory text"
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />

                      <textarea
                        rows={2}
                        value={draft.contentBangla}
                        onChange={(e) =>
                          handleUpdateDraftField(
                            draft.id,
                            'contentBangla',
                            e.target.value
                          )
                        }
                        placeholder="বাংলা আইনি পাঠ্য (Bangla Unicode)..."
                        aria-label="Bangla statutory text"
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  );
                  })
                )}
              </div>

              {detectedDrafts.some((d) => d.isOutOfOrder) && (
                <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <input
                    type="checkbox"
                    checked={acknowledgeOutOfOrderSave}
                    onChange={(e) => setAcknowledgeOutOfOrderSave(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400"
                  />
                  <span>
                    I reviewed the out-of-order section warnings above and confirm saving these drafts as Pending Verification.
                  </span>
                </label>
              )}

              <button
                type="button"
                disabled={isSavingSections || detectedDrafts.length === 0}
                onClick={() => void handleSaveDraftSectionsToFirestore()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {isSavingSections
                  ? 'Saving Sections...'
                  : `Save ${detectedDrafts.length} Sections as Pending Verification`}
              </button>
            </div>
          </div>

          {/* Admin-Only Staged Rule & Amendment Candidate Verification Workspace */}
          {(editorDocumentType === 'Rules' ||
            editorDocumentType === 'Amendment' ||
            activeDocument.documentType === 'Rules' ||
            activeDocument.documentType === 'Amendment' ||
            stagedCandidates.length > 0) && (() => {
            const visibleCandidates = stagedCandidates.filter((c) =>
              candidateFilter === 'all' ? true : c.status === candidateFilter
            );
            const selectedCandidate =
              stagedCandidates.find((c) => c.id === selectedCandidateId) ??
              visibleCandidates[0] ??
              null;
            const pendingCount = stagedCandidates.filter(
              (c) => c.status === 'Pending Verification'
            ).length;
            const verifiedCount = stagedCandidates.filter(
              (c) => c.status === 'Verified'
            ).length;
            const selectedEligibility = selectedCandidate
              ? evaluateCandidateVerificationEligibility({
                  candidate: selectedCandidate,
                  pageLookup: editorPageLookup,
                  attestationsChecked: candidateAttestations,
                })
              : null;

            return (
              <div
                data-testid="rule-candidate-verification-panel"
                className="mt-6 border-t border-slate-200 pt-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-navy-900">
                        Staged Rule &amp; Amendment Candidates (Admin-Only · Single-Candidate Verification)
                      </h4>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        /legal_documents/{activeDocument.id}/rule_candidates
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Click &ldquo;Re-Detect Sections&rdquo; above to stage candidates as Pending Verification. Verify one candidate at a time after comparing every source page against the original Gazette. Candidates are never published from here and are isolated from AI Assistant retrieval.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${stagedCandidates.length})` },
                        {
                          id: 'Pending Verification',
                          label: `Pending (${pendingCount})`,
                        },
                        { id: 'Verified', label: `Verified (${verifiedCount})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={`cand-filter-${tab.id}`}
                        type="button"
                        onClick={() => setCandidateFilter(tab.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          candidateFilter === tab.id
                            ? 'border-navy-900 bg-navy-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {candidateError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                    <span>{candidateError}</span>
                  </div>
                )}

                {candidateRevertNotice && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950"
                  >
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>{candidateRevertNotice}</span>
                  </div>
                )}

                {stagingConflicts.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs text-amber-950 space-y-1">
                    <p className="font-semibold">
                      Staging Conflicts ({stagingConflicts.length}) — Existing Verified Candidates Preserved Untouched
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                      {stagingConflicts.map((conf) => (
                        <li key={`panel-conf-${conf.id}`}>{conf.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {isLoadingCandidates ? (
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                    Loading staged candidates from rule_candidates...
                  </div>
                ) : stagedCandidates.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-600">
                    No staged candidates yet for this document. Click &ldquo;Re-Detect Sections&rdquo; above to preview and confirm staging into <code className="font-mono">rule_candidates</code>.
                  </div>
                ) : (
                  <div className="grid gap-5 lg:grid-cols-12">
                    {/* Left: Staged Candidate List (One-by-One selection, NO bulk approve) */}
                    <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1 lg:col-span-5">
                      {visibleCandidates.length === 0 ? (
                        <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-600">
                          No candidates match the &ldquo;{candidateFilter}&rdquo; filter.
                        </p>
                      ) : (
                        visibleCandidates.map((cand) => {
                          const isSelected = selectedCandidate?.id === cand.id;
                          const liveApproved = computeSourcePagesApproved(
                            cand.sourcePageNumbers,
                            editorPageLookup
                          );
                          const rangeText =
                            cand.pageStart === cand.pageEnd
                              ? `p.${cand.pageStart}`
                              : `p.${cand.pageStart}–${cand.pageEnd}`;
                          return (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() => {
                                setSelectedCandidateId(cand.id);
                                setCandidateAttestations([]);
                                setConfirmVerifyCandidateId(null);
                                setCandidateError(null);
                              }}
                              className={`w-full rounded-lg border p-3 text-left text-xs transition-colors space-y-1.5 ${
                                isSelected
                                  ? 'border-blue-700 bg-blue-50/70'
                                  : 'border-slate-200 bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      cand.status === 'Verified'
                                        ? 'bg-indigo-100 text-indigo-800'
                                        : 'bg-amber-100 text-amber-900'
                                    }`}
                                  >
                                    {cand.status}
                                  </span>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                    {cand.type === 'amendment_instruction'
                                      ? 'Instruction Record'
                                      : 'Rule'}
                                  </span>
                                  <span className="font-mono font-semibold text-blue-700">
                                    {cand.ruleNumberNormalized}
                                  </span>
                                </div>
                                <span className="font-mono text-[10px] text-slate-500">
                                  {rangeText}
                                </span>
                              </div>
                              <p className="line-clamp-1 font-semibold text-navy-900">
                                {cand.heading}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                <span
                                  className={`rounded px-1.5 py-0.5 font-semibold ${
                                    liveApproved
                                      ? 'bg-emerald-100 text-emerald-900'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {liveApproved
                                    ? 'Source Pages Approved'
                                    : 'Source Pages Pending'}
                                </span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                                  Conf: {cand.numberConfidence}
                                </span>
                                {cand.warnings.length > 0 && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                                    {cand.warnings.length} warning(s)
                                  </span>
                                )}
                                {cand.revertReason && (
                                  <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-800">
                                    Auto-Reverted
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {/* Right: Single-Candidate Detail & Attestation Verification */}
                    <div className="lg:col-span-7">
                      {selectedCandidate && selectedEligibility ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
                          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                    selectedCandidate.status === 'Verified'
                                      ? 'bg-indigo-100 text-indigo-800'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {selectedCandidate.status}
                                </span>
                                {selectedCandidate.type ===
                                  'amendment_instruction' && (
                                  <span className="rounded bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-900">
                                    Instruction Record Only (Never Applied to Base Rules)
                                  </span>
                                )}
                                <span
                                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                    selectedEligibility.liveSourcePagesApproved
                                      ? 'bg-emerald-100 text-emerald-900'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {selectedEligibility.liveSourcePagesApproved
                                    ? 'Live Source Pages Approved'
                                    : 'Live Source Pages Pending'}
                                </span>
                              </div>
                              <h5 className="text-sm font-bold text-navy-900">
                                {selectedCandidate.heading}
                              </h5>
                              <p className="font-mono text-[11px] text-slate-600">
                                Raw No: {selectedCandidate.ruleNumberRaw} · Norm:{' '}
                                {selectedCandidate.ruleNumberNormalized} · Pages:{' '}
                                {selectedCandidate.pageStart}–{selectedCandidate.pageEnd}{' '}
                                · Confidence: {selectedCandidate.numberConfidence} ·
                                Hash: {selectedCandidate.contentHash.slice(0, 12)}
                              </p>
                            </div>
                          </div>

                          {selectedCandidate.revertReason && (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-900">
                              <p className="font-semibold">
                                Safety Downgrade Applied
                              </p>
                              <p className="mt-0.5 text-[11px]">
                                {selectedCandidate.revertReason}
                              </p>
                            </div>
                          )}

                          {selectedCandidate.warnings.length > 0 && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950 space-y-1">
                              <p className="font-semibold">Parser Warnings</p>
                              <ul className="list-disc pl-4 text-[11px]">
                                {selectedCandidate.warnings.map((w, idx) => (
                                  <li key={`${selectedCandidate.id}-dw-${idx}`}>
                                    {w}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div>
                            <p className="mb-1 text-xs font-semibold text-slate-700">
                              Unmodified Candidate Text (From Extracted Pages)
                            </p>
                            <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800">
                              {selectedCandidate.text}
                            </pre>
                          </div>

                          {/* Source Pages Visual Comparison Checklist */}
                          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-navy-900">
                                Source Pages Required for Verification ({selectedEligibility.sourcePageStatuses.length})
                              </p>
                              {!activeSessionPdfFile && (
                                <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-navy-900 hover:bg-slate-100">
                                  <FileUp className="h-3 w-3 text-blue-700" />
                                  Attach Local PDF (SHA-256)
                                  <input
                                    type="file"
                                    accept=".pdf,application/pdf"
                                    className="sr-only"
                                    onChange={(e) =>
                                      void handleAttachLocalPdfForComparison(
                                        e.target.files?.[0] ?? null
                                      )
                                    }
                                  />
                                </label>
                              )}
                            </div>

                            <div className="space-y-1.5">
                              {selectedEligibility.sourcePageStatuses.map(
                                (ps) => (
                                  <div
                                    key={`cand-src-p-${ps.pageNumber}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                                  >
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-semibold text-navy-900">
                                        Page {ps.pageNumber}
                                      </span>
                                      <span
                                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                          ps.approved
                                            ? 'bg-emerald-100 text-emerald-900'
                                            : 'bg-amber-100 text-amber-900'
                                        }`}
                                      >
                                        {ps.approved
                                          ? 'Manual Correction · Visually Compared · Approved'
                                          : ps.exists &&
                                            ps.extractionMethod === 'Manual Correction' &&
                                            !ps.uncertain
                                          ? 'Manual Correction · NOT Visually Compared'
                                          : ps.exists
                                          ? `${ps.extractionMethod ?? 'Unknown'}${
                                              ps.uncertain ? ' · Uncertain' : ''
                                            }`
                                          : 'Page Missing'}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditorViewMode('pages');
                                        setPageFilterMode('all');
                                        setSelectedPageNumber(ps.pageNumber);
                                        setShowVisualComparison(true);
                                      }}
                                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                                    >
                                      Compare Page {ps.pageNumber} Side-by-Side
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          </div>

                          {/* Verification Attestations & Action */}
                          {selectedCandidate.status === 'Verified' ? (
                            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950 space-y-1">
                              <p className="font-semibold">
                                Candidate Verified (Admin-Only — Not Published)
                              </p>
                              <p className="text-[11px]">
                                Verified by{' '}
                                <span className="font-mono">
                                  {selectedCandidate.verifiedBy || adminUid || 'admin'}
                                </span>
                                {selectedCandidate.verifiedAt
                                  ? ` at ${selectedCandidate.verifiedAt}`
                                  : ''}
                                . If any source page changes or loses Manual Correction status, this candidate automatically reverts to Pending Verification.
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                              <p className="text-xs font-semibold text-navy-900">
                                Required Single-Candidate Verification Attestations (Tick all 4)
                              </p>
                              <div className="space-y-1.5">
                                {REQUIRED_CANDIDATE_ATTESTATIONS.map((att) => {
                                  const checked =
                                    candidateAttestations.includes(att);
                                  return (
                                    <label
                                      key={att}
                                      className="flex cursor-pointer items-start gap-2 text-xs text-slate-700"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) => {
                                          setCandidateAttestations((prev) =>
                                            e.target.checked
                                              ? Array.from(new Set([...prev, att]))
                                              : prev.filter((item) => item !== att)
                                          );
                                          setConfirmVerifyCandidateId(null);
                                        }}
                                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-navy-900 focus:ring-blue-700"
                                      />
                                      <span>{att}</span>
                                    </label>
                                  );
                                })}
                              </div>

                              {selectedEligibility.blockReason && (
                                <p className="rounded bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                                  {selectedEligibility.blockReason}
                                </p>
                              )}

                              {confirmVerifyCandidateId === selectedCandidate.id ? (
                                <div
                                  role="dialog"
                                  aria-label="Confirm Candidate Verification"
                                  className="rounded-lg border border-indigo-300 bg-indigo-50 p-3 text-xs text-indigo-950 space-y-2"
                                >
                                  <p className="font-semibold">
                                    Confirm Marking Candidate &ldquo;{selectedCandidate.ruleNumberNormalized}&rdquo; Verified?
                                  </p>
                                  <p className="text-[11px]">
                                    This binds verification to SHA-256 hashes of source page(s){' '}
                                    {selectedCandidate.sourcePageNumbers.join(', ')}. Status remains Admin-only Verified (never published).
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={isVerifyingCandidate}
                                      onClick={() =>
                                        void handleConfirmVerifyCandidate()
                                      }
                                      className="rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
                                    >
                                      {isVerifyingCandidate
                                        ? 'Verifying...'
                                        : 'Confirm Mark Verified'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isVerifyingCandidate}
                                      onClick={() =>
                                        setConfirmVerifyCandidateId(null)
                                      }
                                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!selectedEligibility.eligible}
                                  onClick={() =>
                                    setConfirmVerifyCandidateId(
                                      selectedCandidate.id
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Mark Candidate Verified
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                          Select a candidate on the left to inspect unmodified text, source pages, warnings, and single-candidate verification checklist.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Stored Statutory Sections & Verification Workflow */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-navy-900">
              Statutory Sections Verification Workflow ({filteredAdminSections.length})
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Only sections marked <span className="font-semibold">Published</span> (with <span className="font-mono">isDemo: false</span>) replace demonstration excerpts in the public Labour Act Browser.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                'all',
                'Pending Verification',
                'Verified',
                'Published',
                'demo',
              ] as const
            ).map((filterVal) => (
              <button
                key={filterVal}
                type="button"
                onClick={() => setSectionFilter(filterVal)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  sectionFilter === filterVal
                    ? 'border-navy-900 bg-navy-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {filterVal === 'all'
                  ? 'All'
                  : filterVal === 'demo'
                  ? 'Demo'
                  : filterVal}
              </button>
            ))}
          </div>
        </div>

        {/* Inline Edit Form for Existing Section */}
        {editingSectionId && (
          <form
            onSubmit={(e) => void handleSaveEditedSavedSection(e)}
            className="mt-5 rounded-xl border border-blue-200 bg-blue-50/40 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-navy-900">
                Edit Stored Legal Section
              </h3>
              <button
                type="button"
                onClick={() => setEditingSectionId(null)}
                className="text-xs font-medium text-slate-600 hover:text-navy-900"
              >
                Cancel
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={editSecForm.actName}
                onChange={(e) =>
                  setEditSecForm((prev) => ({ ...prev, actName: e.target.value }))
                }
                placeholder="Act Name"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={editSecForm.chapterNumber}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    chapterNumber: e.target.value,
                  }))
                }
                placeholder="Chapter Number"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={editSecForm.chapterTitle}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    chapterTitle: e.target.value,
                  }))
                }
                placeholder="Chapter Title"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <input
                type="text"
                value={editSecForm.sectionNumber}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    sectionNumber: e.target.value,
                  }))
                }
                placeholder="Section Number"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={editSecForm.sectionTitle}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    sectionTitle: e.target.value,
                  }))
                }
                placeholder="Section Title"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2"
              />
              <input
                type="number"
                min={1}
                max={2000}
                value={editSecForm.sourcePage}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    sourcePage: Number(e.target.value) || 1,
                  }))
                }
                placeholder="Page"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <textarea
                rows={4}
                value={editSecForm.contentEnglish}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    contentEnglish: e.target.value,
                  }))
                }
                placeholder="English statutory text..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <textarea
                rows={4}
                value={editSecForm.contentBangla}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    contentBangla: e.target.value,
                  }))
                }
                placeholder="বাংলা আইনি পাঠ্য..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={editSecForm.verificationStatus}
                onChange={(e) =>
                  setEditSecForm((prev) => ({
                    ...prev,
                    verificationStatus: e.target.value as LegalVerificationStatus,
                  }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
              >
                <option value="Pending Verification">Pending Verification</option>
                <option value="Verified">Verified (Admin Only)</option>
                <option value="Published">Published (Public Browser)</option>
              </select>

              <button
                type="submit"
                disabled={isUpdatingSection}
                className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {isUpdatingSection ? 'Updating...' : 'Save Section Changes'}
              </button>
            </div>
          </form>
        )}

        {/* Sections List */}
        <div className="mt-5 space-y-2.5">
          {filteredAdminSections.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No statutory sections match this filter.
            </p>
          ) : (
            filteredAdminSections.map((sec) => {
              const verStatus: LegalVerificationStatus =
                sec.verificationStatus ??
                (sec.isDemo ? 'Pending Verification' : 'Verified');
              const isPublished = verStatus === 'Published';
              const isConfirming = confirmDeleteSectionId === sec.id;

              return (
                <div
                  key={sec.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-blue-700">
                        {sec.chapterNumber || sec.chapterId} · {sec.sectionNumber}
                      </span>
                      {sec.sourcePage && (
                        <span className="text-slate-500">
                          Page {sec.sourcePage}
                        </span>
                      )}
                      {sec.isDemo ? (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                          Demo Excerpt
                        </span>
                      ) : (
                        <span
                          className={`rounded px-2 py-0.5 font-semibold ${
                            VERIFICATION_BADGE_STYLES[verStatus]
                          }`}
                        >
                          {verStatus}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-sm font-semibold text-navy-900">
                      {sec.sectionTitle || sec.titleEn || sec.titleBn}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                      {sec.contentBangla || sec.bodyBn || sec.contentEnglish || sec.bodyEn}
                    </p>
                  </div>

                  {!sec.isDemo && isFirebaseAuthenticated && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditingSavedSection(sec)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>

                      {verStatus === 'Pending Verification' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDocError(null);
                            void onSetSectionVerificationStatus(
                              sec.id,
                              'Verified'
                            ).catch((err) => {
                              setDocError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to mark section as Verified.'
                              );
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Verify
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setDocError(null);
                          void onSetSectionVerificationStatus(
                            sec.id,
                            isPublished ? 'Verified' : 'Published'
                          ).catch((err) => {
                            setDocError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to update section publication status.'
                            );
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {isPublished ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            Unpublish
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Publish
                          </>
                        )}
                      </button>

                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSectionId(sec.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteLabourSection(sec.id);
                              setConfirmDeleteSectionId(null);
                            }}
                            className="rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSectionId(null)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Legacy Quick Demonstration Excerpt & Vector Chunks Summary */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-navy-900">
              Firestore Vector Search Preparation (`legal_chunks`)
            </p>
            <p className="mt-1 text-xs tabular-nums text-slate-600">
              {legalChunks.length} chunk documents tracked in `legal_chunks` ready for embedding generation and Firestore vector index configuration.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowLegacyForm((v) => !v)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            {showLegacyForm
              ? 'Hide Demonstration Excerpt Form'
              : 'Add Demonstration Excerpt'}
          </button>
        </div>

        {showLegacyForm && (
          <form
            onSubmit={(e) => void handleDemoSectionSubmit(e)}
            className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2"
          >
            <select
              value={targetChapterId}
              onChange={(e) => setTargetChapterId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.chapterNumber}: {ch.titleEn}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={secNum}
              onChange={(e) => setSecNum(e.target.value)}
              placeholder="e.g., Section 117"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={secTitle}
              onChange={(e) => setSecTitle(e.target.value)}
              placeholder="Section Title"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
            />
            <textarea
              rows={2}
              value={secBody}
              onChange={(e) => setSecBody(e.target.value)}
              placeholder="Demonstration excerpt..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
            />
            {secError && (
              <p className="text-xs font-medium text-red-700 sm:col-span-2">
                {secError}
              </p>
            )}
            <button
              type="submit"
              className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Save Demonstration Excerpt
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
