import { AlertCircle, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Language } from '../../../types/legal';
import { useJourneyActivities } from '../hooks/useJourneyActivities';
import { useJourneyPeople } from '../hooks/useJourneyPeople';
import { useJourneyPlaces } from '../hooks/useJourneyPlaces';
import { useJourneyVisits } from '../hooks/useJourneyVisits';
import { JOURNEY_COPY } from '../i18n';
import {
  buildPrefillActivityFromVisit,
  computeDashboardCounts,
  filterActivities,
  filterPeople,
  filterPlaces,
  filterVisits,
  getLocalTodayDateString,
} from '../journeyUtils';
import type {
  CreateJourneyActivityInput,
  CreateJourneyPersonInput,
  CreateJourneyPlaceInput,
  CreateJourneyVisitInput,
  JourneyActivity,
  JourneyFilters,
  JourneyPerson,
  JourneyPersonFilters,
  JourneyPlace,
  JourneyPlaceFilters,
  JourneyTab,
  JourneyVisit,
  JourneyVisitFilters,
  UpdateJourneyActivityInput,
} from '../types';
import { ActivityDetailModal } from './ActivityDetailModal';
import { ActivityFormModal } from './ActivityFormModal';
import { DashboardView } from './DashboardView';
import { JourneyFiltersBar } from './JourneyFiltersBar';
import { JourneyHeader } from './JourneyHeader';
import { JourneySignInPrompt } from './JourneySignInPrompt';
import { JourneyTimeline } from './JourneyTimeline';
import { OverviewView } from './OverviewView';
import { PeopleView } from './PeopleView';
import { PersonDetailModal } from './PersonDetailModal';
import { PersonFormModal, type PersonPrefillDraft } from './PersonFormModal';
import { PlaceDetailModal } from './PlaceDetailModal';
import { PlaceFormModal } from './PlaceFormModal';
import { PlacesView } from './PlacesView';
import { VisitDetailModal } from './VisitDetailModal';
import {
  VisitFormModal,
  type SavePersonFromVisitDraft,
  type VisitPrefillDraft,
} from './VisitFormModal';
import { VisitHistoryView } from './VisitHistoryView';
import {
  VisitPostSaveModal,
  type PostSavePromptState,
} from './VisitPostSaveModal';

interface LegalJourneyPageProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  isAuthenticated: boolean;
  uid: string | null;
}

const DEFAULT_ACTIVITY_FILTERS: JourneyFilters = {
  searchQuery: '',
  status: 'all',
  type: 'all',
  priority: 'all',
  goalsOnly: false,
};

const DEFAULT_PLACE_FILTERS: JourneyPlaceFilters = {
  searchQuery: '',
  type: 'all',
};

const DEFAULT_VISIT_FILTERS: JourneyVisitFilters = {
  searchQuery: '',
  placeFilter: 'all',
  outcome: 'all',
  dateFrom: '',
  dateTo: '',
};

