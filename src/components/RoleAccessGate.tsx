import { ArrowRight, Lock, Mail, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  registerWithEmail,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutFirebase,
} from '../services/authService';
import { getFirebaseIntegrationStatus } from '../services/firebaseReady';
import type { AppPage, UserRole } from '../types/legal';

interface RoleAccessGateProps {
  targetPage: AppPage;
  requiredRole: 'legal_professional' | 'admin';
  currentRole: UserRole;
  firebaseUser: User | null;
  onActivateDemoRole: (role: UserRole) => void;
  onReturnToWorker: () => void;
}

const PAGE_LABELS: Record<AppPage, string> = {
  landing: 'Home',
  faq: 'FAQ Library',
  act: 'Labour Act Browser',
  assistant: 'AI Legal Assistant',
  lawyer: 'Lawyer Validation Dashboard',
  admin: 'Admin Console',
};

export function RoleAccessGate({
  targetPage,
  requiredRole,
  currentRole,
  firebaseUser,
  onActivateDemoRole,
  onReturnToWorker,
}: RoleAccessGateProps) {
  const firebaseStatus = getFirebaseIntegrationStatus();
  const requiredLabel =
    requiredRole === 'admin' ? 'Administrator' : 'Legal Professional';

  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (!email.trim() || !password.trim()) {
      setAuthError('Email and password are required.');
      return;
    }

    setAuthLoading(true);
    try {
      if (authMode === 'signin') {
        await signInWithEmail(email.trim(), password);
      } else {
        const res = await registerWithEmail(
          email.trim(),
          password,
          displayName.trim()
        );
        setAuthNotice(
          res.verificationSent
            ? 'Account created with default Worker role. Please check your inbox and verify your email address.'
            : 'Account created with default Worker role.'
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in failed.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await resendVerificationEmail();
      setAuthNotice('Verification email sent. Check your inbox and reload.');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Failed to send verification email.'
      );
    }
  };

  return (
    <section className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">
              Firebase Access Control · Required Role: {requiredLabel}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-900">
              {PAGE_LABELS[targetPage]} Requires {requiredLabel} Authorization
            </h1>
          </div>
        </div>

        {/* Status if already signed in with Firebase Auth */}
        {firebaseUser ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm">
            <p className="font-semibold text-navy-900">
              Signed in as {firebaseUser.email}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Assigned Server Role:{' '}
              <span className="font-mono font-semibold text-navy-900">
                {currentRole}
              </span>{' '}
              · Email Verified:{' '}
              <span className="font-semibold">
                {firebaseUser.emailVerified ? 'Yes' : 'Pending'}
              </span>
            </p>

            {!firebaseUser.emailVerified && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-xs text-amber-800">
                  Verify your email before elevated role permissions take effect.
                </p>
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Resend Verification Email
                </button>
              </div>
            )}

            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Roles cannot be changed from the client. An Administrator must assign{' '}
              <code className="font-mono text-navy-900">{requiredRole}</code> to your UID (
              <code className="font-mono text-xs text-slate-700">
                {firebaseUser.uid}
              </code>
              ) in Cloud Firestore.
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void signOutFirebase()}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          /* Real Firebase Authentication Sign In / Register */
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <h2 className="text-sm font-semibold text-navy-900">
                Firebase Authentication
              </h2>
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signin'}
                  onClick={() => {
                    setAuthMode('signin');
                    setAuthError(null);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    authMode === 'signin'
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'register'}
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError(null);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    authMode === 'register'
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="mt-4 space-y-3">
              {authMode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter your name"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.org"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              {authError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {authError}
                </p>
              )}

              {authNotice && (
                <p className="text-xs font-medium text-emerald-700">
                  {authNotice}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="inline-flex items-center justify-center rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  {authLoading
                    ? 'Processing...'
                    : authMode === 'signin'
                    ? 'Sign In with Email'
                    : 'Create Worker Account'}
                </button>

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
                >
                  Sign In with Google
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
          <div className="flex items-start gap-2.5">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-slate-900">
                Project: {firebaseStatus.projectId} · Real RBAC Enforced
              </p>
              <p className="mt-1">
                The UI Preview option below is strictly for inspecting screen layouts in demonstration mode and does not grant Firebase or Gemini API authorization.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => onActivateDemoRole(requiredRole)}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-navy-900 whitespace-nowrap transition-colors hover:bg-slate-50"
          >
            UI Preview Only as {requiredLabel} (Demo)
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onReturnToWorker}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50"
          >
            Return to Public FAQ Library
          </button>
        </div>
      </div>
    </section>
  );
}
