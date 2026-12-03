import { useCallback, useEffect, useState } from 'react';
import {
  createPlace,
  deletePlace,
  subscribeToPlaces,
  updatePlace,
} from '../service';
import type {
  CreateJourneyPlaceInput,
  JourneyPlace,
  UpdateJourneyPlaceInput,
} from '../types';

export interface UseJourneyPlacesResult {
  places: JourneyPlace[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  create: (input: CreateJourneyPlaceInput) => Promise<string>;
  update: (placeId: string, updates: UpdateJourneyPlaceInput) => Promise<void>;
  remove: (placeId: string) => Promise<void>;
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
  return raw || 'Unable to sync saved places right now.';
}

export function useJourneyPlaces(
  uid: string | null,
  isAuthenticated: boolean
): UseJourneyPlacesResult {
  const [places, setPlaces] = useState<JourneyPlace[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [mutating, setMutating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !uid) {
      setPlaces([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToPlaces(
      uid,
      (nextPlaces) => {
        setPlaces(nextPlaces);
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
    async (input: CreateJourneyPlaceInput): Promise<string> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to save a place.');
      }
      setMutating(true);
      setError(null);
      try {
        return await createPlace(uid, input);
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
    async (placeId: string, updates: UpdateJourneyPlaceInput): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to update a place.');
      }
      setMutating(true);
      setError(null);
      try {
        await updatePlace(uid, placeId, updates);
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
    async (placeId: string): Promise<void> => {
      if (!uid || !isAuthenticated) {
        throw new Error('Please sign in to delete a place.');
      }
      setMutating(true);
      setError(null);
      try {
        await deletePlace(uid, placeId);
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
    places,
    loading,
    mutating,
    error,
    clearError,
    create,
    update,
    remove,
  };
}
