import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI, Type } from '@google/genai';
import {
  DEMO_CHAPTERS,
  LEGAL_DISCLAIMER_BN,
  LEGAL_DISCLAIMER_EN,
} from './src/data/demoData.ts';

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
): Promise<'worker' | 'legal_professional' | 'admin'> {
  if (!emailVerified) {
    return 'worker';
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
      const roleVal = docJson.fields?.role?.stringValue;
      if (roleVal === 'admin' || roleVal === 'legal_professional') {
        return roleVal;
      }
    }
  } catch (err) {
    console.warn('Firestore role lookup fallback check:', err);
  }

  return 'worker';
}

async function fetchVerifiedLegalContext(idToken: string): Promise<{
  contextText: string;
  fromFirestore: boolean;
}> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/legal_chunks?pageSize=25`;

  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        documents?: Array<{
          fields?: {
            chapterNumber?: { stringValue?: string };
            sectionNumber?: { stringValue?: string };
            content?: { stringValue?: string };
          };
        }>;
      };
      if (Array.isArray(data.documents) && data.documents.length > 0) {
        const chunksText = data.documents
          .map((d) => {
            const ch = d.fields?.chapterNumber?.stringValue ?? '';
            const sec = d.fields?.sectionNumber?.stringValue ?? '';
            const body = d.fields?.content?.stringValue ?? '';
            return `${ch} - ${sec}\n${body}`;
          })
          .join('\n\n---\n\n');
        return { contextText: chunksText, fromFirestore: true };
      }
    }
  } catch {
    // Fall back to demonstration context if legal_chunks has not been seeded yet
  }

  const demoText = DEMO_CHAPTERS.map((chapter) =>
    chapter.sections
      .map(
        (sec) =>
          `${chapter.chapterNumber} (${chapter.titleEn}) - ${sec.sectionNumber}: ${sec.titleEn}\nEN: ${sec.bodyEn}\nBN: ${sec.bodyBn}`
      )
      .join('\n\n')
  ).join('\n\n---\n\n');

  return { contextText: demoText, fromFirestore: false };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      firebaseProjectId: firebaseConfig.projectId,
      firebaseAuthVerified: true,
    });
  });

  app.post('/api/assistant/query', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error:
          'Authentication required. Please sign in with Firebase Authentication to use the AI Legal Research Assistant.',
      });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(idToken);
    } catch {
      res.status(401).json({
        error: 'Invalid or expired Firebase authentication token. Please sign in again.',
      });
      return;
    }

    if (!decodedToken.email_verified) {
      res.status(403).json({
        error:
          'Please verify your email address before accessing authorized AI legal research.',
      });
      return;
    }

    const verifiedRole = await resolveVerifiedRoleFromFirestore(
      decodedToken.uid,
      decodedToken.email,
      Boolean(decodedToken.email_verified),
      idToken
    );

    if (verifiedRole !== 'legal_professional' && verifiedRole !== 'admin') {
      res.status(403).json({
        error:
          'Access denied: AI Legal Research is restricted to authorized Legal Professionals and Admins.',
      });
      return;
    }

    const { question, language = 'en', history = [] } = req.body ?? {};

    if (typeof question !== 'string' || !question.trim()) {
      res
        .status(400)
        .json({ error: 'Please provide a valid legal research question.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in the server environment. Set GEMINI_API_KEY in Settings > Secrets to run live AI legal research.',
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

      const { contextText, fromFirestore } =
        await fetchVerifiedLegalContext(idToken);

      const recentHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .map(
              (msg: { role?: string; text?: string }) =>
                `${msg.role === 'user' ? 'User' : 'Assistant'}: ${
                  msg.text ?? ''
                }`
            )
            .join('\n')
        : '';

      const systemInstruction = `You are a legal research assistant for authorized legal aid professionals researching the Bangladesh Labour Act, 2006.
CRITICAL RULES:
1. Respond in ${language === 'bn' ? 'Bangla (বাংলা)' : 'English'}.
2. Base your citations STRICTLY on the loaded ${
        fromFirestore ? 'Firestore legal chunks' : 'demonstration excerpts'
      } provided below. Do NOT fabricate sections, case law, or claim that any answer is legally verified.
3. Explicitly note when a question extends beyond the loaded excerpts and requires checking the official Bangladesh Gazette text and lawyer verification.
4. Keep the tone formal, clear, and structured for legal aid research.

LOADED LEGAL EXCERPTS:
${contextText}`;

      const prompt = recentHistory
        ? `Previous context:\n${recentHistory}\n\nCurrent question: ${question.trim()}`
        : question.trim();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description:
                  'Structured legal research explanation referencing only loaded excerpts.',
              },
              citations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sectionNumber: { type: Type.STRING },
                    chapterLabel: { type: Type.STRING },
                    note: { type: Type.STRING },
                  },
                  required: ['sectionNumber', 'chapterLabel', 'note'],
                },
              },
            },
            required: ['answer', 'citations'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        answer?: string;
        citations?: Array<{
          sectionNumber: string;
          chapterLabel: string;
          note: string;
        }>;
      };

      res.json({
        answer: parsed.answer || 'No response generated.',
        citations: (parsed.citations || []).map((c) => ({
          ...c,
          isDemoReference: true,
        })),
        disclaimer: language === 'bn' ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN,
        requiresLawyerReview: true,
        isDemoGrounded: !fromFirestore,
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
