import { CheckCircle2, Mail, Trash2, User as UserIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  resendVerificationEmail,
  signOutFirebase,
} from '../services/authService';
import type {
  AppPage,
  LetterVerificationRequest,
  UserProfile,
} from '../types/legal';
import { MyVerificationRequestsList } from './lawyer/MyVerificationRequestsList';

interface UserProfilePageProps {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  conversationCount: number;
  verificationRequests?: LetterVerificationRequest[];
  onSaveProfile: (updates: {
    displayName?: string;
    occupation?: string;
  }) => Promise<void>;
  onClearAllConversations: () => Promise<void>;
  onNavigate: (page: AppPage) => void;
}

const OCCUPATION_OPTIONS = [
  '',
  'Garment / Factory Worker',
  'Shop / Retail / Service Employee',
  'Office / Private Company Employee',
  'Transport / Construction Worker',
  'Student / Researcher',
  'Lawyer / Legal Aid Volunteer',
  'Other',
];

export function UserProfilePage({
  firebaseUser,
  userProfile,
  conversationCount,
  verificationRequests = [],
  onSaveProfile,
  onClearAllConversations,
  onNavigate,
}: UserProfilePageProps) {
  const [displayName, setDisplayName] = useState(
    userProfile?.displayName ?? firebaseUser?.displayName ?? ''
  );
  const [occupation, setOccupation] = useState(userProfile?.occupation ?? '');
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(userProfile?.displayName ?? firebaseUser?.displayName ?? '');
    setOccupation(userProfile?.occupation ?? '');
  }, [userProfile, firebaseUser]);

  if (!firebaseUser || !userProfile) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        occupation: occupation.trim(),
      });
      setStatusMessage('Profile details updated.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update profile.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResend = async () => {
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await resendVerificationEmail();
      setStatusMessage('Verification email sent. Please check your inbox.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to send verification email.'
      );
    }
  };

  const handleClearConversations = async () => {
    setClearing(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await onClearAllConversations();
      setConfirmClear(false);
      setStatusMessage('All saved AI conversations have been cleared.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to clear conversation history.'
      );
    } finally {
      setClearing(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-blue-700">
          Account Settings &amp; Privacy
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
          My Account &amp; Profile
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Manage your profile details and personal AI conversation history. Optional occupation context only helps the assistant tailor examples—every user has full AI Assistant access.
        </p>
      </div>

      <div className="mt-8 space-y-6">
        {/* Account Overview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
                <UserIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-navy-900">
                  {firebaseUser.email}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-navy-900">
                    {userProfile.role === 'admin'
                      ? 'Administrator'
                      : userProfile.role === 'lawyer'
                      ? 'Approved Lawyer'
                      : 'Standard User'}
                  </span>
                  {firebaseUser.emailVerified ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Email Verified
                    </span>
                  ) : (
                    <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                      Email Verification Optional for Standard Users
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!firebaseUser.emailVerified && (
                <button
                  type="button"
                  onClick={() => void handleResend()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Resend Verification
                </button>
              )}
              <button
                type="button"
                onClick={() => void signOutFirebase()}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>

        {/* Editable Profile Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-200 bg-white p-6"
        >
          <h2 className="text-base font-semibold text-navy-900">
            Personal Details
          </h2>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="profile-display-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="profile-occupation"
                className="block text-xs font-semibold text-slate-700"
              >
                Occupation / Work Role (Optional)
              </label>
              <select
                id="profile-occupation"
                value={
                  OCCUPATION_OPTIONS.includes(occupation) ? occupation : 'Other'
                }
                onChange={(e) => setOccupation(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {OCCUPATION_OPTIONS.map((item) => (
                  <option key={item || 'none'} value={item}>
                    {item || 'Prefer not to say'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {statusMessage && (
            <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {statusMessage}
            </p>
          )}

          {errorMessage && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              {errorMessage}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              Go to AI Assistant
            </button>
          </div>
        </form>

        {/* Conversation History Management */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-navy-900">
                Saved AI Conversations
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                You currently have{' '}
                <span className="font-semibold tabular-nums text-navy-900">
                  {conversationCount}
                </span>{' '}
                saved conversation thread{conversationCount === 1 ? '' : 's'} linked to your account.
              </p>
            </div>

            {!confirmClear ? (
              <button
                type="button"
                disabled={conversationCount === 0 || clearing}
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear All History
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClearConversations()}
                  className="rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {clearing ? 'Clearing...' : 'Confirm Clear All'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* User's Complaint Letter Verification Requests */}
        <MyVerificationRequestsList requests={verificationRequests} />
      </div>
    </section>
  );
}
