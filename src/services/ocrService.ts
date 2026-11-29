import * as pdfjsLib from 'pdfjs-dist';
import { createWorker, OEM, PSM, type Page, type Worker } from 'tesseract.js';
import type { OcrProcessingMode, OcrSuspiciousFlag } from '../types/legal';
import {
  analyzePageTextCoverage,
  detectPageTextRegions,
  detectTableStructureFromBinary,
  grayscaleToRgba,
  preprocessGrayscaleForBengaliOcr,
  rgbaToGrayscale,
} from '../utils/imagePreprocessing';
import {
  calibrateOcrPageQuality,
  normalizeOcrParagraphText,
  type OcrWordSample,
} from '../utils/ocrCalibration';

export const DEFAULT_OCR_TARGET_DPI = 375;
export const MIN_OCR_TARGET_DPI = 350;
export const MAX_OCR_TARGET_DPI = 400;
const MAX_CANVAS_DIMENSION = 5200;
const MAX_PREVIEW_WIDTH = 1100;

let workerConfigured = false;

function ensurePdfWorkerConfigured() {
  if (!workerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf-assets/pdf.worker.min.mjs';
    workerConfigured = true;
  }
}

export type OcrStage =
  | 'initializing'
  | 'rendering'
  | 'preprocessing'
  | 'recognizing'
  | 'recognizing_table'
  | 'calibrating';

export interface OcrPageProgress {
  completed: number;
  total: number;
  currentPageNumber: number;
  stage: OcrStage;
  targetDpi?: number;
  ocrMode?: OcrProcessingMode;
  lastConfidence?: number;
  lastRawConfidence?: number;
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  confidence: number;
  rawConfidence: number;
  ocrMode: OcrProcessingMode;
  dpi: number;
  skewAngleDegrees: number;
  tableDetected: boolean;
  suspiciousFlags: OcrSuspiciousFlag[];
  uncertain: boolean;
  uncertainReason?: string;
  completenessWarning?: string;
  textCoverageRatio?: number;
  originalPreviewDataUrl?: string;
  preprocessedPreviewDataUrl?: string;
}

export interface PageVisualComparisonPreview {
  pageNumber: number;
  dpi: number;
  skewAngleDegrees: number;
  tableDetected: boolean;
  originalPreviewDataUrl: string;
  preprocessedPreviewDataUrl: string;
}

export interface RunOcrFallbackParams {
  file: File;
  pageNumbers: number[];
  targetDpi?: number;
  forceMode?: 'auto' | 'ben_first' | 'table_aware';
  nativePageTexts?: Record<number, string>;
  onProgress?: (progress: OcrPageProgress) => void;
  signal?: AbortSignal;
}

function clampTargetDpi(dpi?: number): number {
  if (typeof dpi !== 'number' || !Number.isFinite(dpi)) {
    return DEFAULT_OCR_TARGET_DPI;
  }
  return Math.max(MIN_OCR_TARGET_DPI, Math.min(MAX_OCR_TARGET_DPI, Math.round(dpi)));
}

function computeRenderScaleForDpi(
  baseWidth: number,
  baseHeight: number,
  requestedDpi: number
): { scale: number; effectiveDpi: number } {
  const idealScale = requestedDpi / 72;
  const maxBase = Math.max(baseWidth, baseHeight, 1);
  const maxSafeScale = MAX_CANVAS_DIMENSION / maxBase;
  const scale = Math.max(1.5, Math.min(idealScale, maxSafeScale));
  const effectiveDpi = Math.round(scale * 72);
  return { scale, effectiveDpi };
}

function createScaledPreviewDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxWidth = MAX_PREVIEW_WIDTH,
  quality = 0.82
): string {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  if (srcW <= 0 || srcH <= 0) return '';

  const ratio = srcW > maxWidth ? maxWidth / srcW : 1;
  const dstW = Math.max(1, Math.round(srcW * ratio));
  const dstH = Math.max(1, Math.round(srcH * ratio));

  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = dstW;
  previewCanvas.height = dstH;
  const pCtx = previewCanvas.getContext('2d');
  if (!pCtx) return '';
  pCtx.fillStyle = '#ffffff';
  pCtx.fillRect(0, 0, dstW, dstH);
  pCtx.drawImage(sourceCanvas, 0, 0, dstW, dstH);
  const dataUrl = previewCanvas.toDataURL('image/jpeg', quality);
  previewCanvas.width = 0;
  previewCanvas.height = 0;
  return dataUrl;
}

