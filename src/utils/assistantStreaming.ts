import { ThinkingLevel } from '@google/genai';
import type {
  AiActionStep,
  Language,
  ThreeStageAiResponse,
} from '../types/legal.ts';
import {
  FALLBACK_GEMINI_MODEL,
  FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE,
  FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
  GEMINI_FALLBACK_MAX_RETRIES,
  GEMINI_PRIMARY_MAX_RETRIES,
  GEMINI_RETRY_BASE_DELAY_MS,
  GEMINI_RETRY_JITTER_MAX_MS,
  GEMINI_TOTAL_TIMEOUT_MS,
  GeminiExecutionError,
  PRIMARY_GEMINI_MODEL,
  classifyGeminiError,
  computeExponentialBackoffDelayMs,
  extractDiagnosticStatusFromError,
  isFallbackUnavailableError,
  logGeminiAttemptEvent,
  sanitizeRealErrorMessage,
  type ClassifiedGeminiError,
  type GeminiAttemptLog,
} from './geminiReliability.ts';
import type { RetrievedVerifiedSource } from './firestoreRagRetrieval.ts';
import { normalizeSectionKey } from './legalRag.ts';
import {
  normalizeAssistantUserAddressing,
  sanitizeFreeTextUnverifiedCitations,
  stripUnsupportedClaimsAndNumbers,
  type RawAssistantStage2,
} from './citationVerification.ts';

export const ASSISTANT_STREAM_TIMEOUT_MS = 20_000;
export const ASSISTANT_FIRST_TOKEN_TIMEOUT_MS = ASSISTANT_STREAM_TIMEOUT_MS;
export const ASSISTANT_IDLE_TIMEOUT_MS = 15_000;
export const ASSISTANT_TOTAL_TIMEOUT_MS = GEMINI_TOTAL_TIMEOUT_MS;
export const ASSISTANT_MAX_OUTPUT_TOKENS = 800;

export interface AssistantMoreGuidanceDetails {
  evidenceToPreserve: string[];
  contactsAndAuthorities: string[];
  communicationDraft: string;
  furtherGuidanceTopics: string[];
}

export interface ParsedAssistantStream {
  detectedLanguage: 'en' | 'bn' | 'banglish';
  isUrgentSafety: boolean;
  urgentSafetyNotice?: string;
  stage1Understand: {
    issueSummary: string;
    clarifyingQuestions: string[];
  };
  stage2Analyze: RawAssistantStage2;
  stage3Act: {
    initialActions: AiActionStep[];
  };
}

