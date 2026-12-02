import { AlertCircle, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Language } from '../../../types/legal';
import { useJourneyActivities } from '../hooks/useJourneyActivities';
import { JOURNEY_COPY } from '../i18n';
import {
  computeDashboardCounts,
  filterActivities,
  getLocalTodayDateString,
} from '../journeyUtils';
import type {
  CreateJourneyActivityInput,
  JourneyActivity,
  JourneyFilters,
} from '../types';
import { ActivityDetailModal } from './ActivityDetailModal';
import { ActivityFormModal } from './ActivityFormModal';
import { JourneyFiltersBar } from './JourneyFiltersBar';
import { JourneyHeader } from './JourneyHeader';
import { JourneySignInPrompt } from './JourneySignInPrompt';
import { JourneyTimeline } from './JourneyTimeline';

interface LegalJourneyPageProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  isAuthenticated: boolean;
  uid: string | null;
}

const DEFAULT_FILTERS: JourneyFilters = {
  searchQuery: '',
  status: 'all',
  type: 'all',
  priority: 'all',
  goalsOnly: false,
};

export function LegalJourneyPage({
  language,
  onLanguageChange,
  isAuthenticated,
  uid,
}: LegalJourneyPageProps) {
  const copy = JOURNEY_COPY[language];
  const {
    activities,
    loading,
    mutating,
    error,
    clearError,
    create,
    update,
    updateStatus,
    remove,
  } = useJourneyActivities(uid, isAuthenticated);

  const [filters, setFilters] = useState<JourneyFilters>(DEFAULT_FILTERS);
  const [formOpen, setFormOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<JourneyActivity | null>(
    null
  );
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(
    null
  );

  const todayDate = getLocalTodayDateString();

  const counts = useMemo(
    () => computeDashboardCounts(activities, todayDate),
    [activities, todayDate]
  );

  const filteredActivities = useMemo(
    () => filterActivities(activities, filters),
    [activities, filters]
  );

  const selectedActivity = useMemo(
    () => activities.find((item) => item.id === selectedActivityId) ?? null,
    [activities, selectedActivityId]
  );

  if (!isAuthenticated || !uid) {
    return (
      <JourneySignInPrompt
        language={language}
        onLanguageChange={onLanguageChange}
      />
    );
  }

  const openCreateModal = () => {
    setEditingActivity(null);
    setFormOpen(true);
  };

  const openEditModal = (activity: JourneyActivity) => {
    setSelectedActivityId(null);
    setEditingActivity(activity);
    setFormOpen(true);
  };

  const handleFormSubmit = async (input: CreateJourneyActivityInput) => {
    if (editingActivity) {
      await update(editingActivity.id, input);
    } else {
      await create(input);
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="space-y-6">
        <JourneyHeader
          language={language}
          counts={counts}
          onLanguageChange={onLanguageChange}
          onAddActivity={openCreateModal}
        />

        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">{copy.states.errorTitle}</p>
                <p className="mt-0.5 text-xs text-red-800">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearError}
              aria-label={copy.states.dismiss}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <JourneyFiltersBar
          language={language}
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(DEFAULT_FILTERS)}
        />

        {loading && activities.length === 0 ? (
          <div className="space-y-3" aria-label={copy.states.loading}>
            <p className="text-sm font-medium text-slate-500">
              {copy.states.loading}
            </p>
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-20 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-100"
              />
            ))}
          </div>
        ) : (
          <JourneyTimeline
            language={language}
            todayDate={todayDate}
            totalActivitiesCount={activities.length}
            filteredActivities={filteredActivities}
            onSelectActivity={(act) => setSelectedActivityId(act.id)}
            onAddActivity={openCreateModal}
            onResetFilters={() => setFilters(DEFAULT_FILTERS)}
          />
        )}
      </div>

      <ActivityFormModal
        open={formOpen}
        language={language}
        initialActivity={editingActivity}
        submitting={mutating}
        onClose={() => setFormOpen(false)}
        onSubmit={handleFormSubmit}
      />

      <ActivityDetailModal
        activity={selectedActivity}
        language={language}
        todayDate={todayDate}
        mutating={mutating}
        onClose={() => setSelectedActivityId(null)}
        onEdit={openEditModal}
        onUpdateStatus={updateStatus}
        onDelete={remove}
      />
    </section>
  );
}