function extractParagraphTextAndWords(pageData: Page | undefined): {
  text: string;
  words: OcrWordSample[];
  candidateEnglishLines: Array<{
    lineIndex: number;
    text: string;
    confidence: number;
    bbox: { x0: number; y0: number; x1: number; y1: number };
  }>;
} {
  const blocks = Array.isArray(pageData?.blocks) ? pageData.blocks : [];
  if (blocks.length === 0) {
    return {
      text: typeof pageData?.text === 'string' ? pageData.text : '',
      words: [],
      candidateEnglishLines: [],
    };
  }

  const paragraphStrings: string[] = [];
  const words: OcrWordSample[] = [];
  const candidateEnglishLines: Array<{
    lineIndex: number;
    text: string;
    confidence: number;
    bbox: { x0: number; y0: number; x1: number; y1: number };
  }> = [];

  let lineCounter = 0;

  for (const block of blocks) {
    const paragraphs = Array.isArray(block.paragraphs) ? block.paragraphs : [];
    for (const para of paragraphs) {
      const lines = Array.isArray(para.lines) ? para.lines : [];
      const lineStrings: string[] = [];

      for (const line of lines) {
        const lineText = (typeof line.text === 'string' ? line.text : '')
          .replace(/\r?\n/g, ' ')
          .trim();
        if (!lineText) continue;

        const currentLineIndex = lineCounter;
        lineCounter += 1;
        lineStrings.push(lineText);

        const lineWords = Array.isArray(line.words) ? line.words : [];
        for (const w of lineWords) {
          if (typeof w?.text === 'string' && w.text.trim()) {
            words.push({
              text: w.text.trim(),
              confidence: Number.isFinite(w.confidence) ? w.confidence : 0,
              lineIndex: currentLineIndex,
            });
          }
        }

        const lineConf = Number.isFinite(line.confidence) ? line.confidence : 0;
        const bnCharCount = (lineText.match(/[\u0980-\u09FF]/g) ?? []).length;
        const nonSpaceLen = lineText.replace(/\s+/g, '').length;
        const bnRatio = nonSpaceLen > 0 ? bnCharCount / nonSpaceLen : 0;

        // Only consider English fallback on lines where Bengali confidence is weak OR line contains mostly non-Bengali glyphs
        if (
          line.bbox &&
          lineConf < 72 &&
          (bnRatio < 0.35 || /[A-Za-z0-9]{2,}/.test(lineText))
        ) {
          candidateEnglishLines.push({
            lineIndex: currentLineIndex,
            text: lineText,
            confidence: lineConf,
            bbox: line.bbox,
          });
        }
      }

      if (lineStrings.length > 0) {
        paragraphStrings.push(lineStrings.join('\n'));
      }
    }
  }

  return {
    text:
      paragraphStrings.length > 0
        ? paragraphStrings.join('\n\n')
        : typeof pageData?.text === 'string'
        ? pageData.text
        : '',
    words,
    candidateEnglishLines,
  };
}

