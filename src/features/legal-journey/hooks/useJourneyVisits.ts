import { useCallback, useEffect, useState } from 'react';
import {
  createVisit,
  deleteVisit,
  subscribeToVisits,
  updateVisit,
} from '../service';
import type {
  CreateJourneyVisitInput,
  JourneyVisit,
  UpdateJourneyVisitInput,
} from '../types';

export interface UseJourneyVisitsResult {
  visits: JourneyVisit[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  create: (input: CreateJourneyVisitInput) => Promise<string>;
  update: (visitId: string, updates: UpdateJourneyVisitInput) => Promise<void>;
  remove: (visitId: string) => Promise<void>;
}

function formatUserFacingError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
  } catch {
    // plain message
  }
  return raw || 'Unable to sync visit history right now.';
}

export function useJourneyVisits(
  uid: string | null,
  isAuthenticated: boolean
): UseJourneyVisitsResult {
  const [visits, setVisits] = useState<JourneyVisit[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [mutating, setMutating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !uid) {
      setVisits([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToVisits(
      uid,
      (nextVisits) => {
        setVisits(nextVisits);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(formatUserFacingError(err));
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [uid, isAuthenticated]);

  const clearError = useCallback(() => setError(null), []);

  const create = useCallback(
    async (input: CreateJourneyVisitInput): Promise<string> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to record a visit.');
      }
      setMutating(true);
      setError(null);
      try {
        return await createVisit(uid, input);
      } catch (err) {
        const msg = formatUserFacingError(err);
        setError(msg);
        throw new Error(msg);
      } finally {
        setMutating(false);
      }
    },
    [uid, isAuthenticated]
  );

  const update = useCallback(
    async (visitId: string, updates: UpdateJourneyVisitInput): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to update a visit.');
      }
      setMutating(true);
      setError(null);
      try {
        await updateVisit(uid, visitId, updates);
      } catch (err) {
        const msg = formatUserFacingError(err);
        setError(msg);
        throw new Error(msg);
      } finally {
        setMutating(false);
      }
    },
    [uid, isAuthenticated]
  );

  const remove = useCallback(
    async (visitId: string): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to delete a visit.');
      }
      setMutating(true);
      setError(null);
      try {
        await deleteVisit(uid, visitId);
      } catch (err) {
        const msg = formatUserFacingError(err);
        setError(msg);
        throw new Error(msg);
      } finally {
        setMutating(false);
      }
    },
    [uid, isAuthenticated]
  );

  return {
    visits,
    loading,
    mutating,
    error,
    clearError,
    create,
    update,
    remove,
  };
}
