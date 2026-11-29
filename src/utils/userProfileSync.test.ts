import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beginRegistrationBarrier,
  buildInitialUserProfilePayload,
  clearPendingRegistration,
  computeMissingProfileBackfill,
  peekPendingRegistration,
  setPendingRegistration,
  waitForActiveRegistration,
} from './userProfileSync';

test('Test H1: buildInitialUserProfilePayload preserves occupation and displayName from registration', () => {
  setPendingRegistration('Worker@Example.com', {
    displayName: 'Rahim Uddin',
    occupation: 'Garment / Factory Worker',
  });

  const pending = peekPendingRegistration('worker@example.com');
  assert.deepEqual(pending, {
    displayName: 'Rahim Uddin',
    occupation: 'Garment / Factory Worker',
  });

  // Simulate onAuthStateChanged firing before updateProfile completed
  const payload = buildInitialUserProfilePayload({
    uid: 'uid-worker-1',
    email: 'worker@example.com',
    authDisplayName: null,
    pendingData: pending,
    isDesignatedAdmin: false,
  });

  assert.equal(payload.uid, 'uid-worker-1');
  assert.equal(payload.role, 'user');
  assert.equal(payload.displayName, 'Rahim Uddin');
  assert.equal(payload.occupation, 'Garment / Factory Worker');

  clearPendingRegistration('worker@example.com');
  assert.equal(peekPendingRegistration('worker@example.com'), undefined);
});

test('Test H2: registration barrier blocks concurrent onAuthStateChanged until profile write completes', async () => {
  const events: string[] = [];
  const release = beginRegistrationBarrier('worker2@example.com');

  const listenerPromise = (async () => {
    await waitForActiveRegistration('WORKER2@example.com', 2000);
    events.push('listener_after_barrier');
  })();

  await new Promise((r) => setTimeout(r, 20));
  events.push('registration_profile_saved');
  release();
  await listenerPromise;

  assert.deepEqual(events, [
    'registration_profile_saved',
    'listener_after_barrier',
  ]);
});

test('Test H3: computeMissingProfileBackfill fills missing occupation without overwriting existing profile fields', () => {
  // Existing doc created without occupation during race -> safely backfilled
  const backfillMissing = computeMissingProfileBackfill({
    existingData: {
      displayName: 'Existing Name',
      occupation: undefined,
      role: 'user',
    },
    incomingDisplayName: 'Different Name',
    incomingOccupation: 'Shop / Retail / Service Employee',
  });

  assert.deepEqual(backfillMissing, {
    occupation: 'Shop / Retail / Service Employee',
  });

  // Existing doc already has occupation & displayName (e.g. returning Google or Email user) -> never overwritten
  const backfillPreserve = computeMissingProfileBackfill({
    existingData: {
      displayName: 'Custom Saved Name',
      occupation: 'Garment / Factory Worker',
      role: 'user',
    },
    incomingDisplayName: 'Google Profile Name',
    incomingOccupation: 'Other',
  });

  assert.deepEqual(backfillPreserve, {});
});
