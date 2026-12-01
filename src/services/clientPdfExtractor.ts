import * as pdfjsLib from 'pdfjs-dist';
import type { ExtractedPdfPage, LegalDocumentType } from '../types/legal';
import {
  analyzePageEncodingQuality,
  parseExtractedLegalPages,
  sanitizeStorageFileName,
  validatePdfUploadMeta,
} from '../utils/legalDocumentParser';
import type { ExtractPdfResponse } from './apiClient';
import { auth } from './firebase';

let clientPdfWorkerConfigured = false;

function ensureClientPdfWorkerConfigured() {
  if (!clientPdfWorkerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf-assets/pdf.worker.min.mjs';
    clientPdfWorkerConfigured = true;
  }
}

async function computeFileSha256Hex(buffer: ArrayBuffer): Promise<string | undefined> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return undefined;
  }
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Browser-side pdfjs-dist extraction fallback used ONLY when the backend
 * /api/admin/documents/extract-pdf route is unreachable due to preview auth-bridge
 * redirects, CORS, or 502/503/504 gateway errors. Still requires verified Firebase Auth.
 */
export async function extractLegalPdfInBrowserFallback(
  file: File,
  actName?: string,
  documentType?: LegalDocumentType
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
  await currentUser.getIdToken();

  const headerSlice = await file.slice(0, 8).text();
  const validation = validatePdfUploadMeta({
    fileName: file.name || 'document.pdf',
    mimeType: file.type,
    sizeBytes: file.size,
    headerAscii: headerSlice,
  });
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  ensureClientPdfWorkerConfigured();

  const arrayBuffer = await file.arrayBuffer();
  const fileSha256 = await computeFileSha256Hex(arrayBuffer);

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    cMapUrl: '/pdf-assets/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdf-assets/standard_fonts/',
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const pageCount = Math.max(1, Math.min(Number(pdfDoc.numPages) || 0, 2000));
    const pages: ExtractedPdfPage[] = [];

    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const rawItems = Array.isArray(content?.items) ? content.items : [];
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of rawItems) {
        if (!item || typeof item !== 'object' || !('str' in item)) {
          continue;
        }
        const textItem = item as {
          str?: unknown;
          hasEOL?: boolean;
          transform?: number[];
        };
        const itemStr = typeof textItem.str === 'string' ? textItem.str : '';
        const yPos =
          Array.isArray(textItem.transform) &&
          typeof textItem.transform[5] === 'number'
            ? Math.round(textItem.transform[5])
            : null;

        if (
          lastY !== null &&
          yPos !== null &&
          Math.abs(yPos - lastY) > 3 &&
          currentLine.trim()
        ) {
          lines.push(currentLine.trimEnd());
          currentLine = '';
        }

        currentLine += itemStr;
        if (textItem.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trimEnd());
          }
          currentLine = '';
        } else if (itemStr && !itemStr.endsWith(' ')) {
          currentLine += ' ';
        }

        if (yPos !== null) {
          lastY = yPos;
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trimEnd());
      }

      const pageText = lines
        .join('\n')
        .replace(/ {2,}/g, ' ')
        .normalize('NFC')
        .trim();
      const pageAnalysis = analyzePageEncodingQuality({
        pageNumber: pageNum,
        text: pageText,
      });

      pages.push({
        pageNumber: pageNum,
        text: pageText,
        extractionMethod: 'Native PDF Text',
        hasCorruptedBangla: pageAnalysis.hasCorruptedBangla,
        hadCorruptedNativeText: pageAnalysis.hasCorruptedBangla,
        needsOcrFallback: pageAnalysis.needsOcrFallback,
        ...(pageAnalysis.reason
          ? { corruptedReason: pageAnalysis.reason }
          : {}),
      });
    }

    const parsed = parseExtractedLegalPages(pages, {
      fallbackTitle: actName?.trim() || undefined,
      documentType,
    });
    const hasText = pages.some((p) => p.text.trim().length > 0);
    const ocrFallbackRequiredPages = pages
      .filter((p) => p.needsOcrFallback)
      .map((p) => p.pageNumber);

    const ocrWarning = !hasText
      ? 'No selectable text layer was detected in this PDF (scanned PDF). Running free Tesseract.js OCR (ben+eng) fallback.'
      : parsed.encodingReport.hasCorruptedBangla
      ? parsed.encodingReport.warningMessage
      : undefined;

    return {
      fileName: sanitizeStorageFileName(file.name || 'document.pdf'),
      fileSizeBytes: file.size,
      fileSha256,
      pageCount,
      actName: parsed.actName,
      ...(documentType ? { documentType } : {}),
      sourceLanguage: parsed.sourceLanguage,
      fullText: parsed.fullText,
      textTruncatedForFirestore: parsed.fullText.length > 400000,
      pages,
      ocrFallbackRequiredPages,
      sections: Array.isArray(parsed.sections) ? parsed.sections : [],
      encodingReport: parsed.encodingReport,
      ...(ocrWarning ? { ocrWarning } : {}),
      extractionOrigin: 'client_fallback',
    };
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