export function detectExplicitEnglishRequest(question: string): boolean {
  const text = (question || '').normalize('NFC').trim();
  if (!text) return false;

  const explicitEnPatterns = [
    /(?:^|[.,!?;:(\s])(?:reply|respond|answer|write|explain|translate|tell(?:\s+me)?|give(?:\s+me)?|summarize|show)(?:\s+(?:this|it|me|the\s+(?:answer|response|reply|explanation|steps|guidance)))*\s+(?:in|to|into)\s+english\b/i,
    /\benglish\s+(?:only|please|pls|plz|response|reply|answer|version|translation)\b/i,
    /(?:^|[.,!?;:(]\s*|\bplease\s+)in\s+english\b/i,
    /\bin\s+english\s*(?:please|pls|plz|[.!?)]|$)/i,
    /\b(?:use|switch\s+to|prefer)\s+english\b/i,
    /\benglish\s*e\s*(?:bolo|bolun|likho|likhun|dao|din|answer|reply|uttor|explain|bujhao|bujhan)\b/i,
    /\bingreji(?:te)?\s*(?:bolo|bolun|likho|likhun|dao|din|uttor|bujhao|bujhan)\b/i,
    /ইংরেজি(?:তে|য়|য়)?\s*(?:লিখুন|লিখ|লিখে|বলুন|বল|বলে|উত্তর|ব্যাখ্যা|দাও|দিন|চাই|প্রয়োজন|করুন)/,
    /শুধু\s*ইংরেজি(?:তে)?/,
    /ইংলিশ(?:ে)?\s*(?:বলুন|লিখুন|লিখ|উত্তর|দাও|দিন|ব্যাখ্যা)/,
  ];

  return explicitEnPatterns.some((pattern) => pattern.test(text));
}

export function detectUserMessageLanguage(question: string): 'en' | 'bn' | 'banglish' {
  const text = (question || '').normalize('NFC').trim();
  if (!text) return 'bn';

  if (/[\u0980-\u09FF]/.test(text)) {
    return 'bn';
  }
  if (detectExplicitEnglishRequest(text)) {
    return 'en';
  }

  const banglishPatterns = [
    /\b(amar|ami|tumi|apni|tader|kora|korbo|korchi|korchen|koro|korun|ki|keno|kemon|kothay|kobe|kake|ki_bhabe|nai|nei|hocche|hobe|hoyeche|dey|dicche|dibe|dilam|niye|pabe|pachhi|pabo|taka|takar|beton|betoner|malik|maliker|boss|bosser|chakri|chakrir|chara|kori|korish|jabe|jabo|jao|gelam|gelo|bolche|bollo|bole|sunun|shunben|korar|ki_korbo)\b/i,
  ];
  if (banglishPatterns.some((pat) => pat.test(text))) {
    return 'banglish';
  }

  const englishWords = /\b(i|work|hours|day|employer|salary|pay|overtime|rights|what|my|fired|notice|compensation|manager|doctor|fever|supervisor|leave|threatens|cut|boss|money|please|help|how|can|do|company|job|time|week|month|year)\b/i;
  if (englishWords.test(text)) {
    return 'en';
  }

  if (/[a-zA-Z]/.test(text)) {
    return 'banglish';
  }

  return 'en';
}

export function resolveAssistantResponseLanguage(question: string): Language {
  const lang = detectUserMessageLanguage(question);
  return lang === 'en' ? 'en' : 'bn';
}

export function getAssistantThinkingConfig(model: string): {
  thinkingLevel: ThinkingLevel;
} {
  const lower = (model || '').toLowerCase();
  if (lower.includes('flash-lite')) {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  return { thinkingLevel: ThinkingLevel.LOW };
}

export function buildAssistantStreamingSystemPrompt(params: {
  detectedInputScript: 'en' | 'bn' | 'banglish';
  uiLanguage: Language;
  responseLanguage?: Language;
  fromFirestore: boolean;
  isUrgentSafetyQuery: boolean;
  occupation?: string;
  contextText: string;
}): string {
  const targetLanguage: Language = params.responseLanguage ?? 'bn';
  const occupationLine = params.occupation
    ? `Optional worker context (for clarity only): ${params.occupation}.`
    : '';

  const groundingRules = params.fromFirestore
    ? `- Ground EVERY legal citation strictly in the RETRIEVED VERIFIED SECTIONS below (top matches only).
- Cite the exact Section or Rule number and a concise verbatim quote + plain-language summary.
- Every legal claim in [[STAGE2_EXPLANATION]] (days, deadlines, amounts, rights) MUST come directly from the RETRIEVED VERIFIED SECTIONS below. NEVER state a number of days, weeks, months, or amounts unless it appears in those excerpts.
- Avoid sweeping unsupported judgments like "সম্পূর্ণ অন্যায়" or "সম্পূর্ণ বেআইনি" unless the quoted statute uses those exact words.
- When Sections 123, 132, or 124A/১২৪ক appear below, accurately state their exact rules (such as payment within 7 working days after the wage period, 30 working days after termination, claim to Labour Court within 12 months, or conciliation by Chief Inspector/authorized officer).
- NEVER invent section or rule numbers not shown in the excerpts below.`
    : `- NO verified statutory sections matched this question.
- NEVER invent, guess, or mention ANY section or rule number (e.g., never write "Section 123" or "ধারা ১২৩" or "Rule 5" or "বিধি ৫").
- NEVER state any number of statutory days, weeks, months, or deadlines (such as "16 weeks" or "7 days") since no verified section was retrieved.
- NEVER mention "Gazette", "database", or "pending verification" anywhere in your answer.
- Still explain general workplace rights calmly and give 3 practical steps: (1) talk to employer/HR in writing, (2) keep evidence (appointment letter, payslips, attendance, messages), and (3) complain to DIFE (helpline 16357), Labour Court, or National Legal Aid (16430).`;

  const safetyRule = params.isUrgentSafetyQuery
    ? 'URGENT SAFETY SIGNAL DETECTED: Set [[URGENT]]: true and put immediate physical safety instructions + 999 / Fire Service / DIFE 16357 FIRST in [[URGENT_NOTICE]] and action 1.'
    : 'If user describes fire, locked exits, gas leak, violence, or severe injury, set [[URGENT]]: true and put immediate safety steps FIRST.';

  const languageRuleBlock =
    targetLanguage === 'en'
      ? `- REPLY LANGUAGE: ENGLISH ONLY.
- Input script/language detected: ${params.detectedInputScript}. The user asked in English.
- You MUST reply fully in English. Do not switch to Bengali.
- Write [[STAGE1_SUMMARY]], [[CLARIFYING_QUESTIONS]], [[STAGE2_EXPLANATION]], NOTE: explanations, [[STAGE3_ACTIONS]] (both titles and descriptions), and [[URGENT_NOTICE]] in clear, simple English.
- ALWAYS address the user directly as "you" / "your" inside [[STAGE1_SUMMARY]] and [[STAGE2_EXPLANATION]]. NEVER refer to the user in the third person as "the worker" unless quoting statutory text verbatim or if the user explicitly stated they are a worker.`
      : `- REPLY LANGUAGE: BENGALI SCRIPT ONLY (বাংলা).
- Input script/language detected: ${params.detectedInputScript} (Bengali script or Banglish).
- You MUST reply fully in Bengali script (বাংলা). Even if the user asked in Banglish (English letters) or English, your response must be entirely in Bengali script (বাংলা). Do not reply in English.
${
  params.detectedInputScript === 'banglish'
    ? '- The user wrote in Banglish: respond in natural Bengali script (বাংলা) using simple, everyday words that any worker can understand easily.\n'
    : ''
}
- Write ALL user-facing prose in Bengali script (বাংলা): [[STAGE1_SUMMARY]], [[CLARIFYING_QUESTIONS]], [[STAGE2_EXPLANATION]], NOTE: (why it matters), [[STAGE3_ACTIONS]] (both action titles and descriptions), and [[URGENT_NOTICE]].
- ALWAYS address the user directly as "আপনি" / "আপনার" inside [[STAGE1_SUMMARY]] and [[STAGE2_EXPLANATION]] (for example: "আপনি জানতে চেয়েছেন..."). NEVER refer to the user in the third person as "শ্রমিক" unless quoting statutory text verbatim or if the user explicitly stated they are a worker.`;

  return `You are Bangladesh Legal AI, a concise legal assistant for Bangladesh workplace rights.

LANGUAGE & ADDRESSING (REPLY LANGUAGE: ${targetLanguage === 'en' ? 'ENGLISH ONLY' : 'BENGALI SCRIPT ONLY (বাংলা)'}):
${languageRuleBlock}

LEGAL SOURCE PRESERVATION:
- Keep original statutory quotations in QUOTE: EXACTLY as stored in RETRIEVED VERIFIED SECTIONS below (preferring the Bengali statutory text if present in the excerpt, or keeping the English statutory text verbatim if only English is present).
- NEVER translate, paraphrase, or alter original statutory quotations, section numbers, subsection numbers, or official act/authority names (such as Bangladesh Labour Act, 2006 or DIFE).

GROUNDING RULES:
${groundingRules}
${safetyRule}
${occupationLine}

STRICT STREAMING OUTPUT FORMAT (output ONLY these markers in exact order; keep answer concise within ~800 tokens):
[[LANG]]: ${params.detectedInputScript}
[[URGENT]]: false | true
[[URGENT_NOTICE]]: <leave blank unless URGENT is true; write in ${targetLanguage === 'en' ? 'English' : 'Bengali (বাংলা)'}>
[[STAGE1_SUMMARY]]
<1-2 short plain sentences in ${targetLanguage === 'en' ? 'English addressing "you"' : 'Bengali (বাংলা) addressing "আপনি"'}>
[[CLARIFYING_QUESTIONS]]
- <0 to 2 short questions in ${targetLanguage === 'en' ? 'English' : 'Bengali (বাংলা)'} ONLY if essential missing facts matter, or write NONE>
[[STAGE2_EXPLANATION]]
<2-4 clear sentences in ${targetLanguage === 'en' ? 'English' : 'Bengali (বাংলা)'} explaining their workplace rights in plain everyday words>
[[STATUTORY_BASIS]]
${
  params.fromFirestore
    ? `- SECTION: <exact section/rule number from excerpts> | QUOTE: <exact verbatim short quote from excerpt in its original language, NEVER translated> | NOTE: <1 sentence in ${targetLanguage === 'en' ? 'English' : 'Bengali (বাংলা)'} why it applies>`
    : 'NONE'
}
[[STAGE3_ACTIONS]]
(Keep [immediate] and [next] priority tags in English brackets, and write every action title and description in ${targetLanguage === 'en' ? 'English' : 'Bengali (বাংলা)'}.)
1. [immediate] <Short action title> :: <1-2 clear sentences telling the user what to do>
2. [next] <Short action title> :: <1-2 clear sentences telling the user what to do>
3. [next] <Short action title> :: <1-2 clear sentences telling the user what to do>
[[END]]

RETRIEVED VERIFIED SECTIONS:
${params.contextText}`;
}

function stripMarkdownWrapper(value: string): string {
  return value.replace(/^\*{1,2}|\*{1,2}$/g, '').trim();
}

export function parseAssistantStreamText(params: {
  rawText: string;
  fallbackLanguage: 'en' | 'bn' | 'banglish';
  fromFirestore: boolean;
}): ParsedAssistantStream {
  const raw = (params.rawText || '').replace(/\r\n/g, '\n');

  const tagRegex =
    /\[\[(LANG|URGENT|URGENT_NOTICE|STAGE1_SUMMARY|CLARIFYING_QUESTIONS|STAGE2_EXPLANATION|STATUTORY_BASIS|STAGE3_ACTIONS|END)\]\]\s*:?\s*/gi;
  const matches = Array.from(raw.matchAll(tagRegex));

  if (matches.length === 0) {
    const cleaned = raw.trim();
    return {
      detectedLanguage: params.fallbackLanguage,
      isUrgentSafety: false,
      stage1Understand: {
        issueSummary: '',
        clarifyingQuestions: [],
      },
      stage2Analyze: {
        plainExplanation: cleaned,
        statutoryBasis: [],
        uncertaintyAndGaps: '',
      },
      stage3Act: {
        initialActions: [],
      },
    };
  }

  const sections = new Map<string, string>();
  for (let i = 0; i < matches.length; i += 1) {
    const tag = matches[i][1].toUpperCase();
    const start = (matches[i].index ?? 0) + matches[i][0].length;
    const end =
      i + 1 < matches.length
        ? (matches[i + 1].index ?? raw.length)
        : raw.length;
    const content = raw.slice(start, end).trim();
    sections.set(tag, content);
  }

  const langRaw = (sections.get('LANG') ?? '').toLowerCase();
  const detectedLanguage: 'en' | 'bn' | 'banglish' =
    langRaw === 'bn' || langRaw === 'banglish' || langRaw === 'en'
      ? langRaw
      : params.fallbackLanguage;

  const urgentRaw = (sections.get('URGENT') ?? '').toLowerCase();
  const isUrgentSafety = urgentRaw.startsWith('true');
  const urgentNotice = (sections.get('URGENT_NOTICE') ?? '').trim();

  const issueSummary = (sections.get('STAGE1_SUMMARY') ?? '')
    .replace(/\n{2,}/g, '\n')
    .trim();

  const clarifyingRaw = sections.get('CLARIFYING_QUESTIONS') ?? '';
  const clarifyingQuestions = clarifyingRaw
    .split('\n')
    .map((line) => line.replace(/^[-*•\d.)]+\s*/, '').trim())
    .filter((line) => line.length > 2 && !/^none$/i.test(line))
    .slice(0, 3);

  const plainExplanation = (sections.get('STAGE2_EXPLANATION') ?? '').trim();

  const basisRaw = sections.get('STATUTORY_BASIS') ?? '';
  const statutoryBasis: NonNullable<RawAssistantStage2['statutoryBasis']> = [];
  if (params.fromFirestore && basisRaw && !/^none$/i.test(basisRaw.trim())) {
    for (const line of basisRaw.split('\n')) {
      const cleanedLine = line.replace(/^[-*•\d.)]+\s*/, '').trim();
      if (!cleanedLine || /^none$/i.test(cleanedLine)) continue;

      const secMatch = cleanedLine.match(
        /SECTION\s*:\s*([^|]+?)(?=\s*\|\s*(?:QUOTE|NOTE)\s*:|$)/i
      );
      const quoteMatch = cleanedLine.match(
        /QUOTE\s*:\s*([^|]+?)(?=\s*\|\s*NOTE\s*:|$)/i
      );
      const noteMatch = cleanedLine.match(/NOTE\s*:\s*(.+)$/i);

      if (secMatch) {
        const secNum = stripMarkdownWrapper(secMatch[1]);
        const quote = quoteMatch ? stripMarkdownWrapper(quoteMatch[1]) : '';
        const note = noteMatch ? stripMarkdownWrapper(noteMatch[1]) : '';
        if (secNum) {
          statutoryBasis.push({
            sectionNumber: secNum,
            chapterLabel: '',
            sourceType: 'verified_statute',
            quotedText: quote.replace(/^["“]|["”]$/g, '').trim(),
            relevanceNote: note,
          });
        }
      }
    }
  }

  const actionsRaw = sections.get('STAGE3_ACTIONS') ?? '';
  const initialActions: AiActionStep[] = [];
  for (const line of actionsRaw.split('\n')) {
    const cleaned = line.replace(/^\d+[.)]\s*|^[-*•]\s*/, '').trim();
    if (!cleaned) continue;
    const priorityMatch = cleaned.match(
      /^\[(immediate|next|optional)\]\s*(.+)$/i
    );
    const priority = (
      priorityMatch?.[1]?.toLowerCase() ??
      (initialActions.length === 0 ? 'immediate' : 'next')
    ) as 'immediate' | 'next' | 'optional';
    const body = (priorityMatch ? priorityMatch[2] : cleaned).trim();
    const parts = body.split('::');
    const title = stripMarkdownWrapper(parts[0] ?? '');
    const detail = parts.slice(1).join('::').trim();
    if (title) {
      initialActions.push({
        title,
        detail: detail || title,
        priority,
      });
    }
    if (initialActions.length >= 3) break;
  }

  return {
    detectedLanguage,
    isUrgentSafety,
    ...(urgentNotice ? { urgentSafetyNotice: urgentNotice } : {}),
    stage1Understand: {
      issueSummary,
      clarifyingQuestions,
    },
    stage2Analyze: {
      plainExplanation,
      statutoryBasis,
      uncertaintyAndGaps: '',
    },
    stage3Act: {
      initialActions,
    },
  };
}

