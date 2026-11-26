import { AlertTriangle, Loader2, MessageSquarePlus, Send } from 'lucide-react';
import { useState } from 'react';
import { LEGAL_DISCLAIMER_BN, LEGAL_DISCLAIMER_EN } from '../data/demoData';
import { queryLegalAssistant } from '../services/apiClient';
import { saveAiResponseToFirestore } from '../services/firestoreService';
import type {
  ChatMessage,
  ChatSessionSummary,
  Language,
  UserRole,
} from '../types/legal';
import { LegalDisclaimer } from './LegalDisclaimer';

interface AiAssistantPageProps {
  sessions: ChatSessionSummary[];
  onUpdateSessions: (sessions: ChatSessionSummary[]) => void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  userRole: UserRole;
  isFirebaseAuthenticated: boolean;
  userLabel: string;
  onRecordActivity: (action: string, target: string) => void;
}

const SAMPLE_PROMPTS: Record<Language, string[]> = {
  en: [
    'What notice period is required under Section 26 for termination of a permanent worker?',
    'How does Section 108 calculate overtime allowance for extra hours?',
    'What maternity protections apply under Sections 45 and 46?',
  ],
  bn: [
    '২৬ ধারা অনুযায়ী স্থায়ী শ্রমিকের চাকরি অবসানে কত দিনের নোটিশ প্রয়োজন?',
    '১০৮ ধারা অনুযায়ী ওভারটাইম ভাতা কীভাবে হিসাব করা হয়?',
    '৪৫ ও ৪৬ ধারায় প্রসূতি কল্যাণ সুবিধা কী কী?',
  ],
};

