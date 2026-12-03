import { useCallback, useEffect, useState } from 'react';
import {
  createPerson,
  deletePerson,
  subscribeToPeople,
  updatePerson,
} from '../service';
import type {
  CreateJourneyPersonInput,
  JourneyPerson,
  UpdateJourneyPersonInput,
} from '../types';

export interface UseJourneyPeopleResult {
  people: JourneyPerson[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  create: (input: CreateJourneyPersonInput) => Promise<string>;
  update: (personId: string, updates: UpdateJourneyPersonInput) => Promise<void>;
  remove: (personId: string) => Promise<void>;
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
  return raw || 'Unable to sync contacts right now.';
}

export function useJourneyPeople(
  uid: string | null,
  isAuthenticated: boolean
): UseJourneyPeopleResult {
  const [people, setPeople] = useState<JourneyPerson[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [mutating, setMutating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !uid) {
      setPeople([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToPeople(
      uid,
      (nextPeople) => {
        setPeople(nextPeople);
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
    async (input: CreateJourneyPersonInput): Promise<string> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to save a contact.');
      }
      setMutating(true);
      setError(null);
      try {
        return await createPerson(uid, input);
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
    async (
      personId: string,
      updates: UpdateJourneyPersonInput
    ): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to update a contact.');
      }
      setMutating(true);
      setError(null);
      try {
        await updatePerson(uid, personId, updates);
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
    async (personId: string): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to delete a contact.');
      }
      setMutating(true);
      setError(null);
      try {
        await deletePerson(uid, personId);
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
    people,
    loading,
    mutating,
    error,
    clearError,
    create,
    update,
    remove,
  };
}
