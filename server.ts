import crypto from 'crypto';
import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  DEMO_CHAPTERS,
  LEGAL_DISCLAIMER_BN,
  LEGAL_DISCLAIMER_EN,
} from './src/data/demoData.ts';
import {
  analyzePageEncodingQuality,
  isValidLegalDocumentType,
  MAX_LEGAL_PDF_BYTES,
  parseExtractedLegalPages,
  sanitizeStorageFileName,
  validatePdfUploadMeta,
} from './src/utils/legalDocumentParser.ts';
import {
  buildPublishedOnlyRunQueryPayload,
  isRecordEligibleForWorkerRag,
  retrieveVerifiedLegalContextFromFirestore,
  type FirestoreRestDocument,
  type FirestoreRunQueryRow,
  type LegalRetrievalResult,
} from './src/utils/firestoreRagRetrieval.ts';
import {
  rankLegalContextItems,
  type RagCandidateItem,
} from './src/utils/legalRag.ts';
import {
  buildComplaintGenerationPrompt,
  buildComplaintRagQuery,
  formatLetterDate,
  getComplaintDisclaimer,
  parseComplaintGeminiOutput,
  validateComplaintServerPayload,
} from './src/utils/complaintGenerator.ts';
import {
  verifyAndSanitizeAssistantResponse,
  type RawAssistantStage2,
} from './src/utils/citationVerification.ts';
import type { ExtractedPdfPage, Language } from './src/types/legal.ts';
import {
  classifyGeminiError,
  executeGeminiWithQuotaFallback,
  FALLBACK_GEMINI_MODEL,
  FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
  GeminiExecutionError,
  type GeminiFallbackDiagnostics,
    PRIMARY_GEMINI_MODEL,
  SECOND_GEMINI_MODEL,
} from './src/utils/geminiReliability.ts';
import {
  COMPLAINT_CONCURRENT_REQUEST_MESSAGE,
  COMPLAINT_IN_FLIGHT_TTL_MS,
  COMPLAINT_MAX_OUTPUT_TOKENS,
  COMPLAINT_ROUTE_MAX_DURATION_SEC,
  COMPLAINT_SERVER_TIMEOUT_MS,
  ComplaintTimeoutError,
  executeComplaintWithFallbackAndBudget,
  getComplaintThinkingLevelName,
  sanitizeGeminiDiagnosticError,
  toComplaintFriendlyError,
  type ComplaintFallbackDiagnostics,
} from './src/utils/complaintReliability.ts';
import {
  ASSISTANT_IDLE_TIMEOUT_MS,
  ASSISTANT_MAX_OUTPUT_TOKENS,
  ASSISTANT_STREAM_TIMEOUT_MS,
  ASSISTANT_TOTAL_TIMEOUT_MS,
  TtlCache,
  buildAssistantCacheKey,
  buildAssistantStreamingSystemPrompt,
  buildDefaultLazyGuidanceDetails,
  buildPartialStreamingResponse,
  detectExplicitEnglishRequest,
  executeAssistantStreamWithTimeoutAndFallback,
  getAssistantThinkingConfig,
  parseAssistantStreamText,
  resolveAssistantResponseLanguage,
  type AssistantMoreGuidanceDetails,
} from './src/utils/assistantStreaming.ts';
import { normalizeSectionKey } from './src/utils/legalRag.ts';
import { sanitizeFreeTextUnverifiedCitations } from './src/utils/citationVerification.ts';

const activeAssistantQueries = new Map<string, number>();
const ASSISTANT_IN_FLIGHT_TTL_MS = 45_000;
const assistantResponseCache = new TtlCache<Record<string, unknown>>(5 * 60_000, 120);
const assistantDetailsCache = new TtlCache<AssistantMoreGuidanceDetails>(10 * 60_000, 120);
const publishedCorpusCache = new TtlCache<{
  candidates: RagCandidateItem[];
  stats: {
    publishedSectionsCount: number;
    verifiedChunksCount: number;
    rejectedChunksCount: number;
    pagesFetched: number;
  };
}>(60_000, 2);
const activeComplaintQueries = new Map<string, number>();

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = fs.existsSync(path.resolve(__dirname, 'package.json'))
  ? __dirname
  : path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const possiblePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const configPath of possiblePaths) {
    if (fs.existsSync(configPath)) {
      try {
        const raw = fs.readFileSync(configPath, 'utf-8');
        return JSON.parse(raw) as FirebaseAppletConfig;
      } catch (err) {
        console.warn('Failed parsing firebase-applet-config.json:', err);
      }
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || 'bangladesh-legal-ai',
    firestoreDatabaseId:
      process.env.FIRESTORE_DATABASE_ID ||
      'ai-studio-bangladeshlegala-7bd2e0ae-9997-4734-bc6b-59458e091b04',
  };
}

const firebaseConfig = loadFirebaseConfig();
const firestoreDatabaseId: string =
  firebaseConfig.firestoreDatabaseId?.trim() ||
  process.env.FIRESTORE_DATABASE_ID ||
  'ai-studio-bangladeshlegala-7bd2e0ae-9997-4734-bc6b-59458e091b04';

// Initialize Firebase Admin SDK safely
let adminApp;
try {
  adminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId || 'bangladesh-legal-ai' });
} catch (err) {
  console.warn('Firebase Admin initialization fallback:', err);
  adminApp = getApps()[0] || initializeApp({ projectId: 'bangladesh-legal-ai' });
}
const adminAuth = getAuth(adminApp);

const BOOTSTRAPPED_ADMIN_EMAIL = 'ss6170025@gmail.com';

