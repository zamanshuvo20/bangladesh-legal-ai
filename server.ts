import crypto from 'crypto';
import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI, Type } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  DEMO_CHAPTERS,
  LEGAL_DISCLAIMER_BN,
  LEGAL_DISCLAIMER_EN,
} from './src/data/demoData.ts';
import {
  analyzePageEncodingQuality,
  MAX_LEGAL_PDF_BYTES,
  parseExtractedLegalPages,
  sanitizeStorageFileName,
  validatePdfUploadMeta,
} from './src/utils/legalDocumentParser.ts';
import {
  retrieveVerifiedLegalContextFromFirestore,
  type LegalRetrievalResult,
} from './src/utils/firestoreRagRetrieval.ts';
import type { ExtractedPdfPage } from './src/types/legal.ts';
import {
  classifyGeminiError,
  executeGeminiWithQuotaFallback,
  FALLBACK_GEMINI_MODEL,
  FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
  GeminiExecutionError,
  type GeminiFallbackDiagnostics,
  PRIMARY_GEMINI_MODEL,
} from './src/utils/geminiReliability.ts';

const activeAssistantQueries = new Map<string, number>();
const ASSISTANT_IN_FLIGHT_TTL_MS = 120_000;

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

  return retrieveVerifiedLegalContextFromFirestore({
    baseUrl,
    idToken,
    question,
  });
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

        const parsed = parseExtractedLegalPages(pages, requestedActName);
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
      language = 'en',
      occupation,
      history = [],
    } = req.body ?? {};

    if (typeof question !== 'string' || !question.trim()) {
      res
        .status(400)
        .json({ error: 'Please describe your workplace question or issue.' });
      return;
    }

    const safeQuestion = question.trim().slice(0, 3000);
    const safeLanguage = language === 'bn' ? 'bn' : 'en';
    const safeOccupation =
      typeof occupation === 'string' && occupation.trim()
        ? occupation.trim().slice(0, 100)
        : undefined;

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
    let latestDiagnostics: GeminiFallbackDiagnostics = {
      primaryModel: PRIMARY_GEMINI_MODEL,
      primaryStatus: 'unknown',
      fallbackAttempted: false,
      fallbackModel: null,
      fallbackStatus: null,
    };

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

      const recentHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .map(
              (msg: { role?: string; text?: string }) =>
                `${msg.role === 'user' ? 'User' : 'Assistant'}: ${String(
                  msg.text ?? ''
                ).slice(0, 1000)}`
            )
            .join('\n')
        : '';

      const occupationContext = safeOccupation
        ? `User optional profile context (for communication clarity only, never restrict rights): ${safeOccupation}.`
        : '';

      const systemInstruction = `You are Bangladesh Legal AI, a worker-centric legal information assistant helping workers, employees, and ordinary people understand their rights under the Bangladesh Labour Act, 2006 and take calm, practical next steps.

CRITICAL PRINCIPLES:
1. Language & Script Support: The user may write in English, Bangla (বাংলা), or Banglish (Bengali written in Latin script, e.g., "amar beton dicche na").
   - Detected input script: ${detectedInputScript}. Selected UI language: ${
        safeLanguage === 'bn' ? 'Bangla (বাংলা)' : 'English'
      }.
   - If the user wrote in Bangla Unicode or Banglish, write clear, accessible Bangla (or match the selected UI language if they clearly requested English), avoiding dense legal jargon so an ordinary worker can understand every sentence.
2. Strict Grounding & Anti-Hallucination:
${
  fromFirestore
    ? '   - Base ALL legal citations strictly on the RETRIEVED VERIFIED STATUTORY EXCERPTS below. Every statutoryBasis item must have sourceType: "verified_statute".\n   - NEVER fabricate section numbers, penalties, deadlines, or statutory text that are not in the retrieved excerpts.\n   - Strictly separate direct statutory text ("quotedText") from your plain-language explanation ("relevanceNote" and "plainExplanation").'
    : '   - NO official verified statutory provisions are available in the database yet (uploaded documents remain pending human verification).\n   - CRITICAL: You MUST set statutoryBasis to an empty array []. NEVER fabricate section numbers, penalties, or cite demonstration excerpts.\n   - In uncertaintyAndGaps, state clearly that official Bangladesh Gazette provisions are currently pending verification in the database.\n   - Explain legal principles and worker rights in everyday language without citing unverified or demo sections.'
}
   - Explicitly note missing facts or uncertainty in "uncertaintyAndGaps".
3. 3-Stage Response Structure:
   - Stage 1 (Understand): Summarize the main workplace issue in plain language ("issueSummary"). Include 0 to 3 short, essential "clarifyingQuestions" ONLY if missing facts materially change the legal position (e.g., permanent vs temporary status, length of service, written notice). Leave empty [] if enough detail is already provided.
   - Stage 2 (Analyze): Explain the relevant rights in everyday language ("plainExplanation"), list "statutoryBasis" items (leave empty [] if no verified statutes retrieved) with exact sectionNumber, chapterLabel, sourceType ('verified_statute'), verbatim or faithful excerpt in "quotedText", and plain explanation in "relevanceNote". Fill "uncertaintyAndGaps" honestly.
   - Stage 3 (Act): Provide STRICTLY 2 or 3 prioritized "initialActions" right now (what to do first, what proof to save, or who to contact — do NOT overwhelm with 6+ steps). Also include concise "evidenceToPreserve", "contactsAndAuthorities" (such as Employer HR, DIFE helpline 16357, National Legal Aid 16430), an optional polite "communicationDraft" the worker can send to their employer if helpful, and 2–3 clickable "furtherGuidanceTopics" the user can ask next.
4. Immediate Physical Safety Rule:
   - ${
     isUrgentSafetyQuery
       ? 'URGENT SAFETY SIGNAL DETECTED IN QUERY: Set isUrgentSafety=true and prioritize immediate physical safety, escaping danger, medical help, and emergency numbers (999 / Fire Service / DIFE 16357) BEFORE legal claims.'
       : 'If the user describes immediate physical danger (fire, locked exits, toxic gas, severe injury, electrocution, building hazard, or assault), set isUrgentSafety=true and put immediate physical safety instructions first in urgentSafetyNotice and initialActions[0].'
   }
${occupationContext}

RETRIEVED LEGAL EXCERPTS:
${contextText}`;

      const prompt = recentHistory
        ? `Previous conversation:\n${recentHistory}\n\nCurrent question: ${safeQuestion}`
        : safeQuestion;

      const { value: response, diagnostics } =
        await executeGeminiWithQuotaFallback(
          (model) =>
            ai.models.generateContent({
              model,
              contents: prompt,
              config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedLanguage: {
                type: Type.STRING,
                enum: ['en', 'bn', 'banglish'],
              },
              isUrgentSafety: { type: Type.BOOLEAN },
              urgentSafetyNotice: { type: Type.STRING },
              stage1Understand: {
                type: Type.OBJECT,
                properties: {
                  issueSummary: { type: Type.STRING },
                  clarifyingQuestions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['issueSummary', 'clarifyingQuestions'],
              },
              stage2Analyze: {
                type: Type.OBJECT,
                properties: {
                  plainExplanation: { type: Type.STRING },
                  statutoryBasis: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        sectionNumber: { type: Type.STRING },
                        chapterLabel: { type: Type.STRING },
                        sourceType: {
                          type: Type.STRING,
                          enum: ['verified_statute', 'demonstration_excerpt'],
                        },
                        quotedText: { type: Type.STRING },
                        relevanceNote: { type: Type.STRING },
                      },
                      required: [
                        'sectionNumber',
                        'chapterLabel',
                        'sourceType',
                        'quotedText',
                        'relevanceNote',
                      ],
                    },
                  },
                  uncertaintyAndGaps: { type: Type.STRING },
                },
                required: [
                  'plainExplanation',
                  'statutoryBasis',
                  'uncertaintyAndGaps',
                ],
              },
              stage3Act: {
                type: Type.OBJECT,
                properties: {
                  initialActions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        detail: { type: Type.STRING },
                        priority: {
                          type: Type.STRING,
                          enum: ['immediate', 'next', 'optional'],
                        },
                      },
                      required: ['title', 'detail', 'priority'],
                    },
                  },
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
                  'initialActions',
                  'evidenceToPreserve',
                  'contactsAndAuthorities',
                  'furtherGuidanceTopics',
                ],
              },
            },
            required: [
              'detectedLanguage',
              'isUrgentSafety',
              'stage1Understand',
              'stage2Analyze',
              'stage3Act',
            ],
          },
        },
          }),
          {
            primaryModel: PRIMARY_GEMINI_MODEL,
            fallbackModel: FALLBACK_GEMINI_MODEL,
            maxRetries: 2,
            baseDelayMs: 1000,
            jitterMaxMs: 500,
          }
        );

      latestDiagnostics = diagnostics;
      console.info(
        JSON.stringify({
          event: 'assistant_gemini_success',
          requestId,
          primaryModel: diagnostics.primaryModel,
          primaryStatus: diagnostics.primaryStatus,
          fallbackAttempted: diagnostics.fallbackAttempted,
          fallbackModel: diagnostics.fallbackModel,
          fallbackStatus: diagnostics.fallbackStatus,
          finalCode: 'OK',
          httpStatus: 200,
        })
      );

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        detectedLanguage?: 'en' | 'bn' | 'banglish';
        isUrgentSafety?: boolean;
        urgentSafetyNotice?: string;
        stage1Understand?: {
          issueSummary?: string;
          clarifyingQuestions?: string[];
        };
        stage2Analyze?: {
          plainExplanation?: string;
          statutoryBasis?: Array<{
            sectionNumber: string;
            chapterLabel: string;
            sourceType: 'verified_statute' | 'demonstration_excerpt';
            quotedText: string;
            relevanceNote: string;
          }>;
          uncertaintyAndGaps?: string;
        };
        stage3Act?: {
          initialActions?: Array<{
            title: string;
            detail: string;
            priority: 'immediate' | 'next' | 'optional';
          }>;
          evidenceToPreserve?: string[];
          contactsAndAuthorities?: string[];
          communicationDraft?: string;
          furtherGuidanceTopics?: string[];
        };
      };

      const stage1Understand = {
        issueSummary:
          parsed.stage1Understand?.issueSummary?.trim() ||
          'Workplace rights inquiry under the Bangladesh Labour Act, 2006.',
        clarifyingQuestions: (
          parsed.stage1Understand?.clarifyingQuestions ?? []
        ).slice(0, 3),
      };

      const retrievalErrorNote =
        retrievalErrors.length > 0 && !fromFirestore
          ? ` Verified Firestore retrieval notice: ${retrievalErrors[0]}.`
          : '';

      const stage2Analyze = {
        plainExplanation:
          parsed.stage2Analyze?.plainExplanation?.trim() ||
          'Review the legal information below carefully.',
        statutoryBasis: fromFirestore
          ? (parsed.stage2Analyze?.statutoryBasis ?? [])
              .filter((b) => b.sourceType === 'verified_statute')
              .map((b) => ({
                sectionNumber: b.sectionNumber || 'Section',
                chapterLabel: b.chapterLabel || '',
                sourceType: 'verified_statute' as const,
                quotedText: b.quotedText || '',
                relevanceNote: b.relevanceNote || '',
              }))
          : [],
        uncertaintyAndGaps:
          (parsed.stage2Analyze?.uncertaintyAndGaps?.trim() ||
            (fromFirestore
              ? 'Verify facts and documents against your employment contract and official records.'
              : 'Official statutory text from the Bangladesh Gazette is currently pending verification in the database.')) +
          retrievalErrorNote,
      };

      const stage3Act = {
        initialActions: (parsed.stage3Act?.initialActions ?? []).slice(0, 3),
        evidenceToPreserve: (
          parsed.stage3Act?.evidenceToPreserve ?? []
        ).slice(0, 5),
        contactsAndAuthorities: (
          parsed.stage3Act?.contactsAndAuthorities ?? []
        ).slice(0, 5),
        communicationDraft: parsed.stage3Act?.communicationDraft?.trim() || '',
        furtherGuidanceTopics: (
          parsed.stage3Act?.furtherGuidanceTopics ?? []
        ).slice(0, 4),
      };

      const isUrgentSafety =
        Boolean(parsed.isUrgentSafety) || isUrgentSafetyQuery;

      const disclaimer =
        safeLanguage === 'bn' ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN;

      res.json({
        answer: `${stage1Understand.issueSummary}\n\n${stage2Analyze.plainExplanation}`,
        detectedLanguage: parsed.detectedLanguage || detectedInputScript,
        isUrgentSafety,
        urgentSafetyNotice: parsed.urgentSafetyNotice?.trim() || undefined,
        stage1Understand,
        stage2Analyze,
        stage3Act,
        isDemoGrounded: false,
        disclaimer,
        verifiedUserRole: verifiedRole,
      });
    } catch (error) {
      const classified =
        error instanceof GeminiExecutionError
          ? error.classified
          : classifyGeminiError(error);
      const attempts = error instanceof GeminiExecutionError ? error.attempts : 1;
      const diagnostics =
        error instanceof GeminiExecutionError && error.diagnostics
          ? error.diagnostics
          : latestDiagnostics;
      console.error(
        JSON.stringify({
          event: 'assistant_gemini_error',
          requestId,
          primaryModel: diagnostics.primaryModel,
          primaryStatus: diagnostics.primaryStatus,
          fallbackAttempted: diagnostics.fallbackAttempted,
          fallbackModel: diagnostics.fallbackModel,
          fallbackStatus: diagnostics.fallbackStatus,
          finalCode: classified.code,
          httpStatus: classified.httpStatus,
          attempts,
        })
      );
      res.status(classified.httpStatus).json({
        error: classified.userMessage,
        errorCode: classified.code,
        retryable: classified.retryable,
      });
    } finally {
      activeAssistantQueries.delete(decodedToken.uid);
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
