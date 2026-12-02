import { Lock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
} from '../../../services/authService';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';

interface JourneySignInPromptProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
}

export function JourneySignInPrompt({
  language,
  onLanguageChange,
}: JourneySignInPromptProps) {
  const copy = JOURNEY_COPY[language];
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password.trim()) {
      setError(
        language === 'bn'
          ? 'ইমেইল এবং পাসওয়ার্ড প্রয়োজন।'
          : 'Email and password are required.'
      );
      return;
    }

    setLoading(true);
    try {
      if (authMode === 'signin') {
        await signInWithEmail(email.trim(), password);
      } else {
        await registerWithEmail(
          email.trim(),
          password,
          displayName.trim() || undefined
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {copy.pageTitle}
            </span>
          </div>

          <div
            role="group"
            aria-label="Language toggle"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              aria-pressed={language === 'en'}
              className={`min-h-[36px] rounded-md px-3 text-xs font-semibold transition-colors ${
                language === 'en'
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('bn')}
              aria-pressed={language === 'bn'}
              className={`min-h-[36px] rounded-md px-3 text-xs font-semibold transition-colors ${
                language === 'bn'
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        <h1 className="mt-5 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
          {copy.signInTitle}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {copy.signInSubtitle}
        </p>

        <div className="mt-6">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogle()}
            className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-navy-900 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            {copy.signInGoogle}
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-200" />
            <span>{copy.signInDivider}</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'signin'}
              onClick={() => {
                setAuthMode('signin');
                setError(null);
              }}
              className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                authMode === 'signin'
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {copy.signInEmailTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'register'}
              onClick={() => {
                setAuthMode('register');
                setError(null);
              }}
              className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                authMode === 'register'
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {copy.registerTab}
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            {authMode === 'register' && (
              <div>
                <label
                  htmlFor="journey-auth-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.displayNameLabel}
                </label>
                <input
                  id="journey-auth-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="journey-auth-email"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.emailLabel}
              </label>
              <input
                id="journey-auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="journey-auth-password"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.passwordLabel}
              </label>
              <input
                id="journey-auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="******"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-50"
            >
              {loading
                ? copy.form.saving
                : authMode === 'signin'
                ? copy.signInSubmit
                : copy.registerSubmit}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
