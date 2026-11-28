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
  rankLegalContextItems,
  type RagCandidateItem,
} from './src/utils/legalRag.ts';
import type { ExtractedPdfPage } from './src/types/legal.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

const firebaseConfig = loadFirebaseConfig();
const firestoreDatabaseId: string = (() => {
  const dbId = firebaseConfig.firestoreDatabaseId?.trim();
  if (!dbId) {
    throw new Error(
      'Missing firestoreDatabaseId in firebase-applet-config.json. Refusing to fall back to (default) Firestore database.'
    );
  }
  return dbId;
})();

// Initialize Firebase Admin SDK with projectId only for verifyIdToken() (no IAM required)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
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

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<
    string,
    {
      stringValue?: string;
      booleanValue?: boolean;
      integerValue?: string;
      arrayValue?: { values?: Array<{ stringValue?: string }> };
    }
  >;
}

async function fetchRelevantLegalContext(
  idToken: string,
  question: string
): Promise<{
  contextText: string;
  fromFirestore: boolean;
  isUrgentSafetyQuery: boolean;
  detectedInputScript: 'en' | 'bn' | 'banglish';
}> {
  const candidates: RagCandidateItem[] = [];
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;

  try {
    const [sectionsResp, chunksResp] = await Promise.all([
      fetch(`${baseUrl}/labour_sections?pageSize=120`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }),
      fetch(`${baseUrl}/legal_chunks?pageSize=120`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }),
    ]);

    if (sectionsResp.ok) {
      const data = (await sectionsResp.json()) as {
        documents?: FirestoreRestDoc[];
      };
      for (const docItem of data.documents ?? []) {
        const f = docItem.fields;
        if (!f) continue;
        const isDemo = Boolean(f.isDemo?.booleanValue);
        const verStatus = f.verificationStatus?.stringValue ?? '';
        const status = f.status?.stringValue ?? '';
        // Prioritize authentic Published / Verified statutory sections; skip drafts
        if (
          isDemo ||
          (verStatus !== 'Published' &&
            verStatus !== 'Verified' &&
            status !== 'published' &&
            status !== 'verified')
        ) {
          continue;
        }
        const keywords =
          f.keywords?.arrayValue?.values
            ?.map((v) => v.stringValue ?? '')
            .filter(Boolean) ?? [];
        candidates.push({
          id: docItem.name ?? '',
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
    }

    if (chunksResp.ok) {
      const data = (await chunksResp.json()) as {
        documents?: FirestoreRestDoc[];
      };
      for (const docItem of data.documents ?? []) {
        const f = docItem.fields;
        if (!f) continue;
        const isDemo = Boolean(f.isDemo?.booleanValue);
        if (isDemo) continue;
        const content = f.content?.stringValue ?? '';
        if (!content.trim()) continue;
        const lang = f.language?.stringValue === 'bn' ? 'bn' : 'en';
        candidates.push({
          id: docItem.name ?? '',
          sectionNumber: f.sectionNumber?.stringValue ?? 'Section',
          chapterLabel: f.chapterNumber?.stringValue ?? '',
          title: '',
          textEn: lang === 'en' ? content : '',
          textBn: lang === 'bn' ? content : '',
          keywords: [],
          sourceType: 'verified_statute',
        });
      }
    }
  } catch (err) {
    console.warn('Firestore RAG retrieval notice:', err);
  }

  const demoCandidates: RagCandidateItem[] = DEMO_CHAPTERS.flatMap((chapter) =>
    chapter.sections.map((sec) => ({
      id: sec.id,
      sectionNumber: sec.sectionNumber,
      chapterLabel: `${chapter.chapterNumber}: ${chapter.titleEn}`,
      title: `${sec.titleEn} / ${sec.titleBn}`,
      textEn: sec.bodyEn,
      textBn: sec.bodyBn,
      keywords: sec.keywords,
      sourceType: 'demonstration_excerpt' as const,
    }))
  );

  const pool = candidates.length > 0 ? candidates : demoCandidates;
  const { ranked, expanded, hasVerifiedStatutes } = rankLegalContextItems(
    question,
    pool,
    8
  );

  const contextText = ranked
    .map((item) => {
      const tag =
        item.sourceType === 'verified_statute'
          ? '[SOURCE TYPE: verified_statute — Official / Admin-Verified Statutory Text]'
          : '[SOURCE TYPE: demonstration_excerpt — Demonstration Reference Only]';
      const pageInfo = item.sourcePage ? ` (Source Page ${item.sourcePage})` : '';
      return [
        `${item.chapterLabel} · ${item.sectionNumber}${pageInfo}`,
        tag,
        item.title ? `Title: ${item.title}` : '',
        item.textEn ? `English Text: ${item.textEn}` : '',
        item.textBn ? `Bangla Text: ${item.textBn}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n---\n\n');

  return {
    contextText,
    fromFirestore: hasVerifiedStatutes,
    isUrgentSafetyQuery: expanded.isUrgentSafetyQuery,
    detectedInputScript: expanded.detectedInputScript,
  };
}

async function createServer() {
  const app = express();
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
        __dirname,
        'node_modules/@tesseract.js-data/ben/4.0.0_best_int/ben.traineddata.gz'
      )
    );
  });
  app.get('/ocr-assets/tessdata/eng.traineddata.gz', (_req, res) => {
    res.sendFile(
      path.resolve(
        __dirname,
        'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
      )
    );
  });
  app.get('/ocr-assets/worker.min.js', (_req, res) => {
    res.sendFile(
      path.resolve(__dirname, 'node_modules/tesseract.js/dist/worker.min.js')
    );
  });
  app.use(
    '/ocr-assets/core',
    express.static(path.resolve(__dirname, 'node_modules/tesseract.js-core'))
  );
  app.get('/pdf-assets/pdf.worker.min.mjs', (_req, res) => {
    res.sendFile(
      path.resolve(__dirname, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs')
    );
  });
  app.use(
    '/pdf-assets/cmaps',
    express.static(path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps'))
  );
  app.use(
    '/pdf-assets/standard_fonts',
    express.static(
      path.resolve(__dirname, 'node_modules/pdfjs-dist/standard_fonts')
    )
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      firebaseProjectId: firebaseConfig.projectId,
      firebaseAuthVerified: true,
    });
  });

  app.post(
    '/api/admin/documents/extract-pdf',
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

      const cMapDir = path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps');
      const standardFontsDir = path.resolve(
        __dirname,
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

  app.post('/api/assistant/query', async (req, res) => {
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
          'GEMINI_API_KEY is not configured in the server environment. Set GEMINI_API_KEY in Settings > Secrets to run live AI legal guidance.',
      });
      return;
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
        isUrgentSafetyQuery,
        detectedInputScript,
      } = await fetchRelevantLegalContext(idToken, safeQuestion);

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
   - Base ALL legal citations strictly on the RETRIEVED LEGAL EXCERPTS below (${
     fromFirestore ? 'verified statutory records' : 'demonstration excerpts'
   }).
   - NEVER fabricate section numbers, penalties, deadlines, or statutory text that are not in the retrieved excerpts.
   - Strictly separate direct statutory text ("quotedText") from your plain-language explanation ("relevanceNote" and "plainExplanation").
   - Explicitly note missing facts, unverified demonstration excerpts (when sourceType is demonstration_excerpt), or uncertainty in "uncertaintyAndGaps".
3. 3-Stage Response Structure:
   - Stage 1 (Understand): Summarize the main workplace issue in plain language ("issueSummary"). Include 0 to 3 short, essential "clarifyingQuestions" ONLY if missing facts materially change the legal position (e.g., permanent vs temporary status, length of service, written notice). Leave empty [] if enough detail is already provided.
   - Stage 2 (Analyze): Explain the relevant rights in everyday language ("plainExplanation"), list "statutoryBasis" items with exact sectionNumber, chapterLabel, sourceType ('verified_statute' or 'demonstration_excerpt'), verbatim or faithful excerpt in "quotedText", and plain explanation in "relevanceNote". Fill "uncertaintyAndGaps" honestly.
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

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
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
      });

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

      const stage2Analyze = {
        plainExplanation:
          parsed.stage2Analyze?.plainExplanation?.trim() ||
          'Review the retrieved statutory excerpts below carefully.',
        statutoryBasis: (parsed.stage2Analyze?.statutoryBasis ?? []).map((b) => ({
          ...b,
          sourceType: fromFirestore
            ? b.sourceType
            : ('demonstration_excerpt' as const),
        })),
        uncertaintyAndGaps:
          parsed.stage2Analyze?.uncertaintyAndGaps?.trim() ||
          (fromFirestore
            ? 'Verify facts and documents against your employment contract and official records.'
            : 'Grounded on demonstration excerpts pending publication of official Bangladesh Gazette sections.'),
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
        isDemoGrounded: !fromFirestore,
        disclaimer,
        verifiedUserRole: verifiedRole,
      });
    } catch (error) {
      console.error('Gemini API error:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Unexpected server error while querying Gemini API.';
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bangladesh Legal AI server running on http://0.0.0.0:${PORT}`);
  });
}

createServer();
