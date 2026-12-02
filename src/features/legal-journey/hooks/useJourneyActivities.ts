import { useCallback, useEffect, useState } from 'react';
import {
  createActivity,
  deleteActivity,
  subscribeToActivities,
  updateActivity,
} from '../service';
import type {
  CreateJourneyActivityInput,
  JourneyActivity,
  JourneyStatus,
  UpdateJourneyActivityInput,
} from '../types';

export interface UseJourneyActivitiesResult {
  activities: JourneyActivity[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  create: (input: CreateJourneyActivityInput) => Promise<string>;
  update: (
    activityId: string,
    updates: UpdateJourneyActivityInput
  ) => Promise<void>;
  updateStatus: (activityId: string, status: JourneyStatus) => Promise<void>;
  remove: (activityId: string) => Promise<void>;
}

function formatUserFacingJourneyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
  } catch {
    // plain message
  }
  return raw || 'Unable to sync your legal journey right now.';
}

export function useJourneyActivities(
  uid: string | null,
  isAuthenticated: boolean
): UseJourneyActivitiesResult {
  const [activities, setActivities] = useState<JourneyActivity[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [mutating, setMutating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !uid) {
      setActivities([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToActivities(
      uid,
      (nextActivities) => {
        setActivities(nextActivities);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(formatUserFacingJourneyError(err));
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [uid, isAuthenticated]);

  const clearError = useCallback(() => setError(null), []);

  const create = useCallback(
    async (input: CreateJourneyActivityInput): Promise<string> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to save an activity.');
      }
      setMutating(true);
      setError(null);
      try {
        return await createActivity(uid, input);
      } catch (err) {
        const msg = formatUserFacingJourneyError(err);
        setError(msg);
        throw new Error(msg);
      } finally {
        setMutating(false);
      }
    },
    [uid, isAuthenticated]
  );

  const update = useCallback(
    async (
      activityId: string,
      updates: UpdateJourneyActivityInput
    ): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to update an activity.');
      }
      setMutating(true);
      setError(null);
      try {
        await updateActivity(uid, activityId, updates);
      } catch (err) {
        const msg = formatUserFacingJourneyError(err);
        setError(msg);
        throw new Error(msg);
      } finally {
        setMutating(false);
      }
    },
    [uid, isAuthenticated]
  );

  const updateStatus = useCallback(
    async (activityId: string, status: JourneyStatus): Promise<void> => {
      await update(activityId, { status });
    },
    [update]
  );

  const remove = useCallback(
    async (activityId: string): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to delete an activity.');
      }
      setMutating(true);
      setError(null);
      try {
        await deleteActivity(uid, activityId);
      } catch (err) {
        const msg = formatUserFacingJourneyError(err);
        setError(msg);
        throw new Error(msg);
      } finally {
        setMutating(false);
      }
    },
    [uid, isAuthenticated]
  );

  return {
    activities,
    loading,
    mutating,
    error,
    clearError,
    create,
    update,
    updateStatus,
    remove,
  };
}