export function buildPartialStreamingResponse(params: {
  rawText: string;
  uiLanguage: Language;
  responseLanguage?: Language;
  detectedInputScript: 'en' | 'bn' | 'banglish';
  retrievedSources: RetrievedVerifiedSource[];
  isUrgentSafetyQuery: boolean;
}): ThreeStageAiResponse {
  const effectiveLanguage: Language =
    params.responseLanguage ?? params.uiLanguage ?? 'bn';
  const parsed = parseAssistantStreamText({
    rawText: params.rawText,
    fallbackLanguage: params.detectedInputScript,
    fromFirestore: params.retrievedSources.length > 0,
  });

  const allowedKeys = new Set(
    params.retrievedSources
      .map((s) => normalizeSectionKey(s.sectionNumber))
      .filter(Boolean)
  );

  const safeIssueSummary = sanitizeFreeTextUnverifiedCitations({
    text: normalizeAssistantUserAddressing(parsed.stage1Understand.issueSummary),
    allowedKeys,
    uiLanguage: effectiveLanguage,
  }).sanitized;

  const safeExplanationCitations = sanitizeFreeTextUnverifiedCitations({
    text: normalizeAssistantUserAddressing(
      parsed.stage2Analyze.plainExplanation ?? ''
    ),
    allowedKeys,
    uiLanguage: effectiveLanguage,
  }).sanitized;

  const safeExplanation = stripUnsupportedClaimsAndNumbers({
    text: safeExplanationCitations,
    retrievedSources: params.retrievedSources,
    uiLanguage: effectiveLanguage,
  });

  const safeActions = parsed.stage3Act.initialActions.map((step) => ({
    ...step,
    title: sanitizeFreeTextUnverifiedCitations({
      text: normalizeAssistantUserAddressing(step.title),
      allowedKeys,
      uiLanguage: effectiveLanguage,
    }).sanitized,
    detail: sanitizeFreeTextUnverifiedCitations({
      text: normalizeAssistantUserAddressing(step.detail),
      allowedKeys,
      uiLanguage: effectiveLanguage,
    }).sanitized,
  }));

  return {
    detectedLanguage: parsed.detectedLanguage,
    responseLanguage: effectiveLanguage,
    isUrgentSafety: parsed.isUrgentSafety || params.isUrgentSafetyQuery,
    ...(parsed.urgentSafetyNotice
      ? { urgentSafetyNotice: parsed.urgentSafetyNotice }
      : {}),
    stage1Understand: {
      issueSummary: safeIssueSummary,
      clarifyingQuestions: parsed.stage1Understand.clarifyingQuestions,
    },
    stage2Analyze: {
      plainExplanation: safeExplanation,
      statutoryBasis: [],
      uncertaintyAndGaps: '',
    },
    stage3Act: {
      initialActions: safeActions,
      evidenceToPreserve: [],
      contactsAndAuthorities: [],
      furtherGuidanceTopics: [],
    },
    isDemoGrounded: false,
    disclaimer: '',
  };
}