export function AiAssistantPage({
  sessions,
  onUpdateSessions,
  language,
  onLanguageChange,
  isFirebaseAuthenticated,
  userLabel,
  onRecordActivity,
}: AiAssistantPageProps) {
  const [activeSessionId, setActiveSessionId] = useState<string>(
    sessions[0]?.id ?? ''
  );
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  const handleNewSession = () => {
    const newId = `session-${Date.now()}`;
    const newSession: ChatSessionSummary = {
      id: newId,
      title:
        language === 'bn'
          ? 'নতুন শ্রম আইন গবেষণা'
          : 'New Labour Law Research Thread',
      updatedAt: 'Just now',
      messageCount: 0,
      messages: [],
    };
    onUpdateSessions([newSession, ...sessions]);
    setActiveSessionId(newId);
    setErrorMessage(null);
  };

  const handleSend = async (promptOverride?: string) => {
    const question = (promptOverride ?? inputText).trim();
    if (!question || isLoading || !activeSession) {
      return;
    }

    setErrorMessage(null);
    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      language,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
      text: question,
    };

    const updatedWithUser = sessions.map((session) =>
      session.id === activeSession.id
        ? {
            ...session,
            title:
              session.messages.length === 0
                ? question.slice(0, 64)
                : session.title,
            updatedAt: 'Just now',
            messageCount: session.messages.length + 1,
            messages: [...session.messages, userMessage],
          }
        : session
    );

    onUpdateSessions(updatedWithUser);
    if (!promptOverride) {
      setInputText('');
    }
    setIsLoading(true);

    try {
      const historyPayload = activeSession.messages.map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const reply = await queryLegalAssistant({
        question,
        language,
        history: historyPayload,
      });

      const assistantMessage: ChatMessage = {
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        language,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        text: reply.answer,
        citations: reply.citations,
        disclaimer:
          reply.disclaimer ||
          (language === 'bn' ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN),
        verificationStatus: 'pending_review',
      };

      onUpdateSessions(
        updatedWithUser.map((session) =>
          session.id === activeSession.id
            ? {
                ...session,
                updatedAt: 'Just now',
                messageCount: session.messages.length + 1,
                messages: [...session.messages, assistantMessage],
              }
            : session
        )
      );

      if (isFirebaseAuthenticated) {
        await saveAiResponseToFirestore({
          query: question,
          language,
          aiResponse: reply.answer,
          citedSections: reply.citations.map(
            (c) => `${c.chapterLabel} · ${c.sectionNumber}`
          ),
          authorLabel: userLabel,
        });
      }

      onRecordActivity(
        'Submitted AI research query',
        question.slice(0, 48) + (question.length > 48 ? '...' : '')
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach AI Legal Assistant service.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700">
            Authorized Legal Aid Workspace · Server-Side Gemini Research
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            AI Legal Research Assistant
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Query loaded excerpts of the Bangladesh Labour Act, 2006 in English or Bangla. Responses are saved to the lawyer validation queue when authenticated.
          </p>
        </div>

        <div
          role="group"
          aria-label="Assistant response language"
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
          UI Preview Only: Live AI queries require real Firebase Authentication with an authorized Legal Professional or Admin account because the backend verifies your Firebase ID token.
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Chat History */}
        <aside className="space-y-4 lg:col-span-4">
          <button
            type="button"
            onClick={handleNewSession}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-navy-900 bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            New Research Thread
          </button>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold tracking-wide text-slate-500">
              Research History
            </h2>
            <div className="mt-3 space-y-2">
              {sessions.map((session) => {
                const selected = session.id === activeSession?.id;
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => setActiveSessionId(session.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      selected
                        ? 'border-blue-700 bg-navy-50 text-navy-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="line-clamp-2 text-sm font-medium">
                      {session.title}
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-slate-500">
                      {session.updatedAt} · {session.messageCount} messages
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold tracking-wide text-slate-500">
              Sample Research Prompts
            </h2>
            <div className="mt-3 space-y-2">
              {SAMPLE_PROMPTS[language].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void handleSend(sample)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-left text-xs leading-relaxed text-slate-700 transition-colors hover:border-blue-700 hover:bg-white disabled:opacity-50"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Chat Interface */}
        <div
          role="region"
          aria-label="AI Legal Research Chat"
          className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8"
        >
          <div className="border-b border-slate-200 px-5 py-3.5 text-xs font-medium text-slate-600">
            AI Draft Mode · Grounded on Loaded Excerpts · Not Legally Verified
          </div>

          <div
            className="max-h-[430px] flex-1 space-y-5 overflow-y-auto p-5 sm:p-6"
            aria-live="polite"
          >
            {activeSession && activeSession.messages.length === 0 ? (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
                <p className="text-base font-semibold text-navy-900">
                  Start a Labour Act 2006 Research Query
                </p>
                <p className="mt-1.5 max-w-md text-sm text-slate-600">
                  Enter a legal question in English or Bangla below, or select a sample prompt on the left.
                </p>
              </div>
            ) : (
              activeSession?.messages.map((message) => (
                <article
                  key={message.id}
                  className={`rounded-xl border p-4 sm:p-5 ${
                    message.role === 'user'
                      ? 'ml-auto max-w-2xl border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-slate-50/60 text-slate-800'
                  }`}
                >
                  <p
                    className={`text-xs font-medium ${
                      message.role === 'user' ? 'text-blue-200' : 'text-slate-500'
                    }`}
                  >
                    {message.role === 'user'
                      ? `Legal Researcher · ${message.timestamp}`
                      : `AI Research Draft (Unverified) · ${message.timestamp}`}
                  </p>

                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
                    {message.text}
                  </p>

                  {message.citations && message.citations.length > 0 && (
                    <div className="mt-4 border-t border-slate-200 pt-3">
                      <p className="text-xs font-semibold text-navy-900">
                        Cited Statutory References
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                        {message.citations.map((cite, idx) => (
                          <li key={idx} className="leading-relaxed">
                            <span className="font-mono font-semibold text-blue-700">
                              {cite.sectionNumber}
                            </span>{' '}
                            · {cite.chapterLabel} — {cite.note}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {message.disclaimer && (
                    <p className="mt-3 border-t border-slate-200 pt-2.5 text-xs leading-relaxed text-slate-500">
                      {message.disclaimer}
                    </p>
                  )}
                </article>
              ))
            )}

            {isLoading && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                <Loader2
                  className="h-4 w-4 animate-spin text-blue-700"
                  aria-hidden="true"
                />
                <span>
                  Verifying Firebase authorization and querying server-side Gemini model...
                </span>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold">AI Research Request Blocked or Failed</p>
                  <p className="mt-1 text-xs leading-relaxed text-red-800">
                    {errorMessage}
                  </p>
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
              Ask a Bangladesh Labour Act 2006 question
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
                    ? 'বাংলাদেশ শ্রম আইন ২০০৬ সম্পর্কে আপনার প্রশ্ন লিখুন...'
                    : 'Enter a labour law research question in English or বাংলা...'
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
                    Researching...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Submit Query
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      <LegalDisclaimer language={language} className="mt-8" />
    </section>
  );
}