function cropBinaryRegionToCanvas(
  binaryGray: Uint8Array,
  imgWidth: number,
  imgHeight: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  padding = 12,
  tightTrim = false
): { canvas: HTMLCanvasElement; inkPixelCount: number } {
  let sx0 = Math.max(0, Math.floor(x0));
  let sy0 = Math.max(0, Math.floor(y0));
  let sx1 = Math.min(imgWidth - 1, Math.ceil(x1));
  let sy1 = Math.min(imgHeight - 1, Math.ceil(y1));

  if (tightTrim && sx1 > sx0 + 8 && sy1 > sy0 + 8) {
    let minInkX = sx1;
    let maxInkX = sx0;
    let minInkY = sy1;
    let maxInkY = sy0;
    let found = false;
    for (let y = sy0; y <= sy1; y += 1) {
      const row = y * imgWidth;
      for (let x = sx0; x <= sx1; x += 1) {
        if (binaryGray[row + x] < 128) {
          if (x < minInkX) minInkX = x;
          if (x > maxInkX) maxInkX = x;
          if (y < minInkY) minInkY = y;
          if (y > maxInkY) maxInkY = y;
          found = true;
        }
      }
    }
    if (found) {
      sx0 = minInkX;
      sx1 = maxInkX;
      sy0 = minInkY;
      sy1 = maxInkY;
    }
  }

  const cropW = Math.max(1, sx1 - sx0 + 1);
  const cropH = Math.max(1, sy1 - sy0 + 1);
  const outW = cropW + padding * 2;
  const outH = cropH + padding * 2;

  const rgba = new Uint8ClampedArray(outW * outH * 4);
  rgba.fill(255);

  let inkPixelCount = 0;
  for (let y = 0; y < cropH; y += 1) {
    const srcRow = (sy0 + y) * imgWidth;
    const dstRow = (y + padding) * outW;
    for (let x = 0; x < cropW; x += 1) {
      const val = binaryGray[srcRow + sx0 + x];
      if (val < 128) {
        inkPixelCount += 1;
      }
      const dstIdx = (dstRow + x + padding) * 4;
      rgba[dstIdx] = val;
      rgba[dstIdx + 1] = val;
      rgba[dstIdx + 2] = val;
      rgba[dstIdx + 3] = 255;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.putImageData(new ImageData(rgba, outW, outH), 0, 0);
  }

  return { canvas, inkPixelCount };
}

/**
 * Renders a single PDF page to Original + Preprocessed preview images for visual comparison
 * without requiring a full OCR run.
 */
export async function renderPdfPageVisualComparison(
  file: File,
  pageNumber: number,
  targetDpi = DEFAULT_OCR_TARGET_DPI
): Promise<PageVisualComparisonPreview> {
  ensurePdfWorkerConfigured();
  const requestedDpi = clampTargetDpi(targetDpi);
  const pdfBytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes,
    cMapUrl: '/pdf-assets/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdf-assets/standard_fonts/',
    verbosity: 0,
  });

  const originalCanvas = document.createElement('canvas');
  const prepCanvas = document.createElement('canvas');

  try {
    const pdfDoc = await loadingTask.promise;
    const clampedPage = Math.max(1, Math.min(pdfDoc.numPages, Math.round(pageNumber)));
    const page = await pdfDoc.getPage(clampedPage);
    const baseViewport = page.getViewport({ scale: 1 });
    const { scale, effectiveDpi } = computeRenderScaleForDpi(
      baseViewport.width,
      baseViewport.height,
      requestedDpi
    );
    const viewport = page.getViewport({ scale });

    originalCanvas.width = Math.max(1, Math.floor(viewport.width));
    originalCanvas.height = Math.max(1, Math.floor(viewport.height));
    const origCtx = originalCanvas.getContext('2d', { willReadFrequently: true });
    if (!origCtx) {
      throw new Error('Canvas 2D context unavailable for page preview.');
    }
    origCtx.fillStyle = '#ffffff';
    origCtx.fillRect(0, 0, originalCanvas.width, originalCanvas.height);

    await page.render({
      canvas: originalCanvas,
      viewport,
      background: 'rgb(255, 255, 255)',
    }).promise;
    page.cleanup();

    const originalPreviewDataUrl = createScaledPreviewDataUrl(originalCanvas);

    const imgData = origCtx.getImageData(
      0,
      0,
      originalCanvas.width,
      originalCanvas.height
    );
    const gray = rgbaToGrayscale(imgData.data, imgData.width, imgData.height);
    const preprocessed = preprocessGrayscaleForBengaliOcr(
      gray,
      imgData.width,
      imgData.height
    );
    const tableInfo = detectTableStructureFromBinary(
      preprocessed.binaryGray,
      preprocessed.width,
      preprocessed.height
    );

    prepCanvas.width = preprocessed.width;
    prepCanvas.height = preprocessed.height;
    const prepCtx = prepCanvas.getContext('2d');
    if (prepCtx) {
      const prepRgba = grayscaleToRgba(
        preprocessed.binaryGray,
        preprocessed.width,
        preprocessed.height
      );
      const prepImgData = prepCtx.createImageData(
        preprocessed.width,
        preprocessed.height
      );
      prepImgData.data.set(prepRgba);
      prepCtx.putImageData(prepImgData, 0, 0);
    }
    const preprocessedPreviewDataUrl = createScaledPreviewDataUrl(prepCanvas);

    return {
      pageNumber: clampedPage,
      dpi: effectiveDpi,
      skewAngleDegrees: preprocessed.skewAngleDegrees,
      tableDetected: tableInfo.hasTable,
      originalPreviewDataUrl,
      preprocessedPreviewDataUrl,
    };
  } finally {
    originalCanvas.width = 0;
    originalCanvas.height = 0;
    prepCanvas.width = 0;
    prepCanvas.height = 0;
    await loadingTask.destroy().catch(() => undefined);
  }
}

