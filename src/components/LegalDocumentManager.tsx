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
  LegalVerificationStatus,
  OcrProcessingMode,
  PageExtractionMethod,
  PageExtractionSummary,
} from '../types/legal';
import {
  analyzeBanglaEncodingQuality,
  analyzePageEncodingQuality,
  buildFullTextFromPages,
  buildPageExtractionSummaries,
  buildSamplePagesDiagnosticReport,
  detectExtractedTextTruncation,
  detectTextLanguage,
  hasCorruptedBanglaEncoding,
  hasUncertainOcrResults,
  isUncertainOcrPage,
  mergeOcrResultsIntoPages,
  mergePersistedSubcollectionPages,
  parseExtractedLegalPages,
  splitTextIntoPages,
  UNCERTAIN_OCR_CONFIDENCE_THRESHOLD,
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

interface LegalDocumentManagerProps {
  isFirebaseAuthenticated: boolean;
  legalDocuments: LegalDocumentRecord[];
  adminSections: ActSection[];
  chapters: ActChapter[];
  legalChunks: LegalChunkItem[];
  onCreateDocumentRecord: (params: {
    documentId: string;
    actName: string;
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
  }) => Promise<string>;
  onUpdateDocumentRecord: (
    documentId: string,
    updates: {
      actName?: string;
      pageCount?: number;
      extractedText?: string;
      sourceLanguage?: 'en' | 'bn' | 'bilingual';
      detectedSectionCount?: number;
      pageExtractions?: PageExtractionSummary[];
      pages?: ExtractedPdfPage[];
      verificationStatus?: LegalVerificationStatus;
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
}: LegalDocumentManagerProps) {
  // Upload & extraction state
  const [actNameInput, setActNameInput] = useState('Bangladesh Labour Act, 2006');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ocrTargetDpi, setOcrTargetDpi] = useState<number>(DEFAULT_OCR_TARGET_DPI);
  const [uploadStepMessage, setUploadStepMessage] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<OcrPageProgress | null>(null);
  const [isProcessingPdf, setIsProcessingPdf] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docSuccess, setDocSuccess] = useState<string | null>(null);
  const [ocrWarning, setOcrWarning] = useState<string | null>(null);
  const [extractionFallbackNotice, setExtractionFallbackNotice] = useState<
    string | null
  >(null);

  // In-memory session PDF & rendered visual previews (Spark plan: never stored in Firebase Storage)
  const [sessionPdfFiles, setSessionPdfFiles] = useState<Record<string, File>>({});
  const [pageVisualPreviews, setPageVisualPreviews] = useState<
    Record<string, Record<number, CachedPageVisualPreview>>
  >({});
  const [isLoadingPagePreview, setIsLoadingPagePreview] = useState(false);
  const [isReRunningPageOcr, setIsReRunningPageOcr] = useState(false);

  // Active document preview / OCR text editor state
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [editorActName, setEditorActName] = useState('Bangladesh Labour Act, 2006');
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
  const [readOnlyPreviewSections, setReadOnlyPreviewSections] = useState<
    DetectedLegalSection[] | null
  >(null);
  const [recalibrationSummary, setRecalibrationSummary] =
    useState<NonDestructiveRecalibrationResult | null>(null);
  const [sampleDiagnosticReport, setSampleDiagnosticReport] =
    useState<SamplePagesDiagnosticReport | null>(null);
  const [truncationReport, setTruncationReport] =
    useState<TextTruncationReport | null>(null);
  const [isSavingSections, setIsSavingSections] = useState(false);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  // Stored sections filter & inline editor state
  const [sectionFilter, setSectionFilter] = useState<
    'all' | LegalVerificationStatus | 'demo'
  >('all');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editSecForm, setEditSecForm] = useState<LegalSectionSaveInput>({
    actName: 'Bangladesh Labour Act, 2006',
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

  const handleOpenDocumentEditor = async (docRecord: LegalDocumentRecord) => {
    const rawText = docRecord.extractedText || '';
    const pages = splitTextIntoPages(rawText, docRecord.pageExtractions);
    const parsed = parseExtractedLegalPages(pages, docRecord.actName);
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
    setEditorActName(docRecord.actName || 'Bangladesh Labour Act, 2006');
    setEditorText(rawText);
    setEditorPages(pages);
    setSelectedPageNumber(pages[0]?.pageNumber ?? 1);
    setPageFilterMode('all');
    setEditorViewMode('pages');
    setDocError(null);
    setDocSuccess(null);
    setRecalibrationSummary(null);
    setReadOnlyPreviewSections(null);
    setSampleDiagnosticReport(null);
    setTruncationReport(trunc);

    if (!rawText.trim()) {
      setOcrWarning(
        'This document currently has no extracted text. Enter or correct text manually below.'
      );
      setDetectedDrafts([]);
    } else if (parsed.encodingReport.hasCorruptedBangla) {
      setOcrWarning(parsed.encodingReport.warningMessage ?? null);
      setDetectedDrafts([]);
    } else if (uncertain || unapprovedOcrCount > 0) {
      setOcrWarning(
        `${unapprovedOcrCount} OCR page(s) remain Pending Verification (${pages.filter((p) => isUncertainOcrPage(p)).length} flagged/uncertain). Legal sections are held back until every OCR page is visually compared and manually approved.`
      );
      setDetectedDrafts([]);
    } else {
      setOcrWarning(null);
      setDetectedDrafts(Array.isArray(parsed.sections) ? parsed.sections : []);
    }

    if (isFirebaseAuthenticated && onFetchDocumentPages) {
      setIsLoadingSubcollectionPages(true);
      try {
        const subRes = await onFetchDocumentPages(docRecord.id);
        if (subRes.pages.length > 0) {
          const mergedPages = mergePersistedSubcollectionPages(
            pages,
            subRes.pages
          );
          const mergedFullText = buildFullTextFromPages(mergedPages);
          const mergedParsed = parseExtractedLegalPages(
            mergedPages,
            docRecord.actName
          );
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
          } else if (mergedUncertain || mergedUnapprovedOcr > 0) {
            setOcrWarning(
              `${mergedUnapprovedOcr} OCR page(s) remain Pending Verification (${mergedPages.filter((p) => isUncertainOcrPage(p)).length} flagged/uncertain). Legal sections are held back until every OCR page is visually compared and manually approved.`
            );
            setDetectedDrafts([]);
          } else {
            setOcrWarning(null);
            setDetectedDrafts(
              Array.isArray(mergedParsed.sections) ? mergedParsed.sections : []
            );
          }
        }
      } catch (err) {
        console.warn('Subcollection page load notice:', err);
      } finally {
        setIsLoadingSubcollectionPages(false);
      }
    }
  };

  const handlePageTextChange = (pageNumber: number, nextText: string) => {
    setEditorPages((prev) => {
      const updated = prev.map((p) => {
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
        const nextPage: ExtractedPdfPage = {
          ...p,
          text: nextText,
          extractionMethod: 'Manual Correction',
          hasCorruptedBangla: analysis.hasCorruptedBangla,
          needsOcrFallback: analysis.needsOcrFallback,
          corruptedReason: analysis.reason,
          suspiciousFlags: liveFlags,
        };
        nextPage.uncertain = isUncertainOcrPage(nextPage);
        return nextPage;
      });
      setEditorText(buildFullTextFromPages(updated));
      return updated;
    });
  };

  const handleMarkPageReviewed = (pageNumber: number) => {
    const targetPage = editorPages.find((p) => p.pageNumber === pageNumber);
    if (!targetPage) return;
    const flags = detectSuspiciousOcrIssues({
      text: targetPage.text,
      ocrMode: targetPage.ocrMode,
      tableDetected: targetPage.tableDetected,
    });
    const hasHighFlag = flags.some((f) => f.severity === 'high');
    if (hasCorruptedBanglaEncoding(targetPage.text)) {
      setDocError(
        `Page ${pageNumber} still contains corrupted Bijoy/glyph tokens. Correct the text in Bangla Unicode before approving.`
      );
      return;
    }

    setEditorPages((prev) =>
      prev.map((p) => {
        if (p.pageNumber !== pageNumber) return p;
        const analysis = analyzePageEncodingQuality({
          pageNumber,
          text: p.text,
        });
        const reviewed: ExtractedPdfPage = {
          ...p,
          extractionMethod: 'Manual Correction',
          hasCorruptedBangla: analysis.hasCorruptedBangla,
          needsOcrFallback: analysis.needsOcrFallback,
          corruptedReason: analysis.reason,
          suspiciousFlags: flags,
          uncertain: false,
        };
        return reviewed;
      })
    );
    setDocError(null);
    setDocSuccess(
      hasHighFlag
        ? `Page ${pageNumber} marked as Manual Correction (note: ${flags.length} advisory flag(s) remain visible — double-check against original before saving).`
        : `Page ${pageNumber} approved as Manual Correction. Click "Save Text Corrections" to persist to Firestore.`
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

      if (activeDocument?.fileSha256 && activeDocument.fileSha256.trim().length > 0) {
        if (activeDocument.fileSha256.trim().toLowerCase() !== attachedSha256.toLowerCase()) {
          setDocError(
            `SHA-256 hash mismatch: The attached PDF ("${file.name}") does not match Document "${activeDocument.actName}" (${activeDocument.fileName}) original file fingerprint (Expected: ${activeDocument.fileSha256.slice(0, 12)}..., Got: ${attachedSha256.slice(0, 12)}...). Attachment rejected.`
          );
          return;
        }
      }

      setSessionPdfFiles((prev) => ({ ...prev, [activeDocId]: file }));
      setShowVisualComparison(true);
      setDocSuccess(
        `Attached matching PDF "${file.name}" (SHA-256: ${attachedSha256.slice(0, 12)}...) for side-by-side visual comparison and page re-OCR.`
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

      setEditorPages((prev) => {
        const updated = mergeOcrResultsIntoPages(prev, [res]);
        setEditorText(buildFullTextFromPages(updated));
        return updated;
      });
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
    const updated = nextRaw.map((p) => {
      const prev = prevByPage.get(p.pageNumber);
      const changed = prev ? prev.text.trim() !== p.text.trim() : true;
      const method: PageExtractionMethod = changed
        ? 'Manual Correction'
        : prev?.extractionMethod ?? 'Native PDF Text';
      const nextPage: ExtractedPdfPage = {
        ...p,
        extractionMethod: method,
        ocrConfidence: prev?.ocrConfidence,
        rawOcrConfidence: prev?.rawOcrConfidence,
        ocrMode: prev?.ocrMode,
        dpi: prev?.dpi,
        hadCorruptedNativeText:
          prev?.hadCorruptedNativeText ?? p.hadCorruptedNativeText,
      };
      nextPage.uncertain = isUncertainOcrPage(nextPage);
      return nextPage;
    });
    setEditorPages(updated);
  };

  const handleUploadAndExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocError(null);
    setDocSuccess(null);
    setOcrWarning(null);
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

    const trimmedActName = actNameInput.trim() || 'Bangladesh Labour Act, 2006';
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
        extracted = await extractLegalPdfOnServer(selectedFile, trimmedActName);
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
            trimmedActName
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

      const safeActName =
        typeof extracted.actName === 'string' && extracted.actName.trim()
          ? extracted.actName
          : trimmedActName;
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

      const finalFullText = buildFullTextFromPages(finalPages);
      const parsedAfterOcr = parseExtractedLegalPages(finalPages, safeActName);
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
      await onCreateDocumentRecord({
        documentId: docId,
        actName: safeActName,
        fileName: extracted.fileName || selectedFile.name,
        fileSizeBytes: extracted.fileSizeBytes || selectedFile.size,
        fileSha256: extracted.fileSha256,
        pageCount: safePageCount,
        extractedText: finalFullText,
        sourceLanguage: parsedAfterOcr.sourceLanguage || extracted.sourceLanguage || 'en',
        detectedSectionCount: initialDrafts.length,
        pageExtractions: pageSummaries,
        pages: finalPages,
        verificationStatus: 'Pending Verification',
      });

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
      setEditorText(finalFullText);
      setEditorPages(finalPages);
      setSelectedPageNumber(finalPages[0]?.pageNumber ?? 1);
      setPageFilterMode(ocrRanCount > 0 ? 'ocr' : 'all');
      setEditorViewMode('pages');
      setShowVisualComparison(true);
      setDetectedDrafts(initialDrafts);
      setRecalibrationSummary(null);
      setReadOnlyPreviewSections(null);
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
      setDocSuccess(
        `Processed "${extracted.fileName || selectedFile.name}" (${safePageCount} pages · ${ocrRanCount} OCR page(s) at ${ocrTargetDpi} DPI · ${usedBrowserFallback ? 'browser fallback' : 'server'} extraction · status: Pending Verification). All pages saved individually in Firestore subcollection.`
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

  const handleSaveEditedText = async () => {
    if (!activeDocId) return;
    setDocError(null);
    setDocSuccess(null);
    setIsSavingText(true);
    try {
      const pages =
        editorPages.length > 0 ? editorPages : splitTextIntoPages(editorText);
      const syncedFullText = buildFullTextFromPages(pages);
      const parsed = parseExtractedLegalPages(pages, editorActName);
      const uncertain = hasUncertainOcrResults(pages);
      const pendingOcrApproval = pages.some((p) => p.extractionMethod === 'OCR');
      const holdSections = uncertain || pendingOcrApproval;
      const pageSummaries = buildPageExtractionSummaries(pages);

      await onUpdateDocumentRecord(activeDocId, {
        actName: editorActName.trim() || parsed.actName,
        pageCount: Math.max(1, pages.length),
        extractedText: syncedFullText,
        sourceLanguage: detectTextLanguage(syncedFullText),
        detectedSectionCount: holdSections ? 0 : parsed.sections.length,
        pageExtractions: pageSummaries,
        pages,
        verificationStatus: 'Pending Verification',
      });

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
        setOcrWarning(
          `Saved text edits (Pending Verification). ${pages.filter((p) => p.extractionMethod === 'OCR' || isUncertainOcrPage(p)).length} OCR/flagged page(s) still require visual comparison and manual approval before detecting sections.${
            trunc.isTruncated && trunc.warningMessage ? ` ${trunc.warningMessage}` : ''
          }`
        );
      } else {
        setDetectedDrafts(parsed.sections);
        setOcrWarning(trunc.isTruncated ? trunc.warningMessage ?? null : null);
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
      setSampleDiagnosticReport(
        buildSamplePagesDiagnosticReport(result.pages, editorActName)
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
    const parsed = parseExtractedLegalPages(pages, editorActName);
    setReadOnlyPreviewSections(parsed.sections);
    setDocError(null);
    setDocSuccess(
      `Read-only preview detected ${parsed.sections.length} candidate section(s) across extracted text (Not saved or published — all OCR pages remain Pending Verification).`
    );
  };

  const handleRunSamplePageDiagnostic = () => {
    const pages =
      editorPages.length > 0 ? editorPages : splitTextIntoPages(editorText);
    const report = buildSamplePagesDiagnosticReport(pages, editorActName);
    setSampleDiagnosticReport(report);
    setTruncationReport(report.truncationReport);
    setDocError(null);
  };

  const handleReParseSections = () => {
    const pages =
      editorPages.length > 0 ? editorPages : splitTextIntoPages(editorText);
    const parsed = parseExtractedLegalPages(pages, editorActName);
    const uncertain = hasUncertainOcrResults(pages);
    const pendingOcrCount = pages.filter(
      (p) => p.extractionMethod === 'OCR'
    ).length;

    if (uncertain || pendingOcrCount > 0) {
      setDetectedDrafts([]);
      setReadOnlyPreviewSections(parsed.sections);
      setOcrWarning(
        `Cannot stage sections for saving while ${pendingOcrCount} OCR page(s) remain Pending Verification or ${pages.filter((p) => isUncertainOcrPage(p)).length} page(s) are flagged. Use the Read-Only Candidate Preview below to inspect parser output without modifying records.`
      );
      return;
    }

    setDetectedDrafts(parsed.sections);
    setReadOnlyPreviewSections(null);
    setOcrWarning(null);
    setDocError(null);
    setDocSuccess(
      `Detected ${parsed.sections.length} candidate sections from the manually reviewed text. Verify fields below before saving as Pending Verification.`
    );
  };

  const handleAddBlankDetectedSection = () => {
    setDetectedDrafts((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        actName: editorActName.trim() || 'Bangladesh Labour Act, 2006',
        chapterNumber: 'Chapter I',
        chapterTitle: 'Preliminary',
        sectionNumber: 'Section 1',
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

    const payload: LegalSectionSaveInput[] = [];
    for (const draft of detectedDrafts) {
      const check = validateLegalSectionSaveInput({
        actName: draft.actName,
        chapterNumber: draft.chapterNumber,
        chapterTitle: draft.chapterTitle,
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
      actName: sec.actName || 'Bangladesh Labour Act, 2006',
      chapterNumber: sec.chapterNumber || 'Chapter I',
      chapterTitle: sec.chapterTitle || '',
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
      await onUpdateLabourSection(editingSectionId, editSecForm);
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
            Upload official Bangladesh Labour Act PDFs (Bangla Unicode, legacy Bijoy/SutonnyMJ, or English, max 15 MB). Server extraction uses <span className="font-mono">pdfjs-dist</span>; pages with corrupted Bijoy text or scanned images automatically run high-DPI (350–400 DPI) Bengali-first &amp; table-aware Tesseract.js OCR with confidence calibration and visual comparison. All extracted pages remain <span className="font-semibold">Pending Verification</span> until manually approved.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="legal-doc-act-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Act / Statute Name
              </label>
              <input
                id="legal-doc-act-name"
                type="text"
                value={actNameInput}
                onChange={(e) => setActNameInput(e.target.value)}
                placeholder="e.g., Bangladesh Labour Act, 2006"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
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
                onChange={(e) =>
                  setSelectedFile(e.target.files?.[0] ?? null)
                }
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
              <p className="text-xs font-medium text-blue-700">
                Extracted Text Review &amp; OCR Error Correction
              </p>
              <h3 className="mt-1 text-lg font-semibold text-navy-900">
                {activeDocument.actName} ({activeDocument.fileName})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveDocId(null)}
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
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="editor-act-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Act Name
                  </label>
                  <input
                    id="editor-act-name"
                    type="text"
                    value={editorActName}
                    onChange={(e) => setEditorActName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-900">
                    Pending Manual Approval:{' '}
                    <span className="font-semibold tabular-nums">
                      {editorPendingOcrApprovalCount}
                    </span>{' '}
                    OCR page(s) · Flagged:{' '}
                    <span className="font-semibold tabular-nums">
                      {editorUncertainCount}
                    </span>
                  </div>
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
                        ? 'Hide Visual Comparison'
                        : 'Show Visual Comparison'}
                    </button>
                  )}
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
                      </div>
                    </div>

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

                        {activeEditorPage.extractionMethod === 'OCR' && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500">
                              High raw OCR confidence does not guarantee legal accuracy. Compare against the original page before approving.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleMarkPageReviewed(activeEditorPage.pageNumber)
                              }
                              className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              Approve Page Text (Manual Verification)
                            </button>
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

              {readOnlyPreviewSections !== null && detectedDrafts.length === 0 && (
                <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-amber-950">
                      Read-Only Candidate Section Preview ({readOnlyPreviewSections.length} detected · Not Saved or Published)
                    </p>
                    <button
                      type="button"
                      onClick={() => setReadOnlyPreviewSections(null)}
                      className="text-[11px] font-medium text-slate-600 hover:text-navy-900"
                    >
                      Hide Preview
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-900">
                    Diagnostic preview only. Saving or publishing remains locked until source OCR pages are visually verified and approved.
                  </p>
                  {readOnlyPreviewSections.length === 0 ? (
                    <p className="rounded bg-white p-3 text-xs text-slate-600">
                      No chapter/section headings matched in the currently loaded text. Run Beginning/Middle/End Diagnostic to inspect extracted text or truncation.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {readOnlyPreviewSections.slice(0, 60).map((sec) => (
                        <div
                          key={`ro-${sec.id}`}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-blue-700">
                              Page {sec.sourcePage} · {sec.chapterNumber} · {sec.sectionNumber}
                              {sec.subsections && sec.subsections.length > 0
                                ? ` (${sec.subsections.length} subsections)`
                                : ''}
                            </span>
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
                      {readOnlyPreviewSections.length > 60 && (
                        <p className="text-[11px] text-slate-600">
                          Showing first 60 of {readOnlyPreviewSections.length} detected candidate sections.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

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
                    return (
                    <div
                      key={draft.id}
                      className={`rounded-lg border p-3.5 space-y-2.5 ${
                        draftCorrupted
                          ? 'border-amber-300 bg-amber-50/40'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-blue-700">
                            Page {draft.sourcePage} · {draft.sectionNumber}
                          </span>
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