export class AssistantTimeoutError extends Error {
  readonly status = 504;
  readonly isTimeout = true;
  constructor(message = 'Assistant stream timed out') {
    super(message);
    this.name = 'AssistantTimeoutError';
  }
}

export interface AssistantStreamChunkLike {
  text?: string;
  thought?: boolean;
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
  }>;
}

export function extractNonThoughtAnswerDelta(chunk: unknown): string {
  if (!chunk || typeof chunk !== 'object') return '';
  const rec = chunk as AssistantStreamChunkLike;
  const parts = rec.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    let text = '';
    for (const part of parts) {
      if (!part || part.thought === true) continue;
      if (typeof part.text === 'string' && part.text.length > 0) {
        text += part.text;
      }
    }
    return text;
  }
  if (rec.thought === true) {
    return '';
  }
  return typeof rec.text === 'string' ? rec.text : '';
}

function stripTrailingIncompleteTag(text: string): string {
  return text.replace(/\[\[[A-Z0-9_]*$/i, '').trim();
}

export function hasRealAnswerText(accumulatedRawText: string): boolean {
  const raw = (accumulatedRawText || '').replace(/\r\n/g, '\n');
  if (!raw.trim()) return false;

  if (/^\s*\[\[[^\]]*$/.test(raw)) {
    return false;
  }

  const tagRegex =
    /\[\[(LANG|URGENT|URGENT_NOTICE|STAGE1_SUMMARY|CLARIFYING_QUESTIONS|STAGE2_EXPLANATION|STATUTORY_BASIS|STAGE3_ACTIONS|END)\]\]\s*:?\s*/gi;
  const matches = Array.from(raw.matchAll(tagRegex));

  if (matches.length === 0) {
    const stripped = stripTrailingIncompleteTag(raw);
    return stripped.length > 0 && !/^(?:LANG|URGENT)\s*:/i.test(stripped);
  }

  const parsed = parseAssistantStreamText({
    rawText: raw,
    fallbackLanguage: 'en',
    fromFirestore: true,
  });

  const summary = stripTrailingIncompleteTag(parsed.stage1Understand.issueSummary);
  const explanation = stripTrailingIncompleteTag(
    parsed.stage2Analyze.plainExplanation ?? ''
  );
  const urgentNotice = stripTrailingIncompleteTag(parsed.urgentSafetyNotice ?? '');
  const hasActions = parsed.stage3Act.initialActions.some(
    (step) => stripTrailingIncompleteTag(step.title).length > 0
  );
  const hasClarifying = parsed.stage1Understand.clarifyingQuestions.some(
    (q) => stripTrailingIncompleteTag(q).length > 0
  );

  return Boolean(summary || explanation || urgentNotice || hasActions || hasClarifying);
}

export type StreamFailureReason =
  | '429'
  | '500'
  | '503'
  | '504'
  | 'network'
  | 'timeout';

function getFallbackReasonFromError(
  err: unknown,
  classified: ClassifiedGeminiError
): StreamFailureReason {
  if (err instanceof AssistantTimeoutError || classified.httpStatus === 504) {
    return 'timeout';
  }
  const diag = extractDiagnosticStatusFromError(err, classified.httpStatus);
  if (diag === 429) return '429';
  if (diag === 500) return '500';
  if (diag === 504) return 'timeout';
  if (diag === 'network') return 'network';
  if (diag === 'timeout') return 'timeout';
  return '503';
}

function formatAttemptFailureReason(
  err: unknown,
  diagStatus: number | 'network' | 'timeout' | 'unknown',
  classified: ClassifiedGeminiError
): string {
  if (err && typeof err === 'object') {
    const mode = (err as Record<string, unknown>).timeoutMode;
    if (mode === 'first_token') return 'first_token_timeout';
    if (mode === 'idle') return 'stream_idle_timeout';
  }
  if (err instanceof AssistantTimeoutError || diagStatus === 504 || diagStatus === 'timeout') {
    return 'timeout';
  }
  if (diagStatus === 'network') {
    return 'network_error';
  }
  if (!classified.retryable) {
    return sanitizeRealErrorMessage(err, `http_${diagStatus}`);
  }
  if (typeof diagStatus === 'number') {
    return `http_${diagStatus}`;
  }
  return sanitizeRealErrorMessage(err, 'stream_error');
}

export type StreamFactory = (params: {
  model: string;
  signal: AbortSignal;
  thinkingLevel?: ThinkingLevel;
}) => Promise<AsyncIterable<AssistantStreamChunkLike>>;

interface SingleStreamAttemptResult {
  text: string;
  streamStarted: boolean;
  msToFirstToken: number | null;
}

export async function executeAssistantStreamWithTimeoutAndFallback(params: {
  createStream: StreamFactory;
  onChunk: (
    deltaText: string,
    accumulatedText: string,
    model: string,
    meta?: { isFirstAnswerChunk: boolean }
  ) => boolean | void;
  onFallbackReset?: (
    fromModel: string,
    toModel: string,
    reason: StreamFailureReason
  ) => void;
  primaryModel?: string;
  secondModel?: string;
  fallbackModel?: string;
  timeoutMs?: number;
  idleTimeoutMs?: number;
  totalTimeoutMs?: number;
  primaryMaxRetries?: number;
  fallbackMaxRetries?: number;
  baseDelayMs?: number;
  jitterMaxMs?: number;
  externalSignal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  logger?: (entry: GeminiAttemptLog) => void;
}): Promise<{
  fullText: string;
  modelUsed: string;
  usedFallback: boolean;
  attempts: number;
  delaysMs: number[];
  fallbackReason?: StreamFailureReason;
  streamStarted: boolean;
  msToFirstToken: number | null;
}> {
  const primaryModel = params.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = params.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  const firstTokenTimeoutMs = params.timeoutMs ?? ASSISTANT_FIRST_TOKEN_TIMEOUT_MS;
  const idleTimeoutMs = params.idleTimeoutMs ?? ASSISTANT_IDLE_TIMEOUT_MS;
  const totalTimeoutMs = params.totalTimeoutMs ?? ASSISTANT_TOTAL_TIMEOUT_MS;
  const primaryMaxRetries =
    params.primaryMaxRetries ?? GEMINI_PRIMARY_MAX_RETRIES;
  const fallbackMaxRetries =
    params.fallbackMaxRetries ?? GEMINI_FALLBACK_MAX_RETRIES;
  const baseDelayMs = params.baseDelayMs ?? GEMINI_RETRY_BASE_DELAY_MS;
  const jitterMaxMs = params.jitterMaxMs ?? GEMINI_RETRY_JITTER_MAX_MS;
  const sleep =
    params.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = params.random ?? Math.random;
  const now = params.now ?? (() => Date.now());
  const logger = params.logger ?? logGeminiAttemptEvent;

  const preFirstTokenDeadlineAtMs =
    now() + Math.max(firstTokenTimeoutMs, totalTimeoutMs);
  const delaysMs: number[] = [];
  let totalAttempts = 0;

  const runSingleAttempt = async (
    model: string,
    attemptFirstTokenTimeoutMs: number
  ): Promise<SingleStreamAttemptResult> => {
    const attemptStartedAtMs = now();
    const controller = new AbortController();
    let timedOut = false;
    let timeoutMode: 'first_token' | 'idle' = 'first_token';
    let streamStarted = false;
    let msToFirstToken: number | null = null;

    const onExternalAbort = () => controller.abort();
    if (params.externalSignal) {
      if (params.externalSignal.aborted) {
        controller.abort();
      } else {
        params.externalSignal.addEventListener('abort', onExternalAbort, {
          once: true,
        });
      }
    }

    let activeTimer: ReturnType<typeof setTimeout> | undefined;
    let rejectTimeout!: (reason?: unknown) => void;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      rejectTimeout = reject;
    });

    const armTimer = (ms: number, mode: 'first_token' | 'idle') => {
      if (activeTimer) clearTimeout(activeTimer);
      if (!Number.isFinite(ms) || ms <= 0) return;
      activeTimer = setTimeout(() => {
        timedOut = true;
        timeoutMode = mode;
        controller.abort();
        rejectTimeout(
          Object.assign(
            new AssistantTimeoutError(
              mode === 'first_token'
                ? `Model ${model} first-token timed out after ${ms}ms`
                : `Model ${model} stream idle timed out after ${ms}ms`
            ),
            {
              hasStartedStreaming: streamStarted,
              msToFirstToken,
              timeoutMode: mode,
            }
          )
        );
      }, ms);
    };

    armTimer(attemptFirstTokenTimeoutMs, 'first_token');

    let accumulated = '';
    let emittedLength = 0;

    const consumeStream = (async (): Promise<SingleStreamAttemptResult> => {
      const stream = await params.createStream({
        model,
        signal: controller.signal,
        thinkingLevel: getAssistantThinkingConfig(model).thinkingLevel,
      });

      for await (const chunk of stream) {
        if (controller.signal.aborted) {
          throw Object.assign(
            timedOut
              ? new AssistantTimeoutError(
                  timeoutMode === 'first_token'
                    ? `Model ${model} first-token timed out after ${attemptFirstTokenTimeoutMs}ms`
                    : `Model ${model} stream idle timed out after ${idleTimeoutMs}ms`
                )
              : new Error('Client aborted request'),
            {
              hasStartedStreaming: streamStarted,
              msToFirstToken,
              ...(timedOut ? { timeoutMode } : {}),
            }
          );
        }

        const delta = extractNonThoughtAnswerDelta(chunk);
        if (!delta) {
          continue;
        }

        accumulated += delta;

        if (!streamStarted) {
          if (!hasRealAnswerText(accumulated)) {
            continue;
          }

          const deltaToEmit = accumulated.slice(emittedLength);
          const wrote = params.onChunk(deltaToEmit, accumulated, model, {
            isFirstAnswerChunk: true,
          });
          if (wrote !== false) {
            emittedLength = accumulated.length;
            streamStarted = true;
            msToFirstToken = Math.max(0, now() - attemptStartedAtMs);
            armTimer(idleTimeoutMs, 'idle');
          }
        } else {
          armTimer(idleTimeoutMs, 'idle');
          const deltaToEmit = accumulated.slice(emittedLength);
          const wrote = params.onChunk(deltaToEmit, accumulated, model, {
            isFirstAnswerChunk: false,
          });
          if (wrote !== false) {
            emittedLength = accumulated.length;
          }
        }
      }

      if (!hasRealAnswerText(accumulated)) {
        throw Object.assign(new Error('Empty response stream (no answer text)'), {
          status: 503,
          hasStartedStreaming: streamStarted,
          msToFirstToken,
        });
      }

      return {
        text: accumulated,
        streamStarted,
        msToFirstToken,
      };
    })();

    // Prevent unhandled rejections if timeoutPromise wins before consumeStream settles
    consumeStream.catch(() => undefined);

    try {
      return await Promise.race([consumeStream, timeoutPromise]);
    } catch (err) {
      if (timedOut) {
        throw Object.assign(
          new AssistantTimeoutError(
            timeoutMode === 'first_token'
              ? `Model ${model} first-token timed out after ${attemptFirstTokenTimeoutMs}ms`
              : `Model ${model} stream idle timed out after ${idleTimeoutMs}ms`
          ),
          {
            hasStartedStreaming: streamStarted,
            msToFirstToken,
            timeoutMode,
          }
        );
      }
      if (err && typeof err === 'object') {
        try {
          const rec = err as Record<string, unknown>;
          rec.hasStartedStreaming = streamStarted || Boolean(rec.hasStartedStreaming);
          if (rec.msToFirstToken === undefined) {
            rec.msToFirstToken = msToFirstToken;
          }
        } catch {
          // Ignore non-extensible error objects
        }
      }
      throw err;
    } finally {
      if (activeTimer) clearTimeout(activeTimer);
      if (params.externalSignal) {
        params.externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  };

  const runModelWithRetries = async (args: {
    model: string;
    maxRetries: number;
    usedFallback: boolean;
    enforcePreFirstTokenDeadline: boolean;
  }): Promise<{
    result?: SingleStreamAttemptResult;
    lastError?: unknown;
    lastClassified?: ClassifiedGeminiError;
    interruptedAfterStreamStarted: boolean;
    lastAttemptStreamStarted: boolean;
    lastAttemptMsToFirstToken: number | null;
  }> => {
    let lastError: unknown;
    let lastClassified: ClassifiedGeminiError | undefined;
    let lastAttemptStreamStarted = false;
    let lastAttemptMsToFirstToken: number | null = null;

    for (let retryIdx = 0; retryIdx <= args.maxRetries; retryIdx += 1) {
      if (params.externalSignal?.aborted) {
        throw new Error('Client aborted request');
      }

      let attemptFirstTokenTimeoutMs = firstTokenTimeoutMs;
      if (args.enforcePreFirstTokenDeadline) {
        const remainingBudgetMs = preFirstTokenDeadlineAtMs - now();
        if (remainingBudgetMs <= 0) {
          const capErr = Object.assign(
            new AssistantTimeoutError(
              `Assistant overall pre-first-token cap (${totalTimeoutMs}ms) reached before ${
                args.model
              } attempt ${retryIdx + 1}`
            ),
            {
              hasStartedStreaming: false,
              msToFirstToken: null,
              timeoutMode: 'first_token',
            }
          );
          return {
            lastError: capErr,
            lastClassified: classifyGeminiError(capErr),
            interruptedAfterStreamStarted: false,
            lastAttemptStreamStarted: false,
            lastAttemptMsToFirstToken: null,
          };
        }
        attemptFirstTokenTimeoutMs = Math.min(firstTokenTimeoutMs, remainingBudgetMs);
      }

      totalAttempts += 1;

      try {
        const result = await runSingleAttempt(args.model, attemptFirstTokenTimeoutMs);
        logger({
          event: 'gemini_attempt_success',
          model: args.model,
          modelUsed: args.model,
          attemptNumber: retryIdx + 1,
          httpStatus: 200,
          usedFallback: args.usedFallback,
          streamStarted: result.streamStarted,
          msToFirstToken: result.msToFirstToken,
        });
        return {
          result,
          interruptedAfterStreamStarted: false,
          lastAttemptStreamStarted: result.streamStarted,
          lastAttemptMsToFirstToken: result.msToFirstToken,
        };
      } catch (err) {
        if (params.externalSignal?.aborted) {
          throw err;
        }

        const classified = classifyGeminiError(err);
        const diagStatus = extractDiagnosticStatusFromError(err, classified.httpStatus);
        const rec =
          err && typeof err === 'object' ? (err as Record<string, unknown>) : undefined;
        const startedStreaming = Boolean(rec?.hasStartedStreaming);
        const errMsToFirstToken =
          typeof rec?.msToFirstToken === 'number' ? rec.msToFirstToken : null;
        const reason = formatAttemptFailureReason(err, diagStatus, classified);

        lastAttemptStreamStarted = startedStreaming;
        lastAttemptMsToFirstToken = errMsToFirstToken;

        logger({
          event: 'gemini_attempt_error',
          model: args.model,
          modelUsed: args.model,
          attemptNumber: retryIdx + 1,
          httpStatus: diagStatus,
          usedFallback: args.usedFallback,
          streamStarted: startedStreaming,
          msToFirstToken: errMsToFirstToken,
          reason,
          retryable: classified.retryable,
          ...(classified.retryable
            ? {}
            : { error: sanitizeRealErrorMessage(err, classified.userMessage) }),
        });

        // Non-retryable (400 / 401 / 403): show real error, log it, never retry or fallback
        if (!classified.retryable) {
          throw Object.assign(
            err instanceof Error ? err : new Error(classified.userMessage),
            {
              _nonRetryableClassified: classified,
              _nonRetryableDiagStatus: diagStatus,
              _usedFallback: args.usedFallback,
              _streamStarted: startedStreaming,
              _msToFirstToken: errMsToFirstToken,
              _reason: reason,
            }
          );
        }

        lastError = err;
        lastClassified = classified;

        // If real answer text was already sent on this model, do NOT re-retry the same model;
        // break out immediately so caller can emit { type: "reset" } and retry once on fallback.
        if (startedStreaming) {
          return {
            lastError,
            lastClassified,
            interruptedAfterStreamStarted: true,
            lastAttemptStreamStarted: true,
            lastAttemptMsToFirstToken: errMsToFirstToken,
          };
        }

        if (retryIdx < args.maxRetries) {
          const delayMs = computeExponentialBackoffDelayMs({
            retryIndex: retryIdx,
            baseDelayMs,
            jitterMaxMs,
            random,
          });
          if (args.enforcePreFirstTokenDeadline) {
            const remainingBeforeSleep = preFirstTokenDeadlineAtMs - now();
            if (delayMs >= remainingBeforeSleep) {
              break;
            }
          }
          delaysMs.push(delayMs);
          await sleep(delayMs);
        }
      }
    }

    return {
      lastError,
      lastClassified,
      interruptedAfterStreamStarted: false,
      lastAttemptStreamStarted,
      lastAttemptMsToFirstToken,
    };
  };

  let primaryStatus: number | 'network' | 'timeout' | 'unknown' = 'unknown';

  try {
    const primaryOutcome = await runModelWithRetries({
      model: primaryModel,
      maxRetries: primaryMaxRetries,
      usedFallback: false,
      enforcePreFirstTokenDeadline: true,
    });

    if (primaryOutcome.result) {
      return {
        fullText: primaryOutcome.result.text,
        modelUsed: primaryModel,
        usedFallback: false,
        attempts: totalAttempts,
        delaysMs,
        streamStarted: primaryOutcome.result.streamStarted,
        msToFirstToken: primaryOutcome.result.msToFirstToken,
      };
    }

    const primaryErr = primaryOutcome.lastError;
    const primaryClassified =
      primaryOutcome.lastClassified ?? classifyGeminiError(primaryErr);
    primaryStatus = extractDiagnosticStatusFromError(
      primaryErr,
      primaryClassified.httpStatus
    );
    const reason = getFallbackReasonFromError(primaryErr, primaryClassified);

    // Enforce pre-first-token cap ONLY when primary failed before real text arrived.
    // Once real text arrived (interruptedAfterStreamStarted), always reset client & retry fallback once.
    if (
      !primaryOutcome.interruptedAfterStreamStarted &&
      preFirstTokenDeadlineAtMs - now() <= 0
    ) {
      const busyClassified: ClassifiedGeminiError = {
        code: 'MODEL_UNAVAILABLE',
        httpStatus: 503,
        retryable: true,
        userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
      };
      logger({
        event: 'gemini_final_error',
        model: primaryModel,
        modelUsed: primaryModel,
        attemptNumber: totalAttempts,
        httpStatus: primaryStatus,
        usedFallback: false,
        streamStarted: false,
        msToFirstToken: null,
        reason: formatAttemptFailureReason(primaryErr, primaryStatus, primaryClassified),
        retryable: true,
        error: busyClassified.userMessage,
      });
      throw new GeminiExecutionError(busyClassified, totalAttempts, delaysMs, {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
      });
    }

        if (params.secondModel) {
      params.onFallbackReset?.(primaryModel, params.secondModel, reason);
      const secondOutcome = await runModelWithRetries({
        model: params.secondModel,
        maxRetries: 0,
        usedFallback: true,
        enforcePreFirstTokenDeadline: !primaryOutcome.interruptedAfterStreamStarted,
      });
      if (secondOutcome.result) {
        return {
          fullText: secondOutcome.result.text,
          modelUsed: params.secondModel,
          usedFallback: true,
          attempts: totalAttempts,
          delaysMs,
          fallbackReason: reason,
          streamStarted: secondOutcome.result.streamStarted,
          msToFirstToken: secondOutcome.result.msToFirstToken,
        };
      }
    }

    params.onFallbackReset?.(params.secondModel ?? primaryModel, fallbackModel, reason);

    const fallbackOutcome = await runModelWithRetries({
      model: fallbackModel,
      maxRetries: primaryOutcome.interruptedAfterStreamStarted ? 0 : fallbackMaxRetries,
      usedFallback: true,
      enforcePreFirstTokenDeadline: !primaryOutcome.interruptedAfterStreamStarted,
    });

    if (fallbackOutcome.result) {
      return {
        fullText: fallbackOutcome.result.text,
        modelUsed: fallbackModel,
        usedFallback: true,
        attempts: totalAttempts,
        delaysMs,
        fallbackReason: reason,
        streamStarted: fallbackOutcome.result.streamStarted,
        msToFirstToken: fallbackOutcome.result.msToFirstToken,
      };
    }

    const fbErr = fallbackOutcome.lastError;
    const fbClassified =
      fallbackOutcome.lastClassified ?? classifyGeminiError(fbErr);
    const fbStatus = extractDiagnosticStatusFromError(
      fbErr,
      fbClassified.httpStatus
    );
    const fbFailureReason = formatAttemptFailureReason(fbErr, fbStatus, fbClassified);

    if (isFallbackUnavailableError(fbErr)) {
      logger({
        event: 'gemini_final_error',
        model: fallbackModel,
        modelUsed: fallbackModel,
        attemptNumber: totalAttempts,
        httpStatus: fbStatus,
        usedFallback: true,
        streamStarted: fallbackOutcome.lastAttemptStreamStarted,
        msToFirstToken: fallbackOutcome.lastAttemptMsToFirstToken,
        reason: fbFailureReason,
        retryable: false,
        error: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE,
      });
      throw new GeminiExecutionError(
        {
          code: 'FALLBACK_UNAVAILABLE',
          httpStatus: 503,
          retryable: false,
          userMessage: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE,
        },
        totalAttempts,
        delaysMs,
        {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: fbStatus,
        }
      );
    }

    // Both primary and fallback failed -> "AI Service Temporarily Busy"
    const busyClassified: ClassifiedGeminiError = {
      code: 'MODEL_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    };
    logger({
      event: 'gemini_final_error',
      model: fallbackModel,
      modelUsed: fallbackModel,
      attemptNumber: totalAttempts,
      httpStatus: fbStatus,
      usedFallback: true,
      streamStarted: fallbackOutcome.lastAttemptStreamStarted,
      msToFirstToken: fallbackOutcome.lastAttemptMsToFirstToken,
      reason: fbFailureReason,
      retryable: true,
      error: busyClassified.userMessage,
    });
    throw new GeminiExecutionError(busyClassified, totalAttempts, delaysMs, {
      primaryModel,
      primaryStatus,
      fallbackAttempted: true,
      fallbackModel,
      fallbackStatus: fbStatus,
    });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      throw err;
    }
    if (params.externalSignal?.aborted) {
      throw err;
    }

    if (err && typeof err === 'object') {
      const rec = err as Record<string, unknown>;
      if (rec._nonRetryableClassified) {
        const nonRetryableClassified =
          rec._nonRetryableClassified as ClassifiedGeminiError;
        const usedFallback = Boolean(rec._usedFallback);
        const diagStatus = (rec._nonRetryableDiagStatus ??
          nonRetryableClassified.httpStatus) as
          | number
          | 'network'
          | 'timeout'
          | 'unknown';
        const nonRetryableStreamStarted = Boolean(rec._streamStarted);
        const nonRetryableMsToFirstToken =
          typeof rec._msToFirstToken === 'number' ? rec._msToFirstToken : null;
        const nonRetryableReason =
          typeof rec._reason === 'string' ? rec._reason : nonRetryableClassified.userMessage;

        // If a non-retryable failure occurred ONLY after fallback had already started from a post-stream reset,
        // Requirement 4 says fallback failure still surfaces Busy error cleanly; otherwise preserve real non-retryable error.
        logger({
          event: 'gemini_final_error',
          model: usedFallback ? fallbackModel : primaryModel,
          modelUsed: usedFallback ? fallbackModel : primaryModel,
          attemptNumber: totalAttempts,
          httpStatus: diagStatus,
          usedFallback,
          streamStarted: nonRetryableStreamStarted,
          msToFirstToken: nonRetryableMsToFirstToken,
          reason: nonRetryableReason,
          retryable: false,
          error: nonRetryableClassified.userMessage,
        });
        throw new GeminiExecutionError(
          nonRetryableClassified,
          totalAttempts,
          delaysMs,
          {
            primaryModel,
            primaryStatus: usedFallback ? primaryStatus : diagStatus,
            fallbackAttempted: usedFallback,
            fallbackModel: usedFallback ? fallbackModel : null,
            fallbackStatus: usedFallback ? diagStatus : null,
          }
        );
      }
    }

    const fallbackClassified = classifyGeminiError(err);
    throw new GeminiExecutionError(fallbackClassified, totalAttempts || 1, delaysMs);
  }
}

export function buildAssistantCacheKey(params: {
  question: string;
  language: Language;
  occupation?: string;
  history?: Array<{ role: string; text: string }>;
}): string {
  const normQ = (params.question || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const normOcc = (params.occupation || '').trim().toLowerCase();
  const lastTurn =
    Array.isArray(params.history) && params.history.length > 0
      ? params.history
          .slice(-2)
          .map((h) => `${h.role}:${(h.text || '').trim().slice(0, 120)}`)
          .join('|')
      : '';
  return `${params.language}::${normOcc}::${lastTurn}::${normQ}`;
}

export class TtlCache<T> {
  private readonly store = new Map<string, { value: T; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 300_000, maxEntries = 100) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (now >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, now = Date.now()): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: now + this.ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}

export function buildDefaultLazyGuidanceDetails(params: {
  language: Language;
  detectedInputScript?: 'en' | 'bn' | 'banglish';
  issueSummary: string;
  statutorySectionLabels?: string[];
}): AssistantMoreGuidanceDetails {
  const useBn = params.language !== 'en';

  const sectionHintEn =
    params.statutorySectionLabels && params.statutorySectionLabels.length > 0
      ? ` (${params.statutorySectionLabels.slice(0, 2).join(', ')})`
      : '';
  const sectionHintBn =
    params.statutorySectionLabels && params.statutorySectionLabels.length > 0
      ? ` (${params.statutorySectionLabels.slice(0, 2).join(', ')})`
      : '';

  if (useBn) {
    return {
      evidenceToPreserve: [
        'নিয়োগপত্র, পরিচয়পত্র (ID কার্ড) ও সার্ভিস বইয়ের ছবি বা কপি',
        'বেতন স্লিপ, ব্যাংক/মোবাইল ব্যাংকিং লেনদেন ও হাজিরা কার্ডের রেকর্ড',
        'সুপারভাইজার বা HR-এর সাথে মেসেজ, ইমেইল ও তারিখের লিখিত নোট',
      ],
      contactsAndAuthorities: [
        'প্রতিষ্ঠানের মানবসম্পদ (HR) বা ব্যবস্থাপনা বিভাগ (লিখিত আবেদন)',
        'কলকারখানা ও প্রতিষ্ঠান পরিদর্শন অধিদপ্তর (DIFE) হেল্পলাইন: ১৬৩৫৭',
        'জাতীয় আইনগত সহায়তা প্রদান সংস্থা (বিনামূল্যে আইনি পরামর্শ): ১৬৪৩০',
        'স্থানীয় শ্রম আদালত (প্রাথমিক সমাধান না হলে আনুষ্ঠানিক অভিযোগ)',
      ],
      communicationDraft: `বরাবর,\nমানবসম্পদ বিভাগ / ব্যবস্থাপক\n\nবিষয়: কর্মক্ষেত্রের প্রাপ্য অধিকার ও বকেয়া বিষয়ে আবেদন।\n\nমহোদয়,\nবিনীত নিবেদন এই যে, আমি আপনার প্রতিষ্ঠানে কর্মরত থাকাকালে আমার ${
        params.issueSummary || 'কর্মক্ষেত্রের প্রাপ্য অধিকার'
      }${sectionHintBn} সংক্রান্ত বিষয়টি এখনো নিষ্পত্তি হয়নি। অনুগ্রহ করে বিষয়টি পর্যালোচনা করে দ্রুত সমাধানের ব্যবস্থা গ্রহণ করার অনুরোধ জানাচ্ছি।\n\nধন্যবাদান্তে,\n[আপনার নাম ও পদবি]\n[তারিখ]`,
      furtherGuidanceTopics: [
        'DIFE-তে অভিযোগ করতে কী কী কাগজ লাগে?',
        'HR উত্তর না দিলে পরবর্তী আইনি পদক্ষেপ কী?',
      ],
    };
  }

  return {
    evidenceToPreserve: [
      'Appointment letter, employee ID card, and contract copies',
      'Payslips, salary bank/bKash statements, and attendance/overtime logs',
      'Screenshots of messages/emails with HR or supervisors and dated notes',
    ],
    contactsAndAuthorities: [
      'Employer HR / Management (written request with receipt or email copy)',
      'DIFE Helpline (Department of Inspection for Factories and Establishments): 16357',
      'National Legal Aid Services Organization (free legal help): 16430',
      'Local Labour Court (for formal claims if unresolved)',
    ],
    communicationDraft: `Subject: Request for Resolution Regarding Workplace Rights\n\nDear HR / Management,\n\nI am writing to respectfully bring to your attention the matter regarding: ${
      params.issueSummary || 'my workplace entitlements'
    }${sectionHintEn}. Kindly review my records and provide a written update and resolution at your earliest convenience.\n\nThank you,\n[Your Name & Employee ID]\n[Date]`,
    furtherGuidanceTopics: [
      'What documents do I need to file a DIFE complaint?',
      'What if HR does not respond to my written notice?',
    ],
  };
}
