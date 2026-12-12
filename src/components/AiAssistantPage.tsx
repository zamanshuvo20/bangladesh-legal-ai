import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { LEGAL_DISCLAIMER_BN, LEGAL_DISCLAIMER_EN } from '../data/demoData';
import {
  fetchAssistantMoreGuidance,
  queryLegalAssistant,
} from '../services/apiClient';
import {
  detectExplicitEnglishRequest,
  resolveAssistantResponseLanguage,
  type AssistantMoreGuidanceDetails,
} from '../utils/assistantStreaming';
import {
  formatStatuteDocumentDisplayName,
  formatStatuteSectionHeading,
} from '../utils/citationVerification';
import {
  AssistantApiError,
  createInFlightSubmissionGuard,
  FRIENDLY_GENERIC_AI_ERROR_MESSAGE,
  FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
  type GeminiReliabilityErrorCode,
} from '../utils/geminiReliability';
import type {
  ChatMessage,
  ChatSessionSummary,
  Language,
  ThreeStageAiResponse,
} from '../types/legal';
import { LegalDisclaimer } from './LegalDisclaimer';

interface FailedAssistantRequest {
  sessionId: string;
  question: string;
  userMessage: ChatMessage;
  priorMessages: ChatMessage[];
  previousMessageCount: number;
  sessionTitle: string;
  language: Language;
  errorCode: GeminiReliabilityErrorCode;
  message: string;
  retryable: boolean;
}

interface AiAssistantPageProps {
  sessions: ChatSessionSummary[];
  activeSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onCreateNewSession: () => string;
  onUpdateSessions: (
    updater:
      | ChatSessionSummary[]
      | ((prev: ChatSessionSummary[]) => ChatSessionSummary[])
  ) => void;
  onSaveTurn?: (params: {
    conversationId: string;
    title: string;
    language: Language;
    previousMessageCount: number;
    userMessage: ChatMessage;
    assistantMessage: ChatMessage;
  }) => Promise<void>;
  onDeleteSession?: (sessionId: string) => Promise<void> | void;
  onClearAllSessions?: () => Promise<void> | void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  occupation?: string;
  isFirebaseAuthenticated: boolean;
  isAdmin?: boolean;
  userLabel: string;
  prefilledPrompt?: string | null;
  onConsumePrefilledPrompt?: () => void;
  onRecordActivity: (action: string, target: string) => void;
}

const SAMPLE_PROBLEMS: Record<
  Language,
  Array<{ label: string; prompt: string }>
> = {
  en: [
    {
      label: 'Unpaid overtime',
      prompt:
        'I work 10 hours a day at a garment factory, but my employer pays no extra overtime rate. What are my rights?',
    },
    {
      label: 'Sudden termination',
      prompt:
        'My employer fired me today without any written notice or compensation after 2 years of service.',
    },
    {
      label: 'Unpaid salary (Banglish)',
      prompt:
        'amar last month er beton ekhono dicche na, manager ajke kal ke bolche. What steps can I take?',
    },
    {
      label: 'Denied sick leave',
      prompt:
        'I have a doctor prescription for fever, but my supervisor refuses sick leave and threatens a salary cut.',
    },
  ],
  bn: [
    {
      label: 'বকেয়া ওভারটাইম',
      prompt:
        'আমি প্রতিদিন ১০ ঘণ্টা কাজ করি কিন্তু মালিক ওভারটাইম ভাতা দেয় না। শ্রম আইনে আমার কী অধিকার আছে?',
    },
    {
      label: 'নোটিশ ছাড়া চাকরিচ্যুতি',
      prompt:
        '২ বছর কাজ করার পর মালিক আমাকে কোনো লিখিত নোটিশ বা ক্ষতিপূরণ ছাড়াই হঠাৎ চাকরি থেকে বাদ দিয়েছে।',
    },
    {
      label: 'বেতন আটকে রাখা',
      prompt:
        'মাস শেষ হওয়ার পরও মালিক আমার গত মাসের বেতন আটকে রেখেছে। আমি কী করবো?',
    },
    {
      label: 'কারখানায় নিরাপত্তা ঝুঁকি',
      prompt:
        'আমাদের কারখানার জরুরি বের হওয়ার গেট তালা দেওয়া থাকে এবং রাসায়নিক ধোঁয়ায় শ্বাসকষ্ট হচ্ছে।',
    },
  ],
};