const DEFAULT_PERSON_FILTERS: JourneyPersonFilters = {
  searchQuery: '',
  relation: 'all',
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
    loading: activitiesLoading,
    mutating: activitiesMutating,
    error: activitiesError,
    clearError: clearActivitiesError,
    create: createActivity,
    update: updateActivity,
    updateStatus: updateActivityStatus,
    remove: removeActivity,
  } = useJourneyActivities(uid, isAuthenticated);

  const {
    places,
    loading: placesLoading,
    mutating: placesMutating,
    error: placesError,
    clearError: clearPlacesError,
    create: createPlace,
    update: updatePlace,
    remove: removePlace,
  } = useJourneyPlaces(uid, isAuthenticated);

  const {
    visits,
    loading: visitsLoading,
    mutating: visitsMutating,
    error: visitsError,
    clearError: clearVisitsError,
    create: createVisit,
    update: updateVisit,
    remove: removeVisit,
  } = useJourneyVisits(uid, isAuthenticated);

  const {
    people,
    loading: peopleLoading,
    mutating: peopleMutating,
    error: peopleError,
    clearError: clearPeopleError,
    create: createPerson,
    update: updatePerson,
    remove: removePerson,
  } = useJourneyPeople(uid, isAuthenticated);

  const [activeTab, setActiveTab] = useState<JourneyTab>('dashboard');

  const [activityFilters, setActivityFilters] = useState<JourneyFilters>(
    DEFAULT_ACTIVITY_FILTERS
  );
  const [placeFilters, setPlaceFilters] = useState<JourneyPlaceFilters>(
    DEFAULT_PLACE_FILTERS
  );
  const [visitFilters, setVisitFilters] = useState<JourneyVisitFilters>(
    DEFAULT_VISIT_FILTERS
  );
  const [peopleFilters, setPeopleFilters] = useState<JourneyPersonFilters>(
    DEFAULT_PERSON_FILTERS
  );

  // Activity modals
  const [activityFormOpen, setActivityFormOpen] = useState(false);
  const [editingActivity, setEditingActivity] =
    useState<JourneyActivity | null>(null);
  const [activityPrefillDraft, setActivityPrefillDraft] =
    useState<CreateJourneyActivityInput | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(
    null
  );

  // Place modals
  const [placeFormOpen, setPlaceFormOpen] = useState(false);
  const [editingPlace, setEditingPlace] = useState<JourneyPlace | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);

  // Visit modals
  const [visitFormOpen, setVisitFormOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState<JourneyVisit | null>(null);
  const [visitPrefillDraft, setVisitPrefillDraft] =
    useState<VisitPrefillDraft | null>(null);
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [postSavePrompt, setPostSavePrompt] =
    useState<PostSavePromptState | null>(null);
  const [linkedPersonOverride, setLinkedPersonOverride] = useState<{
    personId: string;
    name: string;
    role?: string;
  } | null>(null);

  // Person modals
  const [personFormOpen, setPersonFormOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<JourneyPerson | null>(
    null
  );
  const [personPrefillDraft, setPersonPrefillDraft] =
    useState<PersonPrefillDraft | null>(null);
  const [savingPersonFromVisit, setSavingPersonFromVisit] = useState(false);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);

  const todayDate = getLocalTodayDateString();

  const counts = useMemo(
    () => computeDashboardCounts(activities, todayDate),
    [activities, todayDate]
  );

  const filteredActivities = useMemo(
    () => filterActivities(activities, activityFilters),
    [activities, activityFilters]
  );

  const filteredPlaces = useMemo(
    () => filterPlaces(places, placeFilters),
    [places, placeFilters]
  );

  const filteredVisits = useMemo(
    () => filterVisits(visits, visitFilters),
    [visits, visitFilters]
  );

  const filteredPeople = useMemo(
    () => filterPeople(people, peopleFilters),
    [people, peopleFilters]
  );

  const selectedActivity = useMemo(
    () => activities.find((item) => item.id === selectedActivityId) ?? null,
    [activities, selectedActivityId]
  );

  const selectedPlace = useMemo(
    () => places.find((item) => item.id === selectedPlaceId) ?? null,
    [places, selectedPlaceId]
  );

  const selectedVisit = useMemo(
    () => visits.find((item) => item.id === selectedVisitId) ?? null,
    [visits, selectedVisitId]
  );

  const selectedPerson = useMemo(
    () => people.find((item) => item.id === selectedPersonId) ?? null,
    [people, selectedPersonId]
  );

  if (!isAuthenticated || !uid) {
    return (
      <JourneySignInPrompt
        language={language}
        onLanguageChange={onLanguageChange}
      />
    );
  }

  const combinedError =
    activitiesError || placesError || visitsError || peopleError;
  const clearAllErrors = () => {
    clearActivitiesError();
    clearPlacesError();
    clearVisitsError();
    clearPeopleError();
  };

  // Activity handlers
  const openCreateActivityModal = () => {
    setEditingActivity(null);
    setActivityPrefillDraft(null);
    setActivityFormOpen(true);
  };

  const openEditActivityModal = (activity: JourneyActivity) => {
    setSelectedActivityId(null);
    setActivityPrefillDraft(null);
    setEditingActivity(activity);
    setActivityFormOpen(true);
  };

  const handleActivityFormSubmit = async (
    input: CreateJourneyActivityInput | UpdateJourneyActivityInput
  ) => {
    if (editingActivity) {
      await updateActivity(
        editingActivity.id,
        input as UpdateJourneyActivityInput
      );
    } else {
      await createActivity(input as CreateJourneyActivityInput);
    }
  };

  // Place handlers
  const openCreatePlaceModal = () => {
    setEditingPlace(null);
    setPlaceFormOpen(true);
  };

  const openEditPlaceModal = (place: JourneyPlace) => {
    setSelectedPlaceId(null);
    setEditingPlace(place);
    setPlaceFormOpen(true);
  };

  const handlePlaceFormSubmit = async (input: CreateJourneyPlaceInput) => {
    if (editingPlace) {
      await updatePlace(editingPlace.id, input);
    } else {
      await createPlace(input);
    }
  };

  // Person handlers
  const openCreatePersonModal = (prefill?: PersonPrefillDraft) => {
    setEditingPerson(null);
    setPersonPrefillDraft(prefill ?? null);
    setSavingPersonFromVisit(false);
    setPersonFormOpen(true);
  };

  const openEditPersonModal = (person: JourneyPerson) => {
    setSelectedPersonId(null);
    setPersonPrefillDraft(null);
    setSavingPersonFromVisit(false);
    setEditingPerson(person);
    setPersonFormOpen(true);
  };

  const handleSavePersonFromVisit = (draft: SavePersonFromVisitDraft) => {
    setEditingPerson(null);
    setPersonPrefillDraft({
      name: draft.name,
      role: draft.role,
      placeId: draft.placeId,
      placeName: draft.placeName,
    });
    setSavingPersonFromVisit(true);
    setPersonFormOpen(true);
  };

  const handlePersonFormSubmit = async (input: CreateJourneyPersonInput) => {
    if (editingPerson) {
      await updatePerson(editingPerson.id, input);
      return;
    }

    const newPersonId = await createPerson(input);
    if (savingPersonFromVisit) {
      setLinkedPersonOverride({
        personId: newPersonId,
        name: input.name.trim(),
        role: input.role?.trim() || undefined,
      });
      setSavingPersonFromVisit(false);
    }
  };

  // Visit handlers
  const openCreateVisitModal = (prefill?: VisitPrefillDraft) => {
    setEditingVisit(null);
    setLinkedPersonOverride(null);
    setVisitPrefillDraft(prefill ?? null);
    setVisitFormOpen(true);
  };

  const openEditVisitModal = (visit: JourneyVisit) => {
    setSelectedVisitId(null);
    setLinkedPersonOverride(null);
    setVisitPrefillDraft(null);
    setEditingVisit(visit);
    setVisitFormOpen(true);
  };

  const handleRecordVisitFromActivity = (activity: JourneyActivity) => {
    setSelectedActivityId(null);
    openCreateVisitModal({
      placeName: activity.locationName ?? '',
      visitDate: activity.date,
      purpose: activity.visitPurpose ?? activity.title,
      activityId: activity.id,
    });
  };

  const handleRecordVisitFromPlace = (place: JourneyPlace) => {
    setSelectedPlaceId(null);
    openCreateVisitModal({
      placeId: place.id,
      placeName: place.name,
      visitDate: todayDate,
    });
  };

  const handleRecordVisitWithPerson = (person: JourneyPerson) => {
    setSelectedPersonId(null);
    openCreateVisitModal({
      placeId: person.placeId,
      placeName: person.placeName ?? '',
      visitDate: todayDate,
      personId: person.id,
      personMet: person.name,
      personRole: person.role,
    });
  };

  const handleVisitFormSubmit = async (input: CreateJourneyVisitInput) => {
    if (editingVisit) {
      await updateVisit(editingVisit.id, input);
      return;
    }

    await createVisit(input);

    const linkedActivity = input.activityId
      ? activities.find((a) => a.id === input.activityId)
      : undefined;
    const hasMarkDonePrompt =
      Boolean(linkedActivity) && linkedActivity?.status !== 'done';
    const hasNextActionPrompt = Boolean(input.nextAction?.trim());

    if (hasMarkDonePrompt || hasNextActionPrompt) {
      setPostSavePrompt({
        visit: {
          placeName: input.placeName.trim(),
          nextAction: input.nextAction?.trim() || undefined,
          visitDate: input.visitDate,
        },
        activityId: linkedActivity?.id,
        activityTitle: linkedActivity?.title,
        activityAlreadyDone: linkedActivity?.status === 'done',
      });
    }
  };

  const handleCreateFollowUpFromVisit = (
    visit: Pick<JourneyVisit, 'placeName' | 'nextAction' | 'visitDate'>
  ) => {
    setSelectedVisitId(null);
    setPostSavePrompt(null);
    setEditingActivity(null);
    setActivityPrefillDraft(buildPrefillActivityFromVisit(visit, todayDate));
    setActivityFormOpen(true);
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="space-y-6">
        <JourneyHeader
          language={language}
          activeTab={activeTab}
          counts={counts}
          placesCount={places.length}
          visitsCount={visits.length}
          peopleCount={people.length}
          onTabChange={setActiveTab}
          onLanguageChange={onLanguageChange}
          onAddActivity={openCreateActivityModal}
          onAddPlace={openCreatePlaceModal}
          onRecordVisit={() => openCreateVisitModal()}
          onAddPerson={() => openCreatePersonModal()}
        />

        {combinedError && (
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
                <p className="mt-0.5 text-xs text-red-800">{combinedError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearAllErrors}
              aria-label={copy.states.dismiss}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            uid={uid}
            language={language}
            loading={
              activitiesLoading || visitsLoading || placesLoading || peopleLoading
            }
            mutating={activitiesMutating}
            todayDate={todayDate}
            activities={activities}
            places={places}
            visits={visits}
            people={people}
            onAddActivity={openCreateActivityModal}
            onRecordVisit={() => openCreateVisitModal()}
            onAddPlace={openCreatePlaceModal}
            onAddPerson={() => openCreatePersonModal()}
            onSelectActivity={(act) => setSelectedActivityId(act.id)}
            onMarkActivityDone={(activityId) =>
              updateActivityStatus(activityId, 'done')
            }
            onSelectVisit={(visit) => setSelectedVisitId(visit.id)}
            onOpenVisitsTab={() => setActiveTab('visits')}
            onCreateFollowUpFromVisit={handleCreateFollowUpFromVisit}
          />
        )}

        {activeTab === 'overview' && (
          <OverviewView
            language={language}
            loading={activitiesLoading || visitsLoading}
            todayDate={todayDate}
            activities={activities}
            visits={visits}
            places={places}
            onSelectActivity={(act) => setSelectedActivityId(act.id)}
            onSelectPlace={(place) => setSelectedPlaceId(place.id)}
            onAddActivity={openCreateActivityModal}
            onRecordVisit={() => openCreateVisitModal()}
          />
        )}

        {activeTab === 'timeline' && (
          <>
            <JourneyFiltersBar
              language={language}
              filters={activityFilters}
              onChange={setActivityFilters}
              onReset={() => setActivityFilters(DEFAULT_ACTIVITY_FILTERS)}
            />

            {activitiesLoading && activities.length === 0 ? (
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
                onAddActivity={openCreateActivityModal}
                onResetFilters={() => setActivityFilters(DEFAULT_ACTIVITY_FILTERS)}
              />
            )}
          </>
        )}

        {activeTab === 'places' && (
          <PlacesView
            language={language}
            loading={placesLoading}
            places={places}
            filteredPlaces={filteredPlaces}
            visits={visits}
            filters={placeFilters}
            onFiltersChange={setPlaceFilters}
            onResetFilters={() => setPlaceFilters(DEFAULT_PLACE_FILTERS)}
            onAddPlace={openCreatePlaceModal}
            onSelectPlace={(place) => setSelectedPlaceId(place.id)}
          />
        )}

        {activeTab === 'visits' && (
          <VisitHistoryView
            language={language}
            loading={visitsLoading}
            visits={visits}
            filteredVisits={filteredVisits}
            places={places}
            filters={visitFilters}
            onFiltersChange={setVisitFilters}
            onResetFilters={() => setVisitFilters(DEFAULT_VISIT_FILTERS)}
            onRecordVisit={() => openCreateVisitModal()}
            onSelectVisit={(visit) => setSelectedVisitId(visit.id)}
          />
        )}

        {activeTab === 'people' && (
          <PeopleView
            language={language}
            loading={peopleLoading}
            people={people}
            filteredPeople={filteredPeople}
            visits={visits}
            filters={peopleFilters}
            onFiltersChange={setPeopleFilters}
            onResetFilters={() => setPeopleFilters(DEFAULT_PERSON_FILTERS)}
            onAddPerson={() => openCreatePersonModal()}
            onSelectPerson={(person) => setSelectedPersonId(person.id)}
          />
        )}
      </div>

      <ActivityFormModal
        open={activityFormOpen}
        language={language}
        initialActivity={editingActivity}
        prefillDraft={activityPrefillDraft}
        places={places}
        submitting={activitiesMutating}
        onClose={() => {
          setActivityFormOpen(false);
          setActivityPrefillDraft(null);
        }}
        onSubmit={handleActivityFormSubmit}
      />

      <ActivityDetailModal
        activity={selectedActivity}
        language={language}
        todayDate={todayDate}
        mutating={activitiesMutating}
        onClose={() => setSelectedActivityId(null)}
        onEdit={openEditActivityModal}
        onRecordVisit={handleRecordVisitFromActivity}
        onUpdateStatus={updateActivityStatus}
        onDelete={removeActivity}
      />

      <PlaceFormModal
        open={placeFormOpen}
        language={language}
        initialPlace={editingPlace}
        submitting={placesMutating}
        onClose={() => setPlaceFormOpen(false)}
        onSubmit={handlePlaceFormSubmit}
      />

      <PlaceDetailModal
        place={selectedPlace}
        visits={visits}
        people={people}
        language={language}
        mutating={placesMutating}
        onClose={() => setSelectedPlaceId(null)}
        onEdit={openEditPlaceModal}
        onDelete={removePlace}
        onRecordVisitHere={handleRecordVisitFromPlace}
        onSelectVisit={(visit) => {
          setSelectedPlaceId(null);
          setSelectedVisitId(visit.id);
        }}
        onSelectPerson={(person) => {
          setSelectedPlaceId(null);
          setSelectedPersonId(person.id);
        }}
      />

      <VisitFormModal
        open={visitFormOpen}
        language={language}
        places={places}
        people={people}
        initialVisit={editingVisit}
        prefillDraft={visitPrefillDraft}
        linkedPersonOverride={linkedPersonOverride}
        pauseEscape={personFormOpen}
        submitting={visitsMutating}
        onClose={() => {
          setVisitFormOpen(false);
          setVisitPrefillDraft(null);
          setLinkedPersonOverride(null);
        }}
        onSubmit={handleVisitFormSubmit}
        onSavePersonFromVisit={handleSavePersonFromVisit}
      />

      <VisitDetailModal
        visit={selectedVisit}
        language={language}
        mutating={visitsMutating}
        onClose={() => setSelectedVisitId(null)}
        onEdit={openEditVisitModal}
        onDelete={removeVisit}
        onCreateFollowUpFromVisit={handleCreateFollowUpFromVisit}
      />

      <PersonFormModal
        open={personFormOpen}
        language={language}
        places={places}
        initialPerson={editingPerson}
        prefillDraft={personPrefillDraft}
        submitting={peopleMutating}
        onClose={() => {
          setPersonFormOpen(false);
          setPersonPrefillDraft(null);
          setSavingPersonFromVisit(false);
        }}
        onSubmit={handlePersonFormSubmit}
      />

      <PersonDetailModal
        person={selectedPerson}
        visits={visits}
        language={language}
        mutating={peopleMutating}
        onClose={() => setSelectedPersonId(null)}
        onEdit={openEditPersonModal}
        onDelete={removePerson}
        onRecordVisitWithPerson={handleRecordVisitWithPerson}
        onSelectVisit={(visit) => {
          setSelectedPersonId(null);
          setSelectedVisitId(visit.id);
        }}
      />

      {postSavePrompt && (
        <VisitPostSaveModal
          state={postSavePrompt}
          language={language}
          mutating={activitiesMutating}
          onClose={() => setPostSavePrompt(null)}
          onMarkActivityDone={async (actId) => {
            await updateActivityStatus(actId, 'done');
          }}
          onCreateFollowUp={handleCreateFollowUpFromVisit}
        />
      )}
    </section>
  );
}