async function resolveVerifiedRoleFromFirestore(
  uid: string,
  email: string | undefined,
  emailVerified: boolean,
  idToken: string
): Promise<'user' | 'admin'> {
  if (!emailVerified) {
    return 'user';
  }

  if (email?.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return 'admin';
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/users/${encodeURIComponent(uid)}`;

  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (resp.ok) {
      const docJson = (await resp.json()) as {
        fields?: { role?: { stringValue?: string } };
      };
      if (docJson.fields?.role?.stringValue === 'admin') {
        return 'admin';
      }
    }
  } catch (err) {
    console.warn('Firestore role lookup fallback check:', err);
  }

  return 'user';
}

async function fetchRelevantLegalContext(
  idToken: string,
  question: string
): Promise<LegalRetrievalResult> {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;

  const cachedCorpus = publishedCorpusCache.get('published_corpus');
  const result = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl,
    idToken,
    question,
    maxResults: 5,
    ...(cachedCorpus
      ? {
          preloadedCandidates: cachedCorpus.candidates,
          preloadedStats: cachedCorpus.stats,
        }
      : {}),
  });

  if (
    !cachedCorpus &&
    result.retrievalErrors.length === 0 &&
    Array.isArray(result.allPublishedCandidates)
  ) {
    publishedCorpusCache.set('published_corpus', {
      candidates: result.allPublishedCandidates,
      stats: result.stats,
    });
  }

  return result;
}

function isTrustedOrigin(origin: string): boolean {
  if (!origin) return false;
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && origin === appUrl) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.vercel.app')
    );
  } catch {
    return false;
  }
}

export const app = express();

  // Vercel serverless proxy path normalization:
  // When Vercel rewrites /api/* to /api, x-matched-path preserves the original URL pathname.
  app.use((req, _res, next) => {
    const matchedPath = req.headers['x-matched-path'];
    if (typeof matchedPath === 'string' && matchedPath.startsWith('/api')) {
      const originalQuery = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
      req.url = matchedPath + originalQuery;
    }
    next();
  });

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && isTrustedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_LEGAL_PDF_BYTES,
      files: 1,
    },
  });

  async function requireAdminMiddleware(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Administrator authentication is required.',
      });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    try {
      const decodedToken = await adminAuth.verifyIdToken(idToken);
      if (!decodedToken.email_verified) {
        res.status(403).json({
          error:
            'Please verify your email address before uploading or extracting legal documents.',
        });
        return;
      }

      const verifiedRole = await resolveVerifiedRoleFromFirestore(
        decodedToken.uid,
        decodedToken.email,
        Boolean(decodedToken.email_verified),
        idToken
      );

      if (verifiedRole !== 'admin') {
        res.status(403).json({
          error:
            'Access denied: Only verified Administrators can extract or manage legal PDF documents.',
        });
        return;
      }

      next();
    } catch {
      res.status(401).json({
        error: 'Invalid or expired Firebase authentication token.',
      });
    }
  }

  // Serve local free Tesseract.js OCR language data, worker, core WASM, and PDF.js assets
  app.get('/ocr-assets/tessdata/ben.traineddata.gz', (_req, res) => {
    res.sendFile(
      path.resolve(
        projectRoot,
        'node_modules/@tesseract.js-data/ben/4.0.0_best_int/ben.traineddata.gz'
      )
    );
  });
  app.get('/ocr-assets/tessdata/eng.traineddata.gz', (_req, res) => {
    res.sendFile(
      path.resolve(
        projectRoot,
        'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
      )
    );
  });
  app.get('/ocr-assets/worker.min.js', (_req, res) => {
    res.sendFile(
      path.resolve(projectRoot, 'node_modules/tesseract.js/dist/worker.min.js')
    );
  });
  app.use(
    '/ocr-assets/core',
    express.static(path.resolve(projectRoot, 'node_modules/tesseract.js-core'))
  );
  app.get('/pdf-assets/pdf.worker.min.mjs', (_req, res) => {
    res.sendFile(
      path.resolve(projectRoot, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs')
    );
  });
  app.use(
    '/pdf-assets/cmaps',
    express.static(path.resolve(projectRoot, 'node_modules/pdfjs-dist/cmaps'))
  );
  app.use(
    '/pdf-assets/standard_fonts',
    express.static(
      path.resolve(projectRoot, 'node_modules/pdfjs-dist/standard_fonts')
    )
  );

  app.get(['/api/health', '/health'], (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      firebaseProjectId: firebaseConfig.projectId,
      firebaseAuthVerified: true,
      runtime: process.version,
      pdfExtractorReady: true,
      maxPdfBytes: MAX_LEGAL_PDF_BYTES,
    });
  });

  app.post(
    ['/api/admin/documents/extract-pdf', '/admin/documents/extract-pdf'],
    requireAdminMiddleware,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          const message =
            err instanceof multer.MulterError &&
            err.code === 'LIMIT_FILE_SIZE'
              ? 'PDF file exceeds the 15 MB maximum upload limit.'
              : err instanceof Error
              ? err.message
              : 'Invalid PDF upload request.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      const uploadedFile = req.file;
      if (
        !uploadedFile ||
        !Buffer.isBuffer(uploadedFile.buffer) ||
        uploadedFile.buffer.length === 0
      ) {
        res.status(400).json({ error: 'Please attach a valid non-empty PDF file to extract.' });
        return;
      }

      const headerAscii = uploadedFile.buffer.subarray(0, 8).toString('ascii');
      const validation = validatePdfUploadMeta({
        fileName: uploadedFile.originalname || 'document.pdf',
        mimeType: uploadedFile.mimetype,
        sizeBytes: uploadedFile.size || uploadedFile.buffer.length,
        headerAscii,
      });

      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const requestedActName =
        typeof req.body?.actName === 'string'
          ? req.body.actName.trim().slice(0, 200)
          : undefined;
      const requestedDocumentType = isValidLegalDocumentType(
        req.body?.documentType
      )
        ? req.body.documentType
        : undefined;

      const cMapDir = path.resolve(projectRoot, 'node_modules/pdfjs-dist/cmaps');
      const standardFontsDir = path.resolve(
        projectRoot,
        'node_modules/pdfjs-dist/standard_fonts'
      );
      const cMapUrl = fs.existsSync(cMapDir)
        ? pathToFileURL(cMapDir + path.sep).href
        : undefined;
      const standardFontDataUrl = fs.existsSync(standardFontsDir)
        ? pathToFileURL(standardFontsDir + path.sep).href
        : undefined;

      let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

      try {
        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(uploadedFile.buffer),
          ...(cMapUrl ? { cMapUrl, cMapPacked: true } : {}),
          ...(standardFontDataUrl ? { standardFontDataUrl } : {}),
          useSystemFonts: true,
          disableFontFace: true,
          verbosity: 0,
        });
        const pdfDoc = await loadingTask.promise;
        const pageCount = Math.max(
          1,
          Math.min(Number(pdfDoc.numPages) || 0, 2000)
        );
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
          fallbackTitle: requestedActName,
          documentType: requestedDocumentType,
        });
        const hasText = pages.some((p) => p.text.trim().length > 0);
        const ocrFallbackRequiredPages = pages
          .filter((p) => p.needsOcrFallback)
          .map((p) => p.pageNumber);
        const fileSha256 = crypto
          .createHash('sha256')
          .update(uploadedFile.buffer)
          .digest('hex');

        const ocrWarning = !hasText
          ? 'No selectable text layer was detected in this PDF (scanned PDF). Running free Tesseract.js OCR (ben+eng) fallback.'
          : parsed.encodingReport.hasCorruptedBangla
          ? parsed.encodingReport.warningMessage
          : undefined;

        res.json({
          fileName: sanitizeStorageFileName(uploadedFile.originalname || 'document.pdf'),
          fileSizeBytes: uploadedFile.size || uploadedFile.buffer.length,
          fileSha256,
          pageCount,
          actName: parsed.actName,
          ...(requestedDocumentType ? { documentType: requestedDocumentType } : {}),
          sourceLanguage: parsed.sourceLanguage,
          fullText: parsed.fullText,
          textTruncatedForFirestore: parsed.fullText.length > 400000,
          pages,
          ocrFallbackRequiredPages,
          sections: Array.isArray(parsed.sections) ? parsed.sections : [],
          encodingReport: parsed.encodingReport,
          ...(ocrWarning ? { ocrWarning } : {}),
        });
      } catch (error) {
        console.error('PDF extraction failed:', error);
        const errMessage =
          error instanceof Error && /password/i.test(error.message)
            ? 'This PDF appears to be password-protected or encrypted. Upload an unencrypted PDF document.'
            : 'Unable to extract text from this PDF. Verify the file is a valid, unencrypted PDF document.';
        res.status(422).json({
          error: errMessage,
        });
      } finally {
        if (loadingTask) {
          await loadingTask.destroy().catch(() => undefined);
        }
      }
    }
  );

  app.post(['/api/assistant/query', '/assistant/query'], async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error:
          'Authentication required. Please sign in or create an account to use the AI Legal Assistant.',
      });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(idToken);
    } catch {
      res.status(401).json({
        error:
          'Invalid or expired Firebase authentication token. Please sign in again.',
      });
      return;
    }

    const verifiedRole = await resolveVerifiedRoleFromFirestore(
      decodedToken.uid,
      decodedToken.email,
      Boolean(decodedToken.email_verified),
      idToken
    );

    const {
      question,
      occupation,
      history = [],
      stream = true,
    } = req.body ?? {};

    if (typeof question !== 'string' || !question.trim()) {
      res
        .status(400)
        .json({ error: 'Please describe your workplace question or issue.' });
      return;
    }

    const safeQuestion = question.trim().slice(0, 3000);
    const responseLanguage = resolveAssistantResponseLanguage(safeQuestion);
    const safeOccupation =
      typeof occupation === 'string' && occupation.trim()
        ? occupation.trim().slice(0, 100)
        : undefined;
    const wantsStream =
      stream !== false &&
      (req.headers.accept?.includes('text/event-stream') || stream === true);

    const cacheKey = buildAssistantCacheKey({
      question: safeQuestion,
      language: responseLanguage,
      occupation: safeOccupation,
      history: Array.isArray(history) ? history : [],
    });

    const cachedPayload = assistantResponseCache.get(cacheKey);
    if (cachedPayload) {
      const responsePayload = {
        ...cachedPayload,
        verifiedUserRole: verifiedRole,
        cached: true,
      };
      if (wantsStream) {
        res.status(200);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        res.write(
          `data: ${JSON.stringify({ type: 'complete', response: responsePayload })}\n\n`
        );
        res.end();
      } else {
        res.json(responsePayload);
      }
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error:
          'AI Legal Assistant service is temporarily unconfigured on the server. Please try again later.',
        errorCode: 'GEMINI_INTERNAL_ERROR',
        retryable: false,
      });
      return;
    }

    const nowMs = Date.now();
    const existingStartedAt = activeAssistantQueries.get(decodedToken.uid);
    if (
      typeof existingStartedAt === 'number' &&
      nowMs - existingStartedAt < ASSISTANT_IN_FLIGHT_TTL_MS
    ) {
      res.status(429).json({
        error: FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
        errorCode: 'CONCURRENT_REQUEST',
        retryable: false,
      });
      return;
    }

    const requestId = crypto.randomUUID();
    activeAssistantQueries.set(decodedToken.uid, nowMs);

    const clientAbortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        clientAbortController.abort();
      }
    });

    const sendSseEvent = (payload: Record<string, unknown>): boolean => {
      if (!wantsStream || res.writableEnded || clientAbortController.signal.aborted) {
        return false;
      }
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
      return true;
    };

    if (wantsStream) {
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      sendSseEvent({
        type: 'status',
        phase: 'searching',
        message:
          responseLanguage === 'bn'
            ? 'যাচাইকৃত আইন খোঁজা হচ্ছে...'
            : 'Searching verified law...',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const {
        contextText,
        fromFirestore,
        totalPublishedCorpusCount,
        retrievedSources,
        isUrgentSafetyQuery,
        detectedInputScript,
        retrievalErrors,
      } = await fetchRelevantLegalContext(idToken, safeQuestion);

      if (retrievalErrors.length > 0) {
        console.error(
          '[Assistant RAG] Published statute retrieval encountered errors:',
          retrievalErrors.join('; ')
        );
      }

      sendSseEvent({
        type: 'status',
        phase: 'writing',
        message:
          responseLanguage === 'bn'
            ? 'উত্তর লেখা হচ্ছে...'
            : 'Writing answer...',
      });

      const recentHistory = Array.isArray(history)
        ? history
            .slice(-4)
            .map(
              (msg: { role?: string; text?: string }) =>
                `${msg.role === 'user' ? 'User' : 'Assistant'}: ${String(
                  msg.text ?? ''
                ).slice(0, 600)}`
            )
            .join('\n')
        : '';

      const systemInstruction = buildAssistantStreamingSystemPrompt({
        detectedInputScript,
        uiLanguage: responseLanguage,
        responseLanguage,
        fromFirestore,
        isUrgentSafetyQuery,
        occupation: safeOccupation,
        contextText,
      });

      const prompt = recentHistory
        ? `Previous conversation:\n${recentHistory}\n\nCurrent question: ${safeQuestion}`
        : safeQuestion;

      let lastPartialEmitAt = 0;

      const streamResult = await executeAssistantStreamWithTimeoutAndFallback({
        primaryModel: PRIMARY_GEMINI_MODEL,
        secondModel: SECOND_GEMINI_MODEL,
        fallbackModel: FALLBACK_GEMINI_MODEL,
        primaryMaxRetries: 0,
        timeoutMs: 12_000,
        idleTimeoutMs: ASSISTANT_IDLE_TIMEOUT_MS,
        totalTimeoutMs: ASSISTANT_TOTAL_TIMEOUT_MS,
        externalSignal: clientAbortController.signal,
        logger: (entry) => {
          const logPayload = JSON.stringify({
            requestId,
            event: entry.event,
            modelUsed: entry.modelUsed ?? entry.model,
            attemptNumber: entry.attemptNumber,
            httpStatus: entry.httpStatus,
            usedFallback: entry.usedFallback,
            streamStarted: entry.streamStarted ?? false,
            msToFirstToken: entry.msToFirstToken ?? null,
            ...(entry.reason ? { reason: entry.reason } : {}),
            ...(entry.error ? { error: entry.error } : {}),
          });
          if (entry.event === 'gemini_attempt_success') {
            console.info(logPayload);
          } else {
            console.error(logPayload);
          }
        },
        createStream: ({ model, signal, thinkingLevel }) =>
          ai.models.generateContentStream({
            model,
            contents: prompt,
            config: {
              systemInstruction,
              maxOutputTokens: ASSISTANT_MAX_OUTPUT_TOKENS,
              thinkingConfig: {
                thinkingLevel:
                  thinkingLevel ?? getAssistantThinkingConfig(model).thinkingLevel,
              },
              abortSignal: signal,
            },
          }),
        onFallbackReset: (_from, _to, reason) => {
          lastPartialEmitAt = 0;
          sendSseEvent({
            type: 'reset',
            reason,
          });
        },
        onChunk: (_delta, accumulated, _model, meta) => {
          if (!wantsStream) return false;
          const partial = buildPartialStreamingResponse({
            rawText: accumulated,
            uiLanguage: responseLanguage,
            responseLanguage,
            detectedInputScript,
            retrievedSources,
            isUrgentSafetyQuery,
          });
          const hasVisibleAnswer = Boolean(
            partial.stage1Understand.issueSummary.trim() ||
              partial.stage2Analyze.plainExplanation.trim() ||
              partial.stage3Act.initialActions.length > 0 ||
              partial.urgentSafetyNotice?.trim()
          );
          if (!hasVisibleAnswer) {
            return false;
          }
          const now = Date.now();
          if (!meta?.isFirstAnswerChunk && now - lastPartialEmitAt < 45) {
            return false;
          }
          lastPartialEmitAt = now;
          return sendSseEvent({ type: 'partial', response: partial });
        },
      });

      console.info(
        JSON.stringify({
          event: 'assistant_gemini_stream_success',
          requestId,
          modelUsed: streamResult.modelUsed,
          attemptNumber: streamResult.attempts,
          httpStatus: 200,
          usedFallback: streamResult.usedFallback,
          streamStarted: streamResult.streamStarted,
          msToFirstToken: streamResult.msToFirstToken,
          fallbackReason: streamResult.fallbackReason ?? null,
          retrievedSourceCount: retrievedSources.length,
        })
      );

      const parsed = parseAssistantStreamText({
        rawText: streamResult.fullText,
        fallbackLanguage: detectedInputScript,
        fromFirestore,
      });

      const rawIssueSummary =
        parsed.stage1Understand.issueSummary.trim() ||
        (responseLanguage === 'bn'
          ? 'আপনার কর্মক্ষেত্রের অধিকার সংক্রান্ত প্রশ্ন।'
          : 'Your workplace rights inquiry under Bangladesh labour law.');

      const verified = verifyAndSanitizeAssistantResponse({
        issueSummary: rawIssueSummary,
        stage2: parsed.stage2Analyze,
        stage3: {
          initialActions: parsed.stage3Act.initialActions,
          evidenceToPreserve: [],
          contactsAndAuthorities: [],
          communicationDraft: '',
          furtherGuidanceTopics: [],
        },
        retrievedSources,
        totalPublishedCorpusCount,
        retrievalErrors,
        uiLanguage: responseLanguage,
        detectedInputScript,
      });

      if (
        verified.auditReport.droppedHallucinatedCitations.length > 0 ||
        verified.auditReport.strippedFreeTextCitations.length > 0 ||
        verified.auditReport.replacedFabricatedQuotes.length > 0 ||
        verified.auditReport.invalidSubsectionFlags.length > 0
      ) {
        console.info(
          JSON.stringify({
            event: 'assistant_citation_audit_sanitized',
            requestId,
            retrievedSourceCount: retrievedSources.length,
            verifiedBasisCount: verified.stage2Analyze.statutoryBasis.length,
            droppedCount:
              verified.auditReport.droppedHallucinatedCitations.length,
            strippedFreeTextCount:
              verified.auditReport.strippedFreeTextCitations.length,
            replacedQuotesCount:
              verified.auditReport.replacedFabricatedQuotes.length,
            invalidSubsectionCount:
              verified.auditReport.invalidSubsectionFlags.length,
          })
        );
      }

      const stage1Understand = {
        issueSummary: verified.stage1IssueSummary,
        clarifyingQuestions: parsed.stage1Understand.clarifyingQuestions,
      };
      const stage2Analyze = verified.stage2Analyze;
      const stage3Act = verified.stage3Act;
      const isUrgentSafety =
        Boolean(parsed.isUrgentSafety) || isUrgentSafetyQuery;
      const disclaimer =
        responseLanguage === 'bn' ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN;

      const finalPayload = {
        answer: `${stage1Understand.issueSummary}\n\n${stage2Analyze.plainExplanation}`,
        detectedLanguage: parsed.detectedLanguage || detectedInputScript,
        responseLanguage,
        isUrgentSafety,
        urgentSafetyNotice: parsed.urgentSafetyNotice?.trim() || undefined,
        stage1Understand,
        stage2Analyze,
        stage3Act,
        isDemoGrounded: false,
        disclaimer,
        verifiedUserRole: verifiedRole,
      };

      assistantResponseCache.set(cacheKey, finalPayload);

      if (wantsStream) {
        sendSseEvent({ type: 'complete', response: finalPayload });
        res.end();
      } else {
        res.json(finalPayload);
      }
    } catch (error) {
      if (clientAbortController.signal.aborted && res.writableEnded) {
        return;
      }
      const classified =
        error instanceof GeminiExecutionError
          ? error.classified
          : classifyGeminiError(error);
      const attempts = error instanceof GeminiExecutionError ? error.attempts : 1;
      const diagnostics =
        error instanceof GeminiExecutionError ? error.diagnostics : undefined;
      const usedFallback = Boolean(diagnostics?.fallbackAttempted);
      const modelUsed =
        diagnostics?.fallbackModel ?? diagnostics?.primaryModel ?? PRIMARY_GEMINI_MODEL;
      const loggedHttpStatus =
        usedFallback
          ? diagnostics?.fallbackStatus ?? classified.httpStatus
          : diagnostics?.primaryStatus ?? classified.httpStatus;

      console.error(
        JSON.stringify({
          event: 'assistant_gemini_error',
          requestId,
          modelUsed,
          attemptNumber: attempts,
          httpStatus: loggedHttpStatus,
          usedFallback,
          finalCode: classified.code,
          retryable: classified.retryable,
          error: classified.userMessage,
        })
      );
      if (wantsStream && res.headersSent) {
        sendSseEvent({
          type: 'error',
          status: classified.httpStatus,
          error: classified.userMessage,
          errorCode: classified.code,
          retryable: classified.retryable,
        });
        res.end();
      } else {
        res.status(classified.httpStatus).json({
          error: classified.userMessage,
          errorCode: classified.code,
          retryable: classified.retryable,
        });
      }
    } finally {
      activeAssistantQueries.delete(decodedToken.uid);
    }
  });

  app.post(['/api/assistant/details', '/assistant/details'], async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Authentication required.',
      });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    try {
      await adminAuth.verifyIdToken(idToken);
    } catch {
      res.status(401).json({
        error: 'Invalid or expired Firebase authentication token.',
      });
      return;
    }

    const {
      question = '',
      issueSummary = '',
      detectedLanguage = 'en',
      statutorySections = [],
    } = req.body ?? {};

    const rawQuestion = String(question || '').trim();
    const responseLanguage: Language = rawQuestion
      ? resolveAssistantResponseLanguage(rawQuestion)
      : detectExplicitEnglishRequest(String(issueSummary || ''))
      ? 'en'
      : 'bn';
    const safeIssueSummary = String(issueSummary || question || '').trim().slice(0, 500);
    const safeSections = Array.isArray(statutorySections)
      ? statutorySections.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 5)
      : [];

    const detailsKey = `${responseLanguage}::${safeSections.join(',')}::${safeIssueSummary.toLowerCase()}`;
    const cached = assistantDetailsCache.get(detailsKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const fallbackDetails = buildDefaultLazyGuidanceDetails({
      language: responseLanguage,
      detectedInputScript:
        detectedLanguage === 'bn' || detectedLanguage === 'banglish'
          ? detectedLanguage
          : 'en',
      issueSummary: safeIssueSummary,
      statutorySectionLabels: safeSections,
    });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      assistantDetailsCache.set(detailsKey, fallbackDetails);
      res.json(fallbackDetails);
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const useBn = responseLanguage === 'bn';
      const allowedKeys = new Set(
        safeSections.map((s) => normalizeSectionKey(s)).filter(Boolean)
      );
      const sectionContext =
        safeSections.length > 0
          ? `Verified sections already confirmed: ${safeSections.join(', ')}. Keep these exact section numbers/terminology untouched if referenced.`
          : 'NO verified section numbers exist. NEVER cite or invent any Section/Rule/ধারা/বিধি number.';

      const detailsPrompt = `Situation: ${safeIssueSummary}
Output Language: ${
        useBn
          ? 'Simple Bengali (বাংলা) ONLY. Write EVERY item in evidenceToPreserve, contactsAndAuthorities, communicationDraft, and furtherGuidanceTopics in clear Bengali (preserve official names like DIFE, HR, and helpline numbers 16357 / 16430 as needed).'
          : 'English ONLY.'
      }
${sectionContext}

Return compact JSON with:
- evidenceToPreserve (3 short bullet strings)
- contactsAndAuthorities (3-4 strings including HR, DIFE 16357, National Legal Aid 16430, Labour Court)
- communicationDraft (short polite written message template for employer/HR)
- furtherGuidanceTopics (2 short follow-up questions)`;

      const detailsController = new AbortController();
      const timer = setTimeout(() => detailsController.abort(), 10_000);
      try {
        const result = await ai.models.generateContent({
          model: FALLBACK_GEMINI_MODEL,
          contents: detailsPrompt,
          config: {
            maxOutputTokens: 480,
            thinkingConfig: getAssistantThinkingConfig(FALLBACK_GEMINI_MODEL),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                evidenceToPreserve: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                contactsAndAuthorities: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                communicationDraft: { type: Type.STRING },
                furtherGuidanceTopics: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'evidenceToPreserve',
                'contactsAndAuthorities',
                'communicationDraft',
                'furtherGuidanceTopics',
              ],
            },
            abortSignal: detailsController.signal,
          },
        });

        const parsed = JSON.parse((result.text ?? '{}').trim()) as Partial<AssistantMoreGuidanceDetails>;
        const safeDraft = sanitizeFreeTextUnverifiedCitations({
          text: String(parsed.communicationDraft ?? '').trim() || fallbackDetails.communicationDraft,
          allowedKeys,
          uiLanguage: responseLanguage,
        }).sanitized;

        const finalDetails: AssistantMoreGuidanceDetails = {
          evidenceToPreserve:
            Array.isArray(parsed.evidenceToPreserve) && parsed.evidenceToPreserve.length > 0
              ? parsed.evidenceToPreserve.slice(0, 4).map((x) => String(x))
              : fallbackDetails.evidenceToPreserve,
          contactsAndAuthorities:
            Array.isArray(parsed.contactsAndAuthorities) && parsed.contactsAndAuthorities.length > 0
              ? parsed.contactsAndAuthorities.slice(0, 5).map((x) => String(x))
              : fallbackDetails.contactsAndAuthorities,
          communicationDraft: safeDraft,
          furtherGuidanceTopics:
            Array.isArray(parsed.furtherGuidanceTopics) && parsed.furtherGuidanceTopics.length > 0
              ? parsed.furtherGuidanceTopics.slice(0, 3).map((x) => String(x))
              : fallbackDetails.furtherGuidanceTopics,
        };
        assistantDetailsCache.set(detailsKey, finalDetails);
        res.json(finalDetails);
      } finally {
        clearTimeout(timer);
      }
    } catch {
      assistantDetailsCache.set(detailsKey, fallbackDetails);
      res.json(fallbackDetails);
    }
  });

  async function fetchPublishedStatutesForComplaint(params: {
    ragQuery: string;
    idToken?: string;
  }): Promise<{ contextText: string; hasVerifiedStatutes: boolean }> {
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (params.idToken) {
        headers.Authorization = `Bearer ${params.idToken}`;
      }

      const resp = await fetch(`${baseUrl}:runQuery`, {
        method: 'POST',
        headers,
        body: JSON.stringify(
          buildPublishedOnlyRunQueryPayload({
            collectionId: 'labour_sections',
            limit: 150,
            useOrderBy: false,
          })
        ),
        signal: controller.signal,
      });

      if (!resp.ok) {
        return { contextText: '', hasVerifiedStatutes: false };
      }

      const rows = (await resp.json()) as FirestoreRunQueryRow[];
      const candidates: RagCandidateItem[] = [];

      for (const row of Array.isArray(rows) ? rows : []) {
        const docItem: FirestoreRestDocument | undefined = row?.document;
        const f = docItem?.fields;
        if (!docItem || !isRecordEligibleForWorkerRag(f) || !f) continue;

        const nameParts = (docItem.name ?? '').split('/').filter(Boolean);
        const docId = nameParts[nameParts.length - 1] ?? '';
        if (!docId) continue;

        const keywords =
          f.keywords?.arrayValue?.values
            ?.map((v) => v.stringValue ?? '')
            .filter(Boolean) ?? [];

        candidates.push({
          id: docId,
          sectionId: docId,
          sourceDocumentId: f.sourceDocumentId?.stringValue?.trim() || undefined,
          actName:
            f.actName?.stringValue?.trim() || 'Bangladesh Labour Act, 2006',
          sectionNumber: f.sectionNumber?.stringValue ?? 'Section',
          chapterLabel: `${f.chapterNumber?.stringValue ?? ''} ${
            f.chapterTitleEn?.stringValue ?? f.chapterTitle?.stringValue ?? ''
          }`.trim(),
          title:
            f.sectionTitle?.stringValue ??
            f.titleEn?.stringValue ??
            f.titleBn?.stringValue ??
            '',
          textEn: f.contentEnglish?.stringValue ?? f.bodyEn?.stringValue ?? '',
          textBn: f.contentBangla?.stringValue ?? f.bodyBn?.stringValue ?? '',
          keywords,
          sourceType: 'verified_statute',
          sourcePage: f.sourcePage?.integerValue
            ? Number(f.sourcePage.integerValue)
            : undefined,
        });
      }

      if (candidates.length === 0) {
        return { contextText: '', hasVerifiedStatutes: false };
      }

      const { ranked, hasVerifiedStatutes } = rankLegalContextItems(
        params.ragQuery,
        candidates,
        6
      );

      if (!hasVerifiedStatutes || ranked.length === 0) {
        return { contextText: '', hasVerifiedStatutes: false };
      }

      const contextText = ranked
        .map((item) =>
          [
            `[SECTION_ID: ${item.sectionId || item.id}] [ACT: ${
              item.actName || 'Bangladesh Labour Act, 2006'
            }]${item.sourcePage ? ` [PAGE: ${item.sourcePage}]` : ''}`,
            `${item.chapterLabel} · ${item.sectionNumber}`,
            item.title ? `Title: ${item.title}` : '',
            item.textEn ? `English Text: ${item.textEn}` : '',
            item.textBn ? `Bangla Text: ${item.textBn}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        )
        .join('\n\n---\n\n');

      return { contextText, hasVerifiedStatutes: true };
    } catch {
      return { contextText: '', hasVerifiedStatutes: false };
    } finally {
      clearTimeout(timer);
    }
  }

  app.post(['/api/complaint/generate', '/complaint/generate'], async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    req.setTimeout?.(COMPLAINT_ROUTE_MAX_DURATION_SEC * 1000);
    res.setTimeout?.(COMPLAINT_ROUTE_MAX_DURATION_SEC * 1000);
    let callerKeyToClear: string | undefined;

    try {
      const validation = validateComplaintServerPayload(req.body);
      if (!validation.valid) {
        res.status(400).json({
          error: validation.error,
          code: 'INVALID_INPUT',
          errorCode: 'INVALID_INPUT',
          retryable: false,
        });
        return;
      }
      const payload = validation.data;

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error:
            'Complaint Letter Generator AI service is temporarily unconfigured on the server. Please try again later.',
          code: 'GEMINI_INTERNAL_ERROR',
          errorCode: 'GEMINI_INTERNAL_ERROR',
          retryable: false,
        });
        return;
      }

      // Optional token check (never required; used only to read public/authenticated statutes if present)
      let optionalIdToken: string | undefined;
      const callerKey = `ip:${
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0].trim()
          : req.ip) || 'anonymous'
      }`;

      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const candidateToken = authHeader.slice('Bearer '.length).trim();
        if (candidateToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(candidateToken);
            optionalIdToken = candidateToken;
            callerKeyToClear = `uid:${decoded.uid}`;
          } catch {
            callerKeyToClear = callerKey;
          }
        } else {
          callerKeyToClear = callerKey;
        }
      } else {
        callerKeyToClear = callerKey;
      }

      const activeKey = callerKeyToClear;
      const nowMs = Date.now();
      const existingStart = activeComplaintQueries.get(activeKey);
      if (
        typeof existingStart === 'number' &&
        nowMs - existingStart < COMPLAINT_IN_FLIGHT_TTL_MS
      ) {
        res.status(429).json({
          error: COMPLAINT_CONCURRENT_REQUEST_MESSAGE,
          code: 'CONCURRENT_REQUEST',
          errorCode: 'CONCURRENT_REQUEST',
          retryable: false,
        });
        return;
      }

      const requestId = crypto.randomUUID();
      const requestStartedAt = Date.now();
      activeComplaintQueries.set(activeKey, nowMs);

      interface ComplaintAttemptTrace {
        model: string;
        attempt: number;
        status: number | string;
        durationMs: number;
        errorMessage?: string;
      }

      const attemptLog: ComplaintAttemptTrace[] = [];
      const activeAttemptRef: {
        current: { model: string; attempt: number; startedAt: number } | null;
      } = { current: null };
      let currentStage: 'rag' | 'gemini' | 'parse' = 'rag';
      let ragDurationMs = 0;
      const requestAbortController = new AbortController();
      const onResClose = () => {
        if (!res.writableEnded) {
          requestAbortController.abort();
        }
      };
      res.on('close', onResClose);

      let latestDiagnostics: ComplaintFallbackDiagnostics = {
        primaryModel: PRIMARY_GEMINI_MODEL,
        primaryStatus: 'unknown',
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
        primaryTimedOut: false,
        fallbackTimedOut: false,
        fallbackReason: null,
      };

      try {
        const ragStartedAt = Date.now();
        const ragQuery = buildComplaintRagQuery(payload);
        const { contextText, hasVerifiedStatutes } =
          await fetchPublishedStatutesForComplaint({
            ragQuery,
            idToken: optionalIdToken,
          });
        ragDurationMs = Date.now() - ragStartedAt;

        const todayFormatted = formatLetterDate(new Date(), payload.outputLanguage);
        const { systemInstruction, userPrompt } = buildComplaintGenerationPrompt({
          payload,
          verifiedStatuteContext: contextText,
          hasVerifiedStatutes,
          todayFormatted,
        });

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        currentStage = 'gemini';
        const remainingServerBudgetMs = Math.max(
          5_000,
          COMPLAINT_SERVER_TIMEOUT_MS - ragDurationMs
        );

        let attemptCounter = 0;
        const { value: response, diagnostics } =
          await executeComplaintWithFallbackAndBudget(
            async ({ model, signal }) => {
              attemptCounter += 1;
              const attemptNo = attemptCounter;
              const attemptStartedAt = Date.now();
              activeAttemptRef.current = {
                model,
                attempt: attemptNo,
                startedAt: attemptStartedAt,
              };
              const thinkingLevelName = getComplaintThinkingLevelName(model);
              const thinkingConfig =
                thinkingLevelName === 'LOW'
                  ? { thinkingLevel: ThinkingLevel.LOW }
                  : thinkingLevelName === 'MINIMAL'
                  ? { thinkingLevel: ThinkingLevel.MINIMAL }
                  : undefined;

              try {
                const resObj = await ai.models.generateContent({
                  model,
                  contents: userPrompt,
                  config: {
                    abortSignal: signal,
                    systemInstruction,
                    ...(thinkingConfig ? { thinkingConfig } : {}),
                    maxOutputTokens: COMPLAINT_MAX_OUTPUT_TOKENS,
                  },
                });
                activeAttemptRef.current = null;
                attemptLog.push({
                  model,
                  attempt: attemptNo,
                  status: 200,
                  durationMs: Date.now() - attemptStartedAt,
                });
                return resObj;
              } catch (attemptErr) {
                activeAttemptRef.current = null;
                const diagnostic = sanitizeGeminiDiagnosticError(attemptErr);
                const rawStatus =
                  diagnostic.status !== 'unknown'
                    ? diagnostic.status
                    : attemptErr instanceof Error && attemptErr.name === 'AbortError'
                    ? 'aborted'
                    : 'error';
                const durationMs = Date.now() - attemptStartedAt;
                attemptLog.push({
                  model,
                  attempt: attemptNo,
                  status: rawStatus,
                  durationMs,
                  errorMessage: diagnostic.message,
                });
                console.error(
                  JSON.stringify({
                    event: 'complaint_gemini_attempt_error',
                    requestId,
                    model,
                    attempt: attemptNo,
                    status: rawStatus,
                    message: diagnostic.message,
                    durationMs,
                  })
                );
                throw attemptErr;
              }
            },
            {
              primaryModel: PRIMARY_GEMINI_MODEL,
              fallbackModel: FALLBACK_GEMINI_MODEL,
              totalBudgetMs: remainingServerBudgetMs,
              outerSignal: requestAbortController.signal,
            }
          );

        latestDiagnostics = diagnostics;
        currentStage = 'parse';

        const firstCandidate = response.candidates?.[0];
        const fallbackPartsText = Array.isArray(firstCandidate?.content?.parts)
          ? firstCandidate.content.parts
              .filter(
                (p: { text?: unknown; thought?: boolean }) =>
                  typeof p.text === 'string' && !p.thought
              )
              .map((p: { text?: string }) => p.text ?? '')
              .join('')
          : '';

        const rawText = (response.text ?? fallbackPartsText ?? '').trim();
        const parsedResult = parseComplaintGeminiOutput({
          rawText,
          hasVerifiedStatutes,
        });

        if (!parsedResult.ok) {
          res.status(502).json({
            error:
              'The AI service returned an incomplete letter draft. Your form details are preserved — please click Retry.',
            code: 'GEMINI_INTERNAL_ERROR',
            errorCode: 'GEMINI_INTERNAL_ERROR',
            retryable: true,
          });
          return;
        }

        console.info(
          JSON.stringify({
            event: 'complaint_gemini_success',
            requestId,
            complaintType: payload.complaintType,
            outputLanguage: payload.outputLanguage,
            primaryModel: diagnostics.primaryModel,
            primaryStatus: diagnostics.primaryStatus,
            fallbackAttempted: diagnostics.fallbackAttempted,
            fallbackModel: diagnostics.fallbackModel,
            fallbackStatus: diagnostics.fallbackStatus,
            fallbackReason: diagnostics.fallbackReason,
            ragDurationMs,
            totalDurationMs: Date.now() - requestStartedAt,
            attemptLog,
            finalCode: 'OK',
            httpStatus: 200,
          })
        );

        res.json({
          letter: parsedResult.letterText,
          letterText: parsedResult.letterText,
          outputLanguage: payload.outputLanguage,
          disclaimer: getComplaintDisclaimer(payload.outputLanguage),
          hasVerifiedStatutes,
          usedVerifiedSections: parsedResult.usedVerifiedSections,
        });
      } catch (innerError) {
        const isTimeout = Boolean(
          innerError instanceof ComplaintTimeoutError ||
            (innerError &&
              typeof innerError === 'object' &&
              'isComplaintTimeout' in innerError &&
              (innerError as { isComplaintTimeout?: boolean }).isComplaintTimeout)
        );
        const totalDurationMs = Date.now() - requestStartedAt;

        if (isTimeout) {
          const timeoutDiagnostics =
            innerError instanceof ComplaintTimeoutError && innerError.diagnostics
              ? innerError.diagnostics
              : latestDiagnostics;
          const currentAttempt = activeAttemptRef.current;
          const inFlightSnapshot = currentAttempt
            ? {
                model: currentAttempt.model,
                attempt: currentAttempt.attempt,
                elapsedMs: Date.now() - currentAttempt.startedAt,
              }
            : null;
          console.error(
            JSON.stringify({
              event: 'complaint_gemini_timeout',
              requestId,
              complaintType: payload.complaintType,
              outputLanguage: payload.outputLanguage,
              timedOutAtStage: currentStage,
              primaryModel: timeoutDiagnostics.primaryModel,
              primaryStatus: timeoutDiagnostics.primaryStatus,
              fallbackAttempted: timeoutDiagnostics.fallbackAttempted,
              fallbackModel: timeoutDiagnostics.fallbackModel,
              fallbackStatus: timeoutDiagnostics.fallbackStatus,
              fallbackReason: timeoutDiagnostics.fallbackReason,
              ragDurationMs,
              totalDurationMs,
              attemptLog,
              inFlightAttempt: inFlightSnapshot,
              finalCode: 'MODEL_UNAVAILABLE',
              httpStatus: 504,
            })
          );
          if (!res.headersSent) {
            res.status(504).json({
              error:
                'The letter generation request took longer than 55 seconds and was stopped. Your details have been preserved — please click Retry.',
              code: 'MODEL_UNAVAILABLE',
              errorCode: 'MODEL_UNAVAILABLE',
              retryable: true,
            });
          }
          return;
        }

        const rawClassified =
          innerError instanceof GeminiExecutionError
            ? innerError.classified
            : classifyGeminiError(innerError);
        const classified = toComplaintFriendlyError(rawClassified);
        const attempts = innerError instanceof GeminiExecutionError ? innerError.attempts : 1;
        const diagnostics =
          innerError instanceof GeminiExecutionError && innerError.diagnostics
            ? innerError.diagnostics
            : latestDiagnostics;

        console.error(
          JSON.stringify({
            event: 'complaint_gemini_error',
            requestId,
            complaintType: payload.complaintType,
            outputLanguage: payload.outputLanguage,
            stage: currentStage,
            primaryModel: diagnostics.primaryModel,
            primaryStatus: diagnostics.primaryStatus,
            fallbackAttempted: diagnostics.fallbackAttempted,
            fallbackModel: diagnostics.fallbackModel,
            fallbackStatus: diagnostics.fallbackStatus,
            finalCode: classified.code,
            httpStatus: classified.httpStatus,
            attempts,
            ragDurationMs,
            totalDurationMs,
            attemptLog,
          })
        );

        if (!res.headersSent) {
          res.status(classified.httpStatus).json({
            error: classified.userMessage,
            code: classified.code,
            errorCode: classified.code,
            retryable: classified.retryable,
          });
        }
      } finally {
        res.off('close', onResClose);
      }
    } catch (outerErr) {
      console.error(
        'Unhandled outer error in /api/complaint/generate:',
        outerErr instanceof Error ? outerErr.message : outerErr
      );
      if (!res.headersSent) {
        res.status(500).json({
          error:
            'An unexpected server error occurred while processing the complaint letter. Your form details are preserved — please click Retry.',
          code: 'INTERNAL_ERROR',
          errorCode: 'INTERNAL_ERROR',
          retryable: true,
        });
      }
    } finally {
      if (callerKeyToClear) {
        activeComplaintQueries.delete(callerKeyToClear);
      }
    }
  });

  // Guarantee JSON 404 for unknown /api/* routes instead of falling through to SPA HTML
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    });
  });

  // Global JSON error handler for /api/* and upload/body-parser errors (prevents HTML 500 responses)
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? ((err as { status: number }).status)
          : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? ((err as { statusCode: number }).statusCode)
          : 500;
      const message =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'PDF file exceeds the 15 MB maximum upload limit.'
          : err instanceof Error && err.message
          ? err.message
          : 'Unexpected server error.';

      if (req.path.startsWith('/api')) {
        res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
        return;
      }
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  );

  async function startServer() {
    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(projectRoot, 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }

    const httpServer = app.listen(PORT, '0.0.0.0', () => {
      console.log(`Bangladesh Legal AI server running on http://0.0.0.0:${PORT}`);
    });
    httpServer.requestTimeout = 300_000;
    httpServer.headersTimeout = 65_000;
  }

  if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
    startServer().catch((err) => {
      console.error('Failed to start server:', err);
    });
  }

  export default app;