function ThreeStageAssistantCard({
  structured,
  fallbackText,
  disclaimer,
  userQuestion,
  onQuickPrompt,
  isLoading,
  isStreamingMessage,
  isAdmin,
  onLoadMoreGuidance,
}: {
  structured: ThreeStageAiResponse;
  fallbackText: string;
  disclaimer?: string;
  userQuestion?: string;
  onQuickPrompt: (q: string) => void;
  isLoading: boolean;
  isStreamingMessage?: boolean;
  isAdmin?: boolean;
  onLoadMoreGuidance?: () => Promise<AssistantMoreGuidanceDetails | void>;
}) {
  const [expandedMore, setExpandedMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);

  const cardLang: Language =
    structured.responseLanguage ??
    (detectExplicitEnglishRequest(userQuestion ?? '') ? 'en' : 'bn');
  const isBn = cardLang === 'bn';

  const handleCopyDraft = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const hasLoadedDetails =
    structured.stage3Act.evidenceToPreserve.length > 0 ||
    structured.stage3Act.contactsAndAuthorities.length > 0 ||
    Boolean(structured.stage3Act.communicationDraft) ||
    structured.stage3Act.furtherGuidanceTopics.length > 0;

  const handleToggleMore = async () => {
    const nextExpanded = !expandedMore;
    setExpandedMore(nextExpanded);
    if (nextExpanded && !hasLoadedDetails && onLoadMoreGuidance && !loadingMore) {
      setLoadingMore(true);
      try {
        await onLoadMoreGuidance();
      } finally {
        setLoadingMore(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      {structured.isUrgentSafety && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-3.5 text-xs text-red-900"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold text-red-900">
                {isBn ? 'জরুরি নিরাপত্তা অগ্রাধিকার' : 'Immediate Safety Priority'}
              </p>
              <p className="mt-1 leading-relaxed">
                {structured.urgentSafetyNotice ||
                  (isBn
                    ? 'আপনি বা আপনার সহকর্মীরা যদি তাৎক্ষণিক শারীরিক বিপদ, আগুন, তালাবদ্ধ দরজা বা সহিংসতার মুখোমুখি হন, আগে নিরাপদ স্থানে যান এবং জরুরি ৯৯৯ বা DIFE হেল্পলাইন ১৬৩৫৭ নম্বরে কল করুন।'
                    : 'If you or coworkers face immediate physical danger, fire, locked exits, or violence, move to safety first and call Emergency 999 or DIFE Helpline 16357.')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Stage 1: Understand */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-blue-700">
          {isBn
            ? '১. আপনার পরিস্থিতি বুঝে নেওয়া'
            : '1. Understand Your Situation'}
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
          {structured.stage1Understand.issueSummary || fallbackText}
        </p>
        {structured.stage1Understand.clarifyingQuestions.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-2.5">
            <p className="text-xs font-semibold text-navy-900">
              {isBn
                ? 'সহায়ক তথ্য যা আপনি জানাতে পারেন:'
                : 'Helpful Details You Can Share:'}
            </p>
            <div className="mt-1.5 space-y-1.5">
              {structured.stage1Understand.clarifyingQuestions
                .slice(0, 3)
                .map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isLoading}
                    onClick={() => onQuickPrompt(q)}
                    className="block w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-700 hover:border-blue-700 hover:bg-white disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Stage 2: Analyze */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-blue-700">
          {isBn
            ? '২. বাংলাদেশ শ্রম আইন অনুযায়ী অধিকার বিশ্লেষণ'
            : '2. Analyze Rights Under Bangladesh Labour Law'}
        </p>
        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
          {structured.stage2Analyze.plainExplanation}
        </p>

        {structured.stage2Analyze.statutoryBasis.length > 0 && (
          <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-navy-900">
              {isBn
                ? 'আইনি ভিত্তি (উদ্ধৃত আইন ও সহজ ব্যাখ্যা আলাদা রাখা হয়েছে)'
                : 'Statutory Basis (Quoted Law Kept Separate from Explanation)'}
            </p>
            {structured.stage2Analyze.statutoryBasis.map((basis, idx) => {
              const displayHeading = formatStatuteSectionHeading(basis, cardLang);
              const displayDocTitle = formatStatuteDocumentDisplayName(
                basis.actName,
                cardLang
              );
              const hasVerificationMeta = Boolean(
                basis.sectionId ||
                  basis.documentId ||
                  typeof basis.sourcePage === 'number' ||
                  basis.actName
              );
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-navy-900">
                        {displayHeading}
                      </span>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                        {displayDocTitle} ·{' '}
                        {basis.sourceType === 'verified_statute'
                          ? isBn
                            ? 'যাচাইকৃত'
                            : 'Verified'
                          : isBn
                          ? 'নমুনা'
                          : 'Demonstration'}
                      </p>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        basis.sourceType === 'verified_statute'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {basis.sourceType === 'verified_statute'
                        ? isBn
                          ? 'যাচাইকৃত'
                          : 'Verified'
                        : isBn
                        ? 'নমুনা উদ্ধৃতি'
                        : 'Demonstration Excerpt'}
                    </span>
                  </div>
                  <blockquote className="mt-2 border-l-2 border-blue-700 pl-2.5 font-serif text-xs italic leading-relaxed text-slate-700">
                    &ldquo;{basis.quotedText}&rdquo;
                  </blockquote>
                  {!isBn && basis.englishTranslation && (
                    <blockquote className="mt-1.5 border-l-2 border-slate-300 pl-2.5 font-serif text-xs italic leading-relaxed text-slate-600">
                      <span className="font-semibold text-slate-700 not-italic font-sans">Unofficial English Translation: </span>
                      &ldquo;{basis.englishTranslation}&rdquo;
                    </blockquote>
                  )}
                  <p className="mt-1.5 text-xs text-slate-700">
                    <span className="font-semibold text-navy-900">
                      {isBn ? 'কেন এটি গুরুত্বপূর্ণ: ' : 'Why this matters: '}
                    </span>
                    {basis.relevanceNote}
                  </p>
                  {isAdmin && hasVerificationMeta && (
                    <details className="mt-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600">
                      <summary className="cursor-pointer font-medium text-slate-700">
                        {isBn
                          ? 'উৎসের বিবরণ (যাচাইয়ের জন্য)'
                          : 'Source details (for verification)'}
                      </summary>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        {[
                          basis.sectionId
                            ? `${isBn ? 'ধারা আইডি' : 'Section ID'}: ${basis.sectionId}`
                            : '',
                          basis.documentId
                            ? `${isBn ? 'নথি আইডি' : 'Doc ID'}: ${basis.documentId}`
                            : '',
                          typeof basis.sourcePage === 'number'
                            ? `${isBn ? 'পৃষ্ঠা' : 'Page'} ${basis.sourcePage}`
                            : '',
                          basis.actName
                            ? `${isBn ? 'উৎস' : 'Source'}: ${basis.actName}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!isStreamingMessage &&
          structured.stage2Analyze.statutoryBasis.length === 0 &&
          Boolean(structured.stage2Analyze.uncertaintyAndGaps?.trim()) && (
            <p className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs leading-relaxed text-amber-900">
              {structured.stage2Analyze.uncertaintyAndGaps}
            </p>
          )}
      </div>

      {/* Stage 3: Act */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-blue-700">
          {isBn
            ? '৩. বাস্তবসম্মত পরবর্তী পদক্ষেপ (প্রথমে এই ২–৩টি কাজ করুন)'
            : '3. Practical Next Steps (Start With These 2–3 Actions)'}
        </p>

        <ol className="mt-2.5 space-y-2.5">
          {structured.stage3Act.initialActions.slice(0, 3).map((step, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs"
            >
              <p className="font-semibold text-navy-900">{step.title}</p>
              <p className="mt-1 leading-relaxed text-slate-700">{step.detail}</p>
            </li>
          ))}
        </ol>

        {!isStreamingMessage && (
          <div className="mt-3 border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={() => void handleToggleMore()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-navy-900"
            >
              {expandedMore ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  {isBn
                    ? 'প্রমাণ তালিকা, হেল্পলাইন ও খসড়া বার্তা লুকান'
                    : 'Hide Evidence Checklist, Helplines & Draft Message'}
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  {isBn
                    ? 'আরও নির্দেশনা: সংরক্ষণযোগ্য প্রমাণ, হেল্পলাইন ও নমুনা বার্তা'
                    : 'More Guidance: Evidence to Keep, Helplines & Sample Message'}
                </>
              )}
            </button>

            {expandedMore && (
              <div className="mt-3 space-y-3 text-xs text-slate-700">
                {loadingMore && !hasLoadedDetails && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
                    <span>
                      {isBn
                        ? 'প্রমাণ, হেল্পলাইন ও নমুনা বার্তা লোড হচ্ছে...'
                        : 'Loading evidence, helplines & sample message...'}
                    </span>
                  </div>
                )}

                {structured.stage3Act.evidenceToPreserve.length > 0 && (
                  <div>
                    <p className="font-semibold text-navy-900">
                      {isBn ? 'সংরক্ষণযোগ্য প্রমাণ:' : 'Evidence to Preserve:'}
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {structured.stage3Act.evidenceToPreserve.map((ev, i) => (
                        <li key={i}>{ev}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {structured.stage3Act.contactsAndAuthorities.length > 0 && (
                  <div>
                    <p className="font-semibold text-navy-900">
                      {isBn
                        ? 'সহায়ক যোগাযোগ ও কর্তৃপক্ষ:'
                        : 'Helpful Contacts & Authorities:'}
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {structured.stage3Act.contactsAndAuthorities.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {structured.stage3Act.communicationDraft && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-navy-900">
                        {isBn
                          ? 'ঐচ্ছিক লিখিত বার্তার খসড়া:'
                          : 'Optional Written Message Draft:'}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyDraft(
                            structured.stage3Act.communicationDraft ?? ''
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {copiedDraft ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-700" />
                            {isBn ? 'কপি হয়েছে' : 'Copied'}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            {isBn ? 'কপি করুন' : 'Copy'}
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                      {structured.stage3Act.communicationDraft}
                    </pre>
                  </div>
                )}

                {structured.stage3Act.furtherGuidanceTopics.length > 0 && (
                  <div>
                    <p className="font-semibold text-navy-900">
                      {isBn
                        ? 'পরবর্তী করণীয় সম্পর্কে জিজ্ঞাসা করুন:'
                        : 'Ask Follow-Up Guidance:'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {structured.stage3Act.furtherGuidanceTopics.map(
                        (topic, i) => (
                          <button
                            key={i}
                            type="button"
                            disabled={isLoading}
                            onClick={() => onQuickPrompt(topic)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs font-medium text-navy-900 hover:border-blue-700 hover:bg-white disabled:opacity-50"
                          >
                            {topic}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {(structured.disclaimer || disclaimer) && (
        <p className="border-t border-slate-200 pt-2.5 text-xs leading-relaxed text-slate-500">
          {structured.disclaimer ||
            disclaimer ||
            (isBn ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN)}
        </p>
      )}
    </div>
  );
}

export function AiAssistantPage({
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateNewSession,
  onUpdateSessions,
  onSaveTurn,
  onDeleteSession,
  onClearAllSessions,
  language,
  onLanguageChange,
  occupation,
  isFirebaseAuthenticated,
  isAdmin = false,
  userLabel,
  prefilledPrompt,
  onConsumePrefilledPrompt,
  onRecordActivity,
}: AiAssistantPageProps) {
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState<'searching' | 'writing' | null>(null);
  const [pendingResponseLanguage, setPendingResponseLanguage] =
    useState<Language | null>(null);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [failedRequest, setFailedRequest] =
    useState<FailedAssistantRequest | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const submissionGuardRef = useRef(createInFlightSubmissionGuard(800));

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  const activeFailedRequest =
    failedRequest && failedRequest.sessionId === activeSession?.id
      ? failedRequest
      : null;

  const latestStructuredAssistant = [...(activeSession?.messages ?? [])]
    .reverse()
    .find((m) => m.role === 'assistant' && m.structured);

  const activeResponseLanguage: Language =
    pendingResponseLanguage ??
    latestStructuredAssistant?.structured?.responseLanguage ??
    'bn';

  useEffect(() => {
    if (prefilledPrompt && prefilledPrompt.trim()) {
      setInputText(prefilledPrompt);
      onConsumePrefilledPrompt?.();
    }
  }, [prefilledPrompt, onConsumePrefilledPrompt]);

  const handleNewSession = () => {
    const newId = onCreateNewSession();
    onSelectSession(newId);
    setFailedRequest(null);
  };

  const handleLazyLoadMoreGuidance = async (
    sessionId: string,
    message: ChatMessage,
    questionForContext: string
  ) => {
    if (!message.structured) return;
    const cardLang =
      message.structured.responseLanguage ??
      resolveAssistantResponseLanguage(questionForContext);
    const details = await fetchAssistantMoreGuidance({
      question: questionForContext,
      issueSummary: message.structured.stage1Understand.issueSummary,
      language: cardLang,
      detectedLanguage: message.structured.detectedLanguage,
      statutorySections: message.structured.stage2Analyze.statutoryBasis.map(
        (b) => b.sectionNumber
      ),
    });

    onUpdateSessions((prev) =>
      prev.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              messages: session.messages.map((m) =>
                m.id === message.id && m.structured
                  ? {
                      ...m,
                      structured: {
                        ...m.structured,
                        stage3Act: {
                          ...m.structured.stage3Act,
                          evidenceToPreserve: details.evidenceToPreserve,
                          contactsAndAuthorities:
                            details.contactsAndAuthorities,
                          communicationDraft: details.communicationDraft,
                          furtherGuidanceTopics: details.furtherGuidanceTopics,
                        },
                      },
                    }
                  : m
              ),
            }
          : session
      )
    );
  };

  const executeAssistantRequest = async (params: {
    sessionId: string;
    question: string;
    userMessage: ChatMessage;
    priorMessages: ChatMessage[];
    previousMessageCount: number;
    sessionTitle: string;
    requestLanguage: Language;
  }) => {
    const {
      sessionId,
      question,
      userMessage,
      priorMessages,
      previousMessageCount,
      sessionTitle,
    } = params;

    const expectedResponseLang = resolveAssistantResponseLanguage(question);
    const draftAssistantId = `msg-${Date.now() + 1}-a`;
    let requestSucceeded = false;
    setFailedRequest(null);
    setIsLoading(true);
    setLoadingPhase('searching');
    setPendingResponseLanguage(expectedResponseLang);
    setStreamingMessageId(null);

    try {
      const historyPayload = priorMessages.map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const reply = await queryLegalAssistant(
        {
          question,
          language: expectedResponseLang,
          occupation,
          history: historyPayload,
        },
        {
          onStatus: (phase) => {
            setLoadingPhase(phase);
          },
          onReset: () => {
            setLoadingPhase('writing');
            setStreamingMessageId(null);
            onUpdateSessions((prev) =>
              prev.map((session) =>
                session.id === sessionId
                  ? {
                      ...session,
                      messageCount: priorMessages.length + 1,
                      messages: [...priorMessages, userMessage],
                    }
                  : session
              )
            );
          },
          onPartial: (partial) => {
            const hasVisibleText = Boolean(
              partial.stage1Understand.issueSummary ||
                partial.stage2Analyze.plainExplanation ||
                partial.stage3Act.initialActions.length > 0 ||
                partial.urgentSafetyNotice
            );
            if (!hasVisibleText) return;

            const partialLang = partial.responseLanguage ?? expectedResponseLang;
            setLoadingPhase('writing');
            setStreamingMessageId(draftAssistantId);

            const streamingMsg: ChatMessage = {
              id: draftAssistantId,
              conversationId: sessionId,
              role: 'assistant',
              language: partialLang,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
              text: `${partial.stage1Understand.issueSummary}\n\n${partial.stage2Analyze.plainExplanation}`.trim(),
              structured: partial,
            };

            onUpdateSessions((prev) =>
              prev.map((session) =>
                session.id === sessionId
                  ? {
                      ...session,
                      title: sessionTitle,
                      updatedAt: 'Just now',
                      messageCount: priorMessages.length + 2,
                      messages: [...priorMessages, userMessage, streamingMsg],
                    }
                  : session
              )
            );
          },
        }
      );

      const finalResponseLang: Language =
        reply.responseLanguage ?? expectedResponseLang;

      const assistantMessage: ChatMessage = {
        id: draftAssistantId,
        conversationId: sessionId,
        role: 'assistant',
        language: finalResponseLang,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        text: reply.answer,
        structured: reply,
        disclaimer:
          reply.disclaimer ||
          (finalResponseLang === 'bn'
            ? LEGAL_DISCLAIMER_BN
            : LEGAL_DISCLAIMER_EN),
      };

      setStreamingMessageId(null);

      onUpdateSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                title: sessionTitle,
                updatedAt: 'Just now',
                messageCount: priorMessages.length + 2,
                messages: [...priorMessages, userMessage, assistantMessage],
              }
            : session
        )
      );

      if (isFirebaseAuthenticated && onSaveTurn) {
        await onSaveTurn({
          conversationId: sessionId,
          title: sessionTitle,
          language: finalResponseLang,
          previousMessageCount,
          userMessage,
          assistantMessage,
        });
      }

      onRecordActivity(
        'Asked AI Legal Assistant',
        question.slice(0, 48) + (question.length > 48 ? '...' : '')
      );
      requestSucceeded = true;
      setInputText((prev) => (prev.trim() === question.trim() ? '' : prev));
    } catch (err) {
      setStreamingMessageId(null);
      onUpdateSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                messageCount: priorMessages.length + 1,
                messages: [...priorMessages, userMessage],
              }
            : session
        )
      );

      const isFallbackNetworkErr =
        !(err instanceof AssistantApiError) &&
        err instanceof Error &&
        (err.name === 'TypeError' ||
          err.name === 'AbortError' ||
          /fetch|network|timeout/i.test(err.message));

      const errorCode: GeminiReliabilityErrorCode =
        err instanceof AssistantApiError
          ? err.errorCode
          : isFallbackNetworkErr
          ? 'MODEL_UNAVAILABLE'
          : 'GEMINI_INTERNAL_ERROR';
      const retryable =
        err instanceof AssistantApiError ? err.retryable : isFallbackNetworkErr;
      const message =
        err instanceof AssistantApiError
          ? err.message
          : isFallbackNetworkErr
          ? FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
          : FRIENDLY_GENERIC_AI_ERROR_MESSAGE;

      setFailedRequest({
        sessionId,
        question,
        userMessage,
        priorMessages,
        previousMessageCount,
        sessionTitle,
        language: expectedResponseLang,
        errorCode,
        message,
        retryable,
      });
      setInputText((prev) => (prev.trim() ? prev : question));
    } finally {
      submissionGuardRef.current.release({
        clearDuplicateCooldown: !requestSucceeded,
      });
      setIsLoading(false);
      setLoadingPhase(null);
      setPendingResponseLanguage(null);
      setStreamingMessageId(null);
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const question = (promptOverride ?? inputText).trim();
    if (!question || isLoading || !submissionGuardRef.current.tryAcquire(question)) {
      return;
    }

    let targetSession = activeSession;
    if (!targetSession) {
      const createdId = onCreateNewSession();
      targetSession = {
        id: createdId,
        title: question.slice(0, 64),
        language,
        updatedAt: 'Just now',
        messageCount: 0,
        messages: [],
      };
    }

    const sessionId = targetSession.id;
    const isResendingSameFailedQuestion =
      failedRequest &&
      failedRequest.sessionId === sessionId &&
      failedRequest.question === question;

    const priorMessages = isResendingSameFailedQuestion
      ? failedRequest.priorMessages
      : targetSession.messages;
    const previousMessageCount = isResendingSameFailedQuestion
      ? failedRequest.previousMessageCount
      : targetSession.messageCount;
    const sessionTitle = isResendingSameFailedQuestion
      ? failedRequest.sessionTitle
      : priorMessages.length === 0
      ? question.slice(0, 64)
      : targetSession.title;

    const userMessage: ChatMessage = isResendingSameFailedQuestion
      ? failedRequest.userMessage
      : {
          id: `msg-${Date.now()}-u`,
          conversationId: sessionId,
          role: 'user',
          language,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          text: question,
        };

    if (!isResendingSameFailedQuestion) {
      onUpdateSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                title: sessionTitle,
                updatedAt: 'Just now',
                messageCount: priorMessages.length + 1,
                messages: [...priorMessages, userMessage],
              }
            : session
        )
      );
    }

    if (!promptOverride) {
      setInputText('');
    }

    await executeAssistantRequest({
      sessionId,
      question,
      userMessage,
      priorMessages,
      previousMessageCount,
      sessionTitle,
      requestLanguage: language,
    });
  };

  const handleRetryFailedRequest = async () => {
    if (
      !activeFailedRequest ||
      !activeFailedRequest.retryable ||
      isLoading ||
      !submissionGuardRef.current.tryAcquire(activeFailedRequest.question)
    ) {
      return;
    }

    await executeAssistantRequest({
      sessionId: activeFailedRequest.sessionId,
      question: activeFailedRequest.question,
      userMessage: activeFailedRequest.userMessage,
      priorMessages: activeFailedRequest.priorMessages,
      previousMessageCount: activeFailedRequest.previousMessageCount,
      sessionTitle: activeFailedRequest.sessionTitle,
      requestLanguage: activeFailedRequest.language,
    });
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700">
            {language === 'bn'
              ? 'বাংলাদেশ শ্রম আইন, ২০০৬ · বাংলা, English ও Banglish প্রশ্ন (উত্তর বাংলায়)'
              : 'Bangladesh Labour Act, 2006 · English, বাংলা & Banglish Input · Default Response in বাংলা'}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            AI Workplace Legal Assistant
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {language === 'bn'
              ? 'বাংলা, English বা Banglish-এ আপনার কর্মক্ষেত্রের প্রশ্ন লিখুন। ইংরেজিতে উত্তর চাই বলে উল্লেখ না করলে উত্তর সবসময় সহজ বাংলায় দেওয়া হবে।'
              : 'Ask any workplace question in English, বাংলা, or Banglish. Responses default to clear Bengali unless you explicitly ask for English.'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Interface and sample questions language"
          className="inline-flex self-start rounded-lg border border-slate-200 bg-slate-50 p-1"
        >
          <button
            type="button"
            onClick={() => onLanguageChange('en')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              language === 'en'
                ? 'bg-white text-navy-900 shadow-xs'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onLanguageChange('bn')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              language === 'bn'
                ? 'bg-white text-navy-900 shadow-xs'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            বাংলা
          </button>
        </div>
      </div>

      {!isFirebaseAuthenticated && (
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          UI Preview Mode: Sign in or create a free account to ask live questions with Gemini and save your private conversation history in Cloud Firestore.
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Chat History & Quick Examples */}
        <aside className="space-y-4 lg:col-span-4">
          <button
            type="button"
            onClick={handleNewSession}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-navy-900 bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            New Conversation
          </button>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold tracking-wide text-slate-500">
                My Conversations
              </h2>
              {sessions.length > 0 && onClearAllSessions && (
                <div>
                  {!confirmClearAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="text-[11px] font-medium text-slate-500 hover:text-red-700"
                    >
                      Clear All
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void onClearAllSessions();
                          setConfirmClearAll(false);
                        }}
                        className="text-[11px] font-semibold text-red-700 hover:underline"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="text-[11px] text-slate-500"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-3 space-y-2">
              {sessions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No conversations yet. Ask a workplace question to start.
                </p>
              ) : (
                sessions.map((session) => {
                  const selected = session.id === activeSession?.id;
                  return (
                    <div
                      key={session.id}
                      className={`flex items-start justify-between gap-2 rounded-lg border p-3 transition-colors ${
                        selected
                          ? 'border-blue-700 bg-navy-50 text-navy-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectSession(session.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="line-clamp-2 text-sm font-medium">
                          {session.title}
                        </p>
                        <p className="mt-1 text-xs tabular-nums text-slate-500">
                          {session.updatedAt} · {session.messageCount} messages
                        </p>
                      </button>
                      {onDeleteSession && (
                        <button
                          type="button"
                          aria-label={`Delete conversation ${session.title}`}
                          onClick={() => void onDeleteSession(session.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold tracking-wide text-slate-500">
              Common Workplace Questions
            </h2>
            <div className="mt-3 space-y-2">
              {SAMPLE_PROBLEMS[language].map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  disabled={isLoading}
                  onClick={() => setInputText(sample.prompt)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-left text-xs leading-relaxed text-slate-700 transition-colors hover:border-blue-700 hover:bg-white disabled:opacity-50"
                >
                  <span className="block font-semibold text-navy-900">
                    {sample.label}
                  </span>
                  <span className="mt-0.5 block text-slate-600">
                    {sample.prompt}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Chat Interface */}
        <div
          role="region"
          aria-label="AI Workplace Legal Chat"
          className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 text-xs font-medium text-slate-600">
            <span>
              3-Stage Practical Rights Guide · Understand → Analyze → Act
            </span>
            <span className="text-slate-500">Signed in as {userLabel}</span>
          </div>

          <div
            className="max-h-[600px] flex-1 space-y-5 overflow-y-auto p-5 sm:p-6"
            aria-live="polite"
          >
            {!activeSession || activeSession.messages.length === 0 ? (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
                <p className="text-base font-semibold text-navy-900">
                  Describe Your Workplace Situation
                </p>
                <p className="mt-1.5 max-w-md text-sm text-slate-600">
                  Type in English, বাংলা, or Banglish (for example: &ldquo;amar beton ekhono dicche na&rdquo;), or click a common question on the left.
                </p>
              </div>
            ) : (
              activeSession.messages.map((message, idx) => {
                const prevUserQuestion =
                  idx > 0 && activeSession.messages[idx - 1]?.role === 'user'
                    ? activeSession.messages[idx - 1].text
                    : message.structured?.stage1Understand.issueSummary ?? '';
                const msgCardLang: Language =
                  message.role === 'assistant' && message.structured
                    ? message.structured.responseLanguage ??
                      (detectExplicitEnglishRequest(prevUserQuestion)
                        ? 'en'
                        : 'bn')
                    : activeResponseLanguage;
                return (
                  <article
                    key={message.id}
                    className={`rounded-xl border p-4 sm:p-5 ${
                      message.role === 'user'
                        ? 'ml-auto max-w-2xl border-navy-900 bg-navy-900 text-white'
                        : 'border-slate-200 bg-slate-50/70 text-slate-800'
                    }`}
                  >
                    <p
                      className={`text-xs font-medium ${
                        message.role === 'user' ? 'text-blue-200' : 'text-slate-500'
                      }`}
                    >
                      {message.role === 'user'
                        ? msgCardLang === 'bn'
                          ? `আপনি · ${message.timestamp}`
                          : `You · ${message.timestamp}`
                        : msgCardLang === 'bn'
                        ? `বাংলাদেশ লিগ্যাল এআই নির্দেশনা · ${message.timestamp}`
                        : `Bangladesh Legal AI Guidance · ${message.timestamp}`}
                    </p>

                    {message.role === 'user' || !message.structured ? (
                      <>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
                          {message.text}
                        </p>
                        {message.disclaimer && (
                          <p className="mt-3 border-t border-slate-200 pt-2.5 text-xs leading-relaxed text-slate-500">
                            {message.disclaimer}
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="mt-3">
                        <ThreeStageAssistantCard
                          structured={message.structured}
                          fallbackText={message.text}
                          disclaimer={message.disclaimer}
                          userQuestion={prevUserQuestion}
                          onQuickPrompt={(q) => setInputText(q)}
                          isLoading={isLoading}
                          isStreamingMessage={message.id === streamingMessageId}
                          isAdmin={isAdmin}
                          onLoadMoreGuidance={() =>
                            handleLazyLoadMoreGuidance(
                              activeSession.id,
                              message,
                              prevUserQuestion
                            )
                          }
                        />
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {isLoading && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                <Loader2
                  className="h-4 w-4 animate-spin text-blue-700"
                  aria-hidden="true"
                />
                <span>
                  {loadingPhase === 'writing'
                    ? (pendingResponseLanguage ?? 'bn') === 'bn'
                      ? 'উত্তর লেখা হচ্ছে...'
                      : 'Writing answer...'
                    : (pendingResponseLanguage ?? 'bn') === 'bn'
                    ? 'যাচাইকৃত আইন খোঁজা হচ্ছে...'
                    : 'Searching verified law...'}
                </span>
              </div>
            )}

            {activeFailedRequest && (
              <div
                role="alert"
                className={`flex flex-col gap-3 rounded-xl border p-4 text-sm sm:flex-row sm:items-start sm:justify-between ${
                  activeFailedRequest.errorCode === 'DAILY_QUOTA_EXHAUSTED' ||
                  activeFailedRequest.errorCode === 'RATE_LIMIT_EXCEEDED' ||
                  activeFailedRequest.errorCode === 'FALLBACK_UNAVAILABLE'
                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      activeFailedRequest.errorCode === 'DAILY_QUOTA_EXHAUSTED' ||
                      activeFailedRequest.errorCode === 'RATE_LIMIT_EXCEEDED' ||
                      activeFailedRequest.errorCode === 'FALLBACK_UNAVAILABLE'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      {activeFailedRequest.errorCode === 'DAILY_QUOTA_EXHAUSTED'
                        ? language === 'bn'
                          ? 'দৈনিক ফ্রি AI সীমা পূর্ণ হয়েছে'
                          : 'Daily Free AI Usage Limit Reached'
                        : activeFailedRequest.errorCode === 'RATE_LIMIT_EXCEEDED'
                        ? language === 'bn'
                          ? 'প্রতি মিনিটের অনুরোধ সীমা পূর্ণ হয়েছে'
                          : 'Per-Minute Request Limit Reached'
                        : activeFailedRequest.errorCode === 'FALLBACK_UNAVAILABLE'
                        ? language === 'bn'
                          ? 'বিকল্প AI মডেল এখন উপলব্ধ নয়'
                          : 'Daily Limit Reached & Fallback Unavailable'
                        : activeFailedRequest.errorCode === 'MODEL_UNAVAILABLE'
                        ? language === 'bn'
                          ? 'AI সেবা সাময়িকভাবে ব্যস্ত'
                          : 'AI Service Temporarily Busy'
                        : 'Unable to Complete Request'}
                    </p>
                    <p
                      className={`mt-1 text-xs leading-relaxed ${
                        activeFailedRequest.errorCode === 'DAILY_QUOTA_EXHAUSTED' ||
                        activeFailedRequest.errorCode === 'RATE_LIMIT_EXCEEDED' ||
                        activeFailedRequest.errorCode === 'FALLBACK_UNAVAILABLE'
                          ? 'text-amber-900'
                          : 'text-red-800'
                      }`}
                    >
                      {activeFailedRequest.message}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {activeFailedRequest.retryable && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => void handleRetryFailedRequest()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      {language === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => setInputText(activeFailedRequest.question)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {language === 'bn' ? 'প্রশ্ন এডিট করুন' : 'Edit Question'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="border-t border-slate-200 p-4 sm:p-5"
          >
            <label htmlFor="assistant-query-input" className="sr-only">
              Describe your workplace problem in English, Bangla, or Banglish
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id="assistant-query-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={isLoading}
                placeholder={
                  language === 'bn'
                    ? 'আপনার কর্মক্ষেত্রের সমস্যা লিখুন (বাংলা, English বা Banglish)...'
                    : 'Describe your workplace issue in English, বাংলা, or Banglish...'
                }
                className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
              <button
                type="submit"
                disabled={isLoading || !inputText.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Ask Assistant
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      <LegalDisclaimer language={activeResponseLanguage} className="mt-8" />
    </section>
  );
}