/**
 * Renders specific PDF pages at 350–400 DPI, applies Bengali-specific image preprocessing
 * (grayscale, contrast stretching, edge-preserving denoising, deskewing, Bradley adaptive thresholding),
 * detects table structures for table-aware cell OCR, and runs Bengali-first Tesseract.js OCR ('ben')
 * with selective English ('eng') line fallback only where needed.
 */
export async function runFreeTesseractOcrOnPdfPages(
  params: RunOcrFallbackParams
): Promise<OcrPageResult[]> {
  const uniquePages = Array.from(
    new Set(
      params.pageNumbers
        .map((n) => Math.round(n))
        .filter((n) => Number.isFinite(n) && n >= 1)
    )
  ).sort((a, b) => a - b);

  if (uniquePages.length === 0) {
    return [];
  }

  ensurePdfWorkerConfigured();
  const requestedDpi = clampTargetDpi(params.targetDpi);

  const pdfBytes = new Uint8Array(await params.file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes,
    cMapUrl: '/pdf-assets/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdf-assets/standard_fonts/',
    verbosity: 0,
  });

  params.onProgress?.({
    completed: 0,
    total: uniquePages.length,
    currentPageNumber: uniquePages[0],
    stage: 'initializing',
    targetDpi: requestedDpi,
  });

  const benWorker = await createWorker('ben', OEM.LSTM_ONLY, {
    workerPath: '/ocr-assets/worker.min.js',
    corePath: '/ocr-assets/core',
    langPath: '/ocr-assets/tessdata',
    workerBlobURL: false,
  });
  let engWorker: Worker | null = null;

  const getEngWorker = async (): Promise<Worker> => {
    if (!engWorker) {
      engWorker = await createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: '/ocr-assets/worker.min.js',
        corePath: '/ocr-assets/core',
        langPath: '/ocr-assets/tessdata',
        workerBlobURL: false,
      });
    }
    return engWorker;
  };

  const results: OcrPageResult[] = [];
  const renderCanvas = document.createElement('canvas');
  const prepCanvas = document.createElement('canvas');

  try {
    const pdfDoc = await loadingTask.promise;

    for (let i = 0; i < uniquePages.length; i += 1) {
      if (params.signal?.aborted) {
        throw new Error('OCR processing was cancelled.');
      }

      const pageNumber = uniquePages[i];
      if (pageNumber < 1 || pageNumber > pdfDoc.numPages) {
        continue;
      }

      const page = await pdfDoc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const { scale, effectiveDpi } = computeRenderScaleForDpi(
        baseViewport.width,
        baseViewport.height,
        requestedDpi
      );

      params.onProgress?.({
        completed: i,
        total: uniquePages.length,
        currentPageNumber: pageNumber,
        stage: 'rendering',
        targetDpi: effectiveDpi,
      });

      const viewport = page.getViewport({ scale });
      renderCanvas.width = Math.max(1, Math.floor(viewport.width));
      renderCanvas.height = Math.max(1, Math.floor(viewport.height));

      const renderCtx = renderCanvas.getContext('2d', { willReadFrequently: true });
      if (!renderCtx) {
        throw new Error('Browser canvas 2D context is unavailable for PDF OCR rendering.');
      }
      renderCtx.fillStyle = '#ffffff';
      renderCtx.fillRect(0, 0, renderCanvas.width, renderCanvas.height);

      await page.render({
        canvas: renderCanvas,
        viewport,
        background: 'rgb(255, 255, 255)',
      }).promise;
      page.cleanup();

      const originalPreviewDataUrl = createScaledPreviewDataUrl(renderCanvas);

      params.onProgress?.({
        completed: i,
        total: uniquePages.length,
        currentPageNumber: pageNumber,
        stage: 'preprocessing',
        targetDpi: effectiveDpi,
      });

      const rawImgData = renderCtx.getImageData(
        0,
        0,
        renderCanvas.width,
        renderCanvas.height
      );
      const gray = rgbaToGrayscale(
        rawImgData.data,
        rawImgData.width,
        rawImgData.height
      );
      const preprocessed = preprocessGrayscaleForBengaliOcr(
        gray,
        rawImgData.width,
        rawImgData.height
      );

      prepCanvas.width = preprocessed.width;
      prepCanvas.height = preprocessed.height;
      const prepCtx = prepCanvas.getContext('2d');
      if (!prepCtx) {
        throw new Error('Preprocessed canvas 2D context unavailable.');
      }
      const prepRgba = grayscaleToRgba(
        preprocessed.binaryGray,
        preprocessed.width,
        preprocessed.height
      );
      const prepImgData = prepCtx.createImageData(
        preprocessed.width,
        preprocessed.height
      );
      prepImgData.data.set(prepRgba);
      prepCtx.putImageData(prepImgData, 0, 0);
      const preprocessedPreviewDataUrl = createScaledPreviewDataUrl(prepCanvas);

      const tableDetection = detectTableStructureFromBinary(
        preprocessed.binaryGray,
        preprocessed.width,
        preprocessed.height
      );

      const useTableAware =
        params.forceMode === 'table_aware'
          ? tableDetection.rowBands.length >= 2 && tableDetection.columns.length >= 2
          : params.forceMode !== 'ben_first' &&
            tableDetection.hasTable &&
            tableDetection.rowBands.length >= 4 &&
            tableDetection.columns.length >= 2;

      let ocrMode: OcrProcessingMode = useTableAware ? 'table_aware' : 'ben_first';
      let recognizedText = '';
      let rawConfidence = 0;
      let wordSamples: OcrWordSample[] = [];

      if (useTableAware) {
        params.onProgress?.({
          completed: i,
          total: uniquePages.length,
          currentPageNumber: pageNumber,
          stage: 'recognizing_table',
          targetDpi: effectiveDpi,
          ocrMode: 'table_aware',
        });

        // Recognize any header prose above the table bounds first if present
        const headerBottom = tableDetection.tableBounds?.yStart ?? 0;
        const headerLines: string[] = [];
        if (headerBottom > Math.round(preprocessed.height * 0.08)) {
          const headerCrop = cropBinaryRegionToCanvas(
            preprocessed.binaryGray,
            preprocessed.width,
            preprocessed.height,
            0,
            0,
            preprocessed.width - 1,
            headerBottom - 4,
            10
          );
          if (headerCrop.inkPixelCount >= 80) {
            await benWorker.setParameters({
              tessedit_pageseg_mode: PSM.AUTO,
              preserve_interword_spaces: '1',
              user_defined_dpi: String(effectiveDpi),
            });
            const headerRec = await benWorker.recognize(
              headerCrop.canvas,
              undefined,
              { text: true, blocks: true }
            );
            const hExtracted = extractParagraphTextAndWords(headerRec?.data);
            if (hExtracted.text.trim()) {
              headerLines.push(normalizeOcrParagraphText(hExtracted.text));
              wordSamples.push(...hExtracted.words);
            }
          }
          headerCrop.canvas.width = 0;
          headerCrop.canvas.height = 0;
        }

        const tableRowsText: string[] = [];
        const cellConfidences: number[] = [];

        for (const band of tableDetection.rowBands) {
          if (params.signal?.aborted) {
            throw new Error('OCR processing was cancelled.');
          }
          const cellTexts: string[] = [];
          const rowHeight = band.yEnd - band.yStart;

          for (let colIdx = 0; colIdx < tableDetection.columns.length; colIdx += 1) {
            const col = tableDetection.columns[colIdx];
            const cellCrop = cropBinaryRegionToCanvas(
              preprocessed.binaryGray,
              preprocessed.width,
              preprocessed.height,
              col.xStart,
              band.yStart,
              col.xEnd,
              band.yEnd,
              28,
              true
            );

            if (cellCrop.inkPixelCount < 10) {
              cellCrop.canvas.width = 0;
              cellCrop.canvas.height = 0;
              cellTexts.push('');
              continue;
            }

            // Narrow serial cells (col 0) benefit from tight-cropped SINGLE_WORD/SINGLE_LINE; wider cells use SINGLE_LINE or SINGLE_BLOCK
            const isLikelySingleLine =
              rowHeight <= Math.round(effectiveDpi * 0.28) || colIdx === 0;
            await benWorker.setParameters({
              tessedit_pageseg_mode:
                colIdx === 0 && cellCrop.canvas.width < Math.round(effectiveDpi * 0.65)
                  ? PSM.SINGLE_WORD
                  : isLikelySingleLine
                  ? PSM.SINGLE_LINE
                  : PSM.SINGLE_BLOCK,
              preserve_interword_spaces: '1',
              user_defined_dpi: String(effectiveDpi),
            });

            let cellRec = await benWorker.recognize(
              cellCrop.canvas,
              undefined,
              { text: true, blocks: true }
            );

            let cellText = (cellRec?.data?.text ?? '')
              .normalize('NFC')
              .replace(/\r?\n+/g, ' ')
              .replace(/\s{2,}/g, ' ')
              .trim();
            let cellConf =
              typeof cellRec?.data?.confidence === 'number' &&
              Number.isFinite(cellRec.data.confidence)
                ? cellRec.data.confidence
                : 0;

            // If a narrow column-0 serial cell yields low confidence or invalid/empty token, retry with SINGLE_LINE
            if (
              colIdx === 0 &&
              (cellConf < 85 || !/^[০-৯0-9]+$/.test(cellText))
            ) {
              await benWorker.setParameters({
                tessedit_pageseg_mode: PSM.SINGLE_LINE,
                preserve_interword_spaces: '1',
                user_defined_dpi: String(effectiveDpi),
              });
              const altRec = await benWorker.recognize(
                cellCrop.canvas,
                undefined,
                { text: true, blocks: true }
              );
              const altText = (altRec?.data?.text ?? '')
                .normalize('NFC')
                .replace(/\r?\n+/g, ' ')
                .replace(/\s{2,}/g, ' ')
                .trim();
              const altConf =
                typeof altRec?.data?.confidence === 'number' &&
                Number.isFinite(altRec.data.confidence)
                  ? altRec.data.confidence
                  : 0;
              if (
                (/^[০-৯0-9]+$/.test(altText) && !/^[০-৯0-9]+$/.test(cellText)) ||
                (altText && altConf > cellConf + 5)
              ) {
                cellRec = altRec;
                cellText = altText;
                cellConf = altConf;
              }
            }

            cellCrop.canvas.width = 0;
            cellCrop.canvas.height = 0;

            cellTexts.push(cellText);

            if (cellText && cellConf > 0) {
              cellConfidences.push(cellConf);
            }
            const cellExtracted = extractParagraphTextAndWords(cellRec?.data);
            wordSamples.push(...cellExtracted.words);
          }

          if (cellTexts.some((t) => t.length > 0)) {
            tableRowsText.push(cellTexts.join(' | ').trim());
          }
        }

        // Recognize footer below table bounds if present
        const footerTop = tableDetection.tableBounds?.yEnd ?? preprocessed.height;
        const footerLines: string[] = [];
        if (preprocessed.height - footerTop > Math.round(preprocessed.height * 0.08)) {
          const footerCrop = cropBinaryRegionToCanvas(
            preprocessed.binaryGray,
            preprocessed.width,
            preprocessed.height,
            0,
            footerTop + 4,
            preprocessed.width - 1,
            preprocessed.height - 1,
            10
          );
          if (footerCrop.inkPixelCount >= 80) {
            await benWorker.setParameters({
              tessedit_pageseg_mode: PSM.AUTO,
              preserve_interword_spaces: '1',
              user_defined_dpi: String(effectiveDpi),
            });
            const footerRec = await benWorker.recognize(
              footerCrop.canvas,
              undefined,
              { text: true, blocks: true }
            );
            const fExtracted = extractParagraphTextAndWords(footerRec?.data);
            if (fExtracted.text.trim()) {
              footerLines.push(normalizeOcrParagraphText(fExtracted.text));
              wordSamples.push(...fExtracted.words);
            }
          }
          footerCrop.canvas.width = 0;
          footerCrop.canvas.height = 0;
        }

        recognizedText = [...headerLines, tableRowsText.join('\n'), ...footerLines]
          .filter(Boolean)
          .join('\n\n');

        rawConfidence =
          cellConfidences.length > 0
            ? Math.round(
                cellConfidences.reduce((sum, v) => sum + v, 0) /
                  cellConfidences.length
              )
            : 0;
      } else {
        params.onProgress?.({
          completed: i,
          total: uniquePages.length,
          currentPageNumber: pageNumber,
          stage: 'recognizing',
          targetDpi: effectiveDpi,
          ocrMode: 'ben_first',
        });

        await benWorker.setParameters({
          tessedit_pageseg_mode: PSM.AUTO,
          preserve_interword_spaces: '1',
          user_defined_dpi: String(effectiveDpi),
        });

        const recognition = await benWorker.recognize(prepCanvas, undefined, {
          text: true,
          blocks: true,
        });

        rawConfidence = Number.isFinite(recognition?.data?.confidence)
          ? Math.max(0, Math.min(100, Math.round(recognition.data.confidence)))
          : 0;

        const extracted = extractParagraphTextAndWords(recognition?.data);
        recognizedText = extracted.text;
        wordSamples = extracted.words;

        // Selective English OCR pass ONLY on candidate low-confidence non-Bengali lines
        const nativeHint = params.nativePageTexts?.[pageNumber] ?? '';
        const nativeHasCleanEnglish = /\b(?:Section|Chapter|Bangladesh|Labour|Act|Gazette|No\.)\b/i.test(
          nativeHint
        );

        if (
          extracted.candidateEnglishLines.length > 0 &&
          (nativeHasCleanEnglish ||
            extracted.candidateEnglishLines.some((c) => c.confidence < 60))
        ) {
          const workerEng = await getEngWorker();
          await workerEng.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_LINE,
            preserve_interword_spaces: '1',
            user_defined_dpi: String(effectiveDpi),
          });

          const textLines = recognizedText.split('\n');
          let engReplacedAny = false;

          for (const candidate of extracted.candidateEnglishLines.slice(0, 12)) {
            const crop = cropBinaryRegionToCanvas(
              preprocessed.binaryGray,
              preprocessed.width,
              preprocessed.height,
              candidate.bbox.x0,
              candidate.bbox.y0,
              candidate.bbox.x1,
              candidate.bbox.y1,
              10
            );
            if (crop.inkPixelCount < 15) {
              crop.canvas.width = 0;
              crop.canvas.height = 0;
              continue;
            }
            const engRec = await workerEng.recognize(crop.canvas, undefined, {
              text: true,
            });
            crop.canvas.width = 0;
            crop.canvas.height = 0;

            const engText = (engRec?.data?.text ?? '')
              .replace(/\r?\n/g, ' ')
              .trim();
            const engConf = Number.isFinite(engRec?.data?.confidence)
              ? engRec.data.confidence
              : 0;

            // Only replace when English OCR is decisively higher confidence and produces real multi-letter English words
            if (
              engText.length >= 3 &&
              /[A-Za-z]{2,}/.test(engText) &&
              engConf >= 80 &&
              engConf >= candidate.confidence + 15
            ) {
              const targetIdx = textLines.findIndex(
                (ln) => ln.trim() === candidate.text.trim()
              );
              if (targetIdx !== -1) {
                textLines[targetIdx] = engText;
                engReplacedAny = true;
              }
            }
          }

          if (engReplacedAny) {
            ocrMode = 'ben_eng';
            recognizedText = textLines.join('\n');
          }
        }
      }

      let initialCoverage = analyzePageTextCoverage(
        preprocessed.binaryGray,
        preprocessed.width,
        preprocessed.height,
        recognizedText,
        { dpi: effectiveDpi }
      );

      if (initialCoverage.hasCoverageGap) {
        // Full page alternative PSM pass (SINGLE_BLOCK) to capture missed paragraphs and edges
        await benWorker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          preserve_interword_spaces: '1',
          user_defined_dpi: String(effectiveDpi),
        });
        const fullBlockRec = await benWorker.recognize(prepCanvas, undefined, {
          text: true,
          blocks: true,
        });
        const fullBlockExtracted = extractParagraphTextAndWords(fullBlockRec?.data);
        if (fullBlockExtracted.text.trim().length > recognizedText.trim().length * 1.05) {
          recognizedText = fullBlockExtracted.text;
          wordSamples = fullBlockExtracted.words;
          const blockConf = Number.isFinite(fullBlockRec?.data?.confidence)
            ? Math.max(0, Math.min(100, Math.round(fullBlockRec.data.confidence)))
            : rawConfidence;
          if (blockConf > rawConfidence) {
            rawConfidence = blockConf;
          }
        }

        const postBlockCoverage = analyzePageTextCoverage(
          preprocessed.binaryGray,
          preprocessed.width,
          preprocessed.height,
          recognizedText,
          { dpi: effectiveDpi }
        );

        // Run targeted 3x3 SPARSE_TEXT recovery ONLY on remaining genuinely deficient zones
        if (postBlockCoverage.hasCoverageGap) {
          const cellW = Math.round(preprocessed.width / 3);
          const cellH = Math.round(preprocessed.height / 3);
          const targetZoneIndices =
            postBlockCoverage.missingZoneIndices.length > 0
              ? postBlockCoverage.missingZoneIndices
              : [6, 7, 8, 2, 5];
          const normalizedFullLower = recognizedText
            .normalize('NFC')
            .replace(/\s+/g, ' ')
            .toLowerCase();
          const retrySnippets: string[] = [];

          for (const zIdx of targetZoneIndices) {
            const r = Math.floor(zIdx / 3);
            const c = zIdx % 3;
            const x0 = c * cellW;
            const y0 = r * cellH;
            const x1 = Math.min(preprocessed.width - 1, (c + 1) * cellW);
            const y1 = Math.min(preprocessed.height - 1, (r + 1) * cellH);
            const zoneCrop = cropBinaryRegionToCanvas(
              preprocessed.binaryGray,
              preprocessed.width,
              preprocessed.height,
              x0,
              y0,
              x1,
              y1,
              16,
              false
            );
            if (zoneCrop.inkPixelCount >= Math.round(80 * (effectiveDpi / 150) * (effectiveDpi / 150))) {
              await benWorker.setParameters({
                tessedit_pageseg_mode: PSM.SPARSE_TEXT,
                preserve_interword_spaces: '1',
                user_defined_dpi: String(effectiveDpi),
              });
              const zRec = await benWorker.recognize(zoneCrop.canvas, undefined, {
                text: true,
              });
              const zText = (zRec?.data?.text ?? '').normalize('NFC').trim();
              const zWords = zText.replace(/\s+/g, ' ').toLowerCase().split(' ').filter((w) => w.length >= 3);
              const overlapCount = zWords.filter((w) => normalizedFullLower.includes(w)).length;
              const overlapRatio = zWords.length > 0 ? overlapCount / zWords.length : 1;
              if (
                zText.length >= 12 &&
                overlapRatio < 0.6 &&
                !normalizedFullLower.includes(zText.replace(/\s+/g, ' ').slice(0, 24).toLowerCase())
              ) {
                retrySnippets.push(zText);
              }
            }
            zoneCrop.canvas.width = 0;
            zoneCrop.canvas.height = 0;
          }

          if (retrySnippets.length > 0) {
            recognizedText = [recognizedText, ...retrySnippets].join('\n\n');
          }
        }
      }

      const finalCoverage = analyzePageTextCoverage(
        preprocessed.binaryGray,
        preprocessed.width,
        preprocessed.height,
        recognizedText,
        { dpi: effectiveDpi }
      );

      params.onProgress?.({
        completed: i,
        total: uniquePages.length,
        currentPageNumber: pageNumber,
        stage: 'calibrating',
        targetDpi: effectiveDpi,
        ocrMode,
      });

      const calibrated = calibrateOcrPageQuality({
        text: recognizedText,
        rawConfidence,
        ocrMode,
        words: wordSamples,
        tableDetected: tableDetection.hasTable,
        tableRowCount: tableDetection.rowBands.length,
        textCoverageRatio: finalCoverage.coverageRatio,
        hasCoverageGap: finalCoverage.hasCoverageGap,
      });

      results.push({
        pageNumber,
        text: calibrated.normalizedText,
        confidence: calibrated.calibratedConfidence,
        rawConfidence: calibrated.rawConfidence,
        ocrMode,
        dpi: effectiveDpi,
        skewAngleDegrees: preprocessed.skewAngleDegrees,
        tableDetected: tableDetection.hasTable,
        suspiciousFlags: calibrated.suspiciousFlags,
        uncertain: calibrated.uncertain,
        uncertainReason: calibrated.uncertainReason,
        completenessWarning: calibrated.completenessWarning,
        textCoverageRatio: calibrated.textCoverageRatio,
        originalPreviewDataUrl,
        preprocessedPreviewDataUrl,
      });

      params.onProgress?.({
        completed: i + 1,
        total: uniquePages.length,
        currentPageNumber: pageNumber,
        stage: 'calibrating',
        targetDpi: effectiveDpi,
        ocrMode,
        lastConfidence: calibrated.calibratedConfidence,
        lastRawConfidence: calibrated.rawConfidence,
      });
    }

    return results;
  } finally {
    renderCanvas.width = 0;
    renderCanvas.height = 0;
    prepCanvas.width = 0;
    prepCanvas.height = 0;
    await benWorker.terminate().catch(() => undefined);
    if (engWorker) {
      await (engWorker as Worker).terminate().catch(() => undefined);
    }
    await loadingTask.destroy().catch(() => undefined);
  }
}