/**
 * Extracts ONLY specific missing page numbers from an attached local PDF
 * without touching or reprocessing existing valid pages.
 */
export async function extractSpecificPagesFromLocalPdf(params: {
  file: File;
  pageNumbers: number[];
}): Promise<ExtractedPdfPage[]> {
  const targetSet = new Set(
    params.pageNumbers.filter((n) => Number.isInteger(n) && n >= 1)
  );
  if (targetSet.size === 0) {
    return [];
  }

  ensureClientPdfWorkerConfigured();
  const arrayBuffer = await params.file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    cMapUrl: '/pdf-assets/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdf-assets/standard_fonts/',
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const totalPages = Math.max(1, Math.min(Number(pdfDoc.numPages) || 0, 2000));
    const orderedTargets = Array.from(targetSet)
      .filter((n) => n <= totalPages)
      .sort((a, b) => a - b);

    const extracted: ExtractedPdfPage[] = [];
    for (const pageNum of orderedTargets) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const rawItems = Array.isArray(content?.items) ? content.items : [];
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of rawItems) {
        if (!item || typeof item !== 'object' || !('str' in item)) {
          continue;
        }
        const textItem = item as {
          str?: unknown;
          hasEOL?: boolean;
          transform?: number[];
        };
        const itemStr = typeof textItem.str === 'string' ? textItem.str : '';
        const yPos =
          Array.isArray(textItem.transform) &&
          typeof textItem.transform[5] === 'number'
            ? Math.round(textItem.transform[5])
            : null;

        if (
          lastY !== null &&
          yPos !== null &&
          Math.abs(yPos - lastY) > 3 &&
          currentLine.trim()
        ) {
          lines.push(currentLine.trimEnd());
          currentLine = '';
        }

        currentLine += itemStr;
        if (textItem.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trimEnd());
          }
          currentLine = '';
        } else if (itemStr && !itemStr.endsWith(' ')) {
          currentLine += ' ';
        }

        if (yPos !== null) {
          lastY = yPos;
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trimEnd());
      }

      const pageText = lines
        .join('\n')
        .replace(/ {2,}/g, ' ')
        .normalize('NFC')
        .trim();
      const pageAnalysis = analyzePageEncodingQuality({
        pageNumber: pageNum,
        text: pageText,
      });

      extracted.push({
        pageNumber: pageNum,
        text: pageText,
        extractionMethod: 'Native PDF Text',
        hasCorruptedBangla: pageAnalysis.hasCorruptedBangla,
        hadCorruptedNativeText: pageAnalysis.hasCorruptedBangla,
        needsOcrFallback: pageAnalysis.needsOcrFallback,
        ...(pageAnalysis.reason
          ? { corruptedReason: pageAnalysis.reason }
          : {}),
      });
    }

    return extracted;
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}
