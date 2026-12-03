import {
  AlertTriangle,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Edit3,
  MapPin,
  PlayCircle,
  Target,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  formatDisplayDate,
  formatDisplayTime,
  isActivityOverdue,
} from '../journeyUtils';
import type { JourneyActivity, JourneyStatus } from '../types';
import {
  ActivityTypeIcon,
  getPriorityTextClasses,
  getStatusBadgeClasses,
} from './JourneyTimeline';

interface ActivityDetailModalProps {
  activity: JourneyActivity | null;
  language: Language;
  todayDate: string;
  mutating: boolean;
  onClose: () => void;
  onEdit: (activity: JourneyActivity) => void;
  onRecordVisit: (activity: JourneyActivity) => void;
  onUpdateStatus: (activityId: string, status: JourneyStatus) => Promise<void>;
  onDelete: (activityId: string) => Promise<void>;
}

export function ActivityDetailModal({
  activity,
  language,
  todayDate,
  mutating,
  onClose,
  onEdit,
  onRecordVisit,
  onUpdateStatus,
  onDelete,
}: ActivityDetailModalProps) {
  const copy = JOURNEY_COPY[language];
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmingDelete(false);
    setActionError(null);
  }, [activity?.id]);

  useEffect(() => {
    if (!activity) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mutating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activity, mutating, onClose]);

  if (!activity) return null;

  const overdue = isActivityOverdue(activity, todayDate);
  const formattedDate = formatDisplayDate(activity.date, language);
  const formattedTime = formatDisplayTime(activity.time);

  const handleStatusClick = async (nextStatus: JourneyStatus) => {
    setActionError(null);
    try {
      await onUpdateStatus(activity.id, nextStatus);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.states.errorTitle
      );
    }
  };

  const handleConfirmDelete = async () => {
    setActionError(null);
    try {
      await onDelete(activity.id);
      onClose();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.states.errorTitle
      );
    }
  };

  const quickStatusActions: Array<{
    status: JourneyStatus;
    label: string;
    icon: typeof CheckCircle2;
  }> = [
    { status: 'done', label: copy.detail.markDone, icon: CheckCircle2 },
    {
      status: 'in_progress',
      label: copy.detail.markInProgress,
      icon: PlayCircle,
    },
    { status: 'missed', label: copy.detail.markMissed, icon: AlertTriangle },
    { status: 'cancelled', label: copy.detail.markCancelled, icon: XCircle },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      onClick={() => {
        if (!mutating) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="journey-detail-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
              <ActivityTypeIcon type={activity.type} className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  {copy.types[activity.type]}
                </span>
                {activity.isGoal && (
                  <span className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                    <Target className="h-3 w-3" aria-hidden="true" />
                    <span>{copy.badges.goal}</span>
                  </span>
                )}
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(
                    activity.status
                  )}`}
                >
                  {copy.statuses[activity.status]}
                </span>
              </div>
              <h2
                id="journey-detail-modal-title"
                className="mt-1 text-lg font-bold text-navy-900 sm:text-xl"
              >
                {activity.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={mutating}
            onClick={onClose}
            aria-label={copy.detail.close}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {overdue && (
            <div className="flex items-center gap-2.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{copy.badges.overdue}</span>
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-600">
              {copy.detail.quickStatusTitle}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {quickStatusActions.map(({ status, label, icon: Icon }) => {
                const isCurrent = activity.status === status;
                return (
                  <button
                    key={status}
                    type="button"
                    disabled={mutating || isCurrent}
                    onClick={() => void handleStatusClick(status)}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                      isCurrent
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    } disabled:opacity-70`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.detail.dateAndTime}</span>
              </p>
              <p className="mt-1 text-sm font-semibold text-navy-900 tabular-nums">
                {formattedDate}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                {formattedTime || copy.detail.noTimeSet}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-500">
                {copy.form.priorityLabel}
              </p>
              <p className={`mt-1 text-sm ${getPriorityTextClasses(activity.priority)}`}>
                {copy.priorities[activity.priority]}
              </p>
            </div>

            {(activity.locationName || activity.locationAddress) && (
              <div className="sm:col-span-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copy.detail.location}</span>
                </p>
                {activity.locationName && (
                  <p className="mt-1 text-sm font-semibold text-navy-900">
                    {activity.locationName}
                  </p>
                )}
                {activity.locationAddress && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    {activity.locationAddress}
                  </p>
                )}
              </div>
            )}

            {activity.visitPurpose && (
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-slate-500">
                  {copy.detail.purpose}
                </p>
                <p className="mt-1 text-sm text-slate-800">
                  {activity.visitPurpose}
                </p>
              </div>
            )}
          </div>

          {activity.instructions && (
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.detail.instructions}</span>
              </p>
              <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-800">
                {activity.instructions}
              </p>
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-600">
              {copy.detail.description}
            </p>
            <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700">
              {activity.description || copy.detail.noDescription}
            </p>
          </div>

          {actionError && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {actionError}
            </p>
          )}

          {confirmingDelete && (
            <div
              role="alertdialog"
              aria-labelledby="journey-delete-confirm-title"
              className="rounded-xl border border-red-300 bg-red-50 p-4"
            >
              <p
                id="journey-delete-confirm-title"
                className="text-sm font-bold text-red-900"
              >
                {copy.detail.deleteConfirmTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-red-800">
                {copy.detail.deleteConfirmBody}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[44px] rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {mutating ? copy.detail.deleting : copy.detail.confirmDelete}
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {copy.detail.cancelDelete}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            disabled={mutating || confirmingDelete}
            onClick={() => setConfirmingDelete(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{copy.detail.delete}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={mutating}
              onClick={() => onRecordVisit(activity)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              <span>{copy.visits.recordVisit}</span>
            </button>
            <button
              type="button"
              disabled={mutating}
              onClick={() => onEdit(activity)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              <span>{copy.detail.edit}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
