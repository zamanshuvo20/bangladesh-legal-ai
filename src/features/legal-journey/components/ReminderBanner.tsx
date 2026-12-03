import {
  AlarmClock,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  REMINDER_SNOOZE_1H_MS,
  createDismissEntry,
  createSnoozeEntry,
  formatReminderStateLabel,
  formatReminderTime,
  getActiveReminders,
  getTomorrow9AmDhakaMs,
  pruneReminderDismissals,
  readReminderDismissals,
  writeReminderDismissals,
  type ActiveReminderItem,
  type ActiveReminderState,
  type ReminderDismissalMap,
} from '../journeyReminders';
import { formatDisplayDate } from '../journeyUtils';
import type { JourneyActivity } from '../types';

interface ReminderBannerProps {
  uid: string;
  activities: ReadonlyArray<JourneyActivity>;
  language: Language;
  mutating: boolean;
  onMarkDone: (activityId: string) => Promise<void>;
  onOpenActivity: (activity: JourneyActivity) => void;
}

const DEFAULT_VISIBLE_COUNT = 3;

function getStateBadgeClasses(state: ActiveReminderState): string {
  switch (state) {
    case 'overdue':
      return 'border-red-300 bg-red-100 text-red-900';
    case 'due':
      return 'border-amber-300 bg-amber-100 text-amber-900';
    default:
      return 'border-blue-200 bg-blue-50 text-blue-900';
  }
}

export function ReminderBanner({
  uid,
  activities,
  language,
  mutating,
  onMarkDone,
  onOpenActivity,
}: ReminderBannerProps) {
  const copy = JOURNEY_COPY[language];
  const rCopy = copy.reminders;

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [dismissals, setDismissals] = useState<ReminderDismissalMap>(() =>
    readReminderDismissals(uid)
  );
  const [expanded, setExpanded] = useState(false);
  const [snoozeTargetId, setSnoozeTargetId] = useState<string | null>(null);

  // Sync dismissals when uid changes
  useEffect(() => {
    setDismissals(readReminderDismissals(uid));
    setSnoozeTargetId(null);
    setExpanded(false);
  }, [uid]);

  // Keep current time fresh every 60s and on tab visibility change
  useEffect(() => {
    const refreshNow = () => setNowMs(Date.now());
    const intervalId = window.setInterval(refreshNow, 60_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Prune stale / removed / changed dismissal entries
  useEffect(() => {
    setDismissals((prev) => {
      const { next, changed } = pruneReminderDismissals(prev, activities);
      if (changed) {
        writeReminderDismissals(uid, next);
        return next;
      }
      return prev;
    });
  }, [uid, activities]);

  // Close snooze popover on Escape
  useEffect(() => {
    if (!snoozeTargetId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSnoozeTargetId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [snoozeTargetId]);

  const activeReminders = useMemo(
    () => getActiveReminders(activities, nowMs, dismissals),
    [activities, nowMs, dismissals]
  );

  if (activeReminders.length === 0) {
    return null;
  }

  const visibleReminders = expanded
    ? activeReminders
    : activeReminders.slice(0, DEFAULT_VISIBLE_COUNT);
  const hiddenCount = Math.max(0, activeReminders.length - DEFAULT_VISIBLE_COUNT);

  const handleDismiss = (item: ActiveReminderItem) => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    setSnoozeTargetId((prev) => (prev === item.activity.id ? null : prev));
    setDismissals((prev) => {
      const next: ReminderDismissalMap = {
        ...prev,
        [item.activity.id]: createDismissEntry(
          item.activity,
          item.state,
          currentNow
        ),
      };
      writeReminderDismissals(uid, next);
      return next;
    });
  };

  const handleSnooze = (item: ActiveReminderItem, snoozeUntilMs: number) => {
    setSnoozeTargetId(null);
    setDismissals((prev) => {
      const next: ReminderDismissalMap = {
        ...prev,
        [item.activity.id]: createSnoozeEntry(
          item.activity,
          item.state,
          snoozeUntilMs
        ),
      };
      writeReminderDismissals(uid, next);
      return next;
    });
  };

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label={rCopy.bannerAriaLabel}
      className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-white text-amber-800">
            <Bell className="h-4 w-4" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-bold text-navy-900 sm:text-base">
            {rCopy.bannerTitle}
          </h3>
        </div>
        <span className="inline-flex min-w-[28px] items-center justify-center rounded-md border border-amber-300 bg-white px-2 py-0.5 text-xs font-bold text-amber-900 tabular-nums">
          {activeReminders.length}
        </span>
      </div>

      <ul className="mt-3 divide-y divide-amber-200/80 rounded-lg border border-amber-200 bg-white">
        {visibleReminders.map((item) => {
          const { activity, state, eventMs } = item;
          const timeText = formatReminderTime(activity, language);
          const dateText = formatDisplayDate(activity.date, language);
          const stateLabel = formatReminderStateLabel(
            state,
            eventMs,
            nowMs,
            language
          );
          const isSnoozeOpen = snoozeTargetId === activity.id;

          return (
            <li key={activity.id} className="p-3.5 sm:p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-bold ${getStateBadgeClasses(
                        state
                      )}`}
                    >
                      {stateLabel}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {copy.types[activity.type]}
                    </span>
                  </div>

                  <p className="mt-1.5 text-sm font-semibold text-navy-900">
                    {activity.title}
                  </p>

                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                    <span>{dateText}</span>
                    {timeText && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {timeText} ({rCopy.dhakaTimeSuffix})
                        </span>
                      </>
                    )}
                    {activity.locationName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate font-sans">
                          {activity.locationName}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenActivity(activity)}
                    aria-label={`${rCopy.openAction}: ${activity.title}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{rCopy.openAction}</span>
                  </button>

                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void onMarkDone(activity.id)}
                    aria-label={`${rCopy.markDoneAction}: ${activity.title}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{rCopy.markDoneAction}</span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={isSnoozeOpen}
                    onClick={() =>
                      setSnoozeTargetId((prev) =>
                        prev === activity.id ? null : activity.id
                      )
                    }
                    aria-label={`${rCopy.snoozeAction}: ${activity.title}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <AlarmClock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{rCopy.snoozeAction}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDismiss(item)}
                    aria-label={`${rCopy.dismissAction}: ${activity.title}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{rCopy.dismissAction}</span>
                  </button>
                </div>
              </div>

              {isSnoozeOpen && (
                <div
                  role="dialog"
                  aria-label={`${rCopy.snoozeAction}: ${activity.title}`}
                  className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <span className="text-xs font-semibold text-slate-700">
                    {rCopy.snoozeDialogTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const currentNow = Date.now();
                      setNowMs(currentNow);
                      handleSnooze(item, currentNow + REMINDER_SNOOZE_1H_MS);
                    }}
                    className="min-h-[44px] rounded-lg border border-navy-900/20 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-50"
                  >
                    {rCopy.snooze1Hour}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const currentNow = Date.now();
                      setNowMs(currentNow);
                      handleSnooze(item, getTomorrow9AmDhakaMs(currentNow));
                    }}
                    className="min-h-[44px] rounded-lg border border-navy-900/20 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-50"
                  >
                    {rCopy.snoozeTomorrow9Am}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSnoozeTargetId(null)}
                    className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    {rCopy.snoozeCancel}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {hiddenCount > 0 && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100/70"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{rCopy.showLess}</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {[rCopy.showMorePrefix, String(hiddenCount), rCopy.showMoreSuffix]
                    .filter(Boolean)
                    .join(' ')}
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
