import type { UserProfile, UserRole } from '../types/legal';

export interface PendingRegistrationData {
  displayName?: string;
  occupation?: string;
  createdAtMs: number;
}

const PENDING_TTL_MS = 60_000;
const pendingRegistrations = new Map<string, PendingRegistrationData>();
const activeRegistrationBarriers = new Map<string, Promise<void>>();

function normalizeEmailKey(email?: string | null): string {
  return (email ?? '').trim().toLowerCase();
}

export function setPendingRegistration(
  email: string | null | undefined,
  data: { displayName?: string; occupation?: string }
): void {
  const key = normalizeEmailKey(email);
  if (!key) return;
  pendingRegistrations.set(key, {
    displayName: data.displayName?.trim() || undefined,
    occupation: data.occupation?.trim() || undefined,
    createdAtMs: Date.now(),
  });
}

export function peekPendingRegistration(
  email?: string | null
): { displayName?: string; occupation?: string } | undefined {
  const key = normalizeEmailKey(email);
  if (!key) return undefined;
  const entry = pendingRegistrations.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.createdAtMs > PENDING_TTL_MS) {
    pendingRegistrations.delete(key);
    return undefined;
  }
  return {
    displayName: entry.displayName,
    occupation: entry.occupation,
  };
}

export function clearPendingRegistration(email?: string | null): void {
  const key = normalizeEmailKey(email);
  if (!key) return;
  pendingRegistrations.delete(key);
}

export function beginRegistrationBarrier(
  email: string | null | undefined
): () => void {
  const key = normalizeEmailKey(email);
  if (!key) {
    return () => {};
  }
  let releaseFn: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    releaseFn = resolve;
  });
  activeRegistrationBarriers.set(key, promise);

  return () => {
    if (activeRegistrationBarriers.get(key) === promise) {
      activeRegistrationBarriers.delete(key);
    }
    releaseFn();
  };
}

export async function waitForActiveRegistration(
  email?: string | null,
  timeoutMs = 5000
): Promise<void> {
  const key = normalizeEmailKey(email);
  if (!key) return;
  const barrier = activeRegistrationBarriers.get(key);
  if (!barrier) return;

  await Promise.race([
    barrier,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export function buildInitialUserProfilePayload(params: {
  uid: string;
  email?: string | null;
  authDisplayName?: string | null;
  optionDisplayName?: string;
  optionOccupation?: string;
  pendingData?: { displayName?: string; occupation?: string };
  isDesignatedAdmin: boolean;
}): {
  uid: string;
  email: string;
  role: UserRole;
  displayName?: string;
  occupation?: string;
} {
  const initialRole: UserRole = params.isDesignatedAdmin ? 'admin' : 'user';
  const resolvedDisplayName = (
    params.optionDisplayName ||
    params.authDisplayName ||
    params.pendingData?.displayName ||
    ''
  )
    .trim()
    .slice(0, 120);

  const resolvedOccupation = (
    params.optionOccupation ||
    params.pendingData?.occupation ||
    ''
  )
    .trim()
    .slice(0, 100);

  return {
    uid: params.uid,
    email: (params.email ?? 'unknown@example.com').slice(0, 254),
    role: initialRole,
    ...(resolvedDisplayName ? { displayName: resolvedDisplayName } : {}),
    ...(resolvedOccupation ? { occupation: resolvedOccupation } : {}),
  };
}

/**
 * Computes ONLY missing fields that may be safely backfilled onto an existing
 * user document without ever overwriting already-saved displayName, occupation, or role.
 */
export function computeMissingProfileBackfill(params: {
  existingData: {
    displayName?: unknown;
    occupation?: unknown;
    role?: unknown;
  };
  incomingDisplayName?: string | null;
  incomingOccupation?: string | null;
}): { displayName?: string; occupation?: string } {
  const existingDisplayName =
    typeof params.existingData.displayName === 'string'
      ? params.existingData.displayName.trim()
      : '';
  const existingOccupation =
    typeof params.existingData.occupation === 'string'
      ? params.existingData.occupation.trim()
      : '';

  const candidateDisplayName = (params.incomingDisplayName ?? '')
    .trim()
    .slice(0, 120);
  const candidateOccupation = (params.incomingOccupation ?? '')
    .trim()
    .slice(0, 100);

  const updates: { displayName?: string; occupation?: string } = {};

  if (!existingDisplayName && candidateDisplayName) {
    updates.displayName = candidateDisplayName;
  }
  if (!existingOccupation && candidateOccupation) {
    updates.occupation = candidateOccupation;
  }

  return updates;
}

export function mergeProfileWithBackfill(
  existingProfile: UserProfile,
  backfill: { displayName?: string; occupation?: string }
): UserProfile {
  return {
    ...existingProfile,
    ...(backfill.displayName ? { displayName: backfill.displayName } : {}),
    ...(backfill.occupation ? { occupation: backfill.occupation } : {}),
  };
}
