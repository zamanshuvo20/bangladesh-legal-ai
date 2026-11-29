import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDesiredChunksForSection,
  planChunkSyncOperations,
  resolveSafeChunkVerificationStatus,
} from './legalChunkSync';

test('Test E: updating a legal section updates existing chunks, adds new language chunks, and deletes legacy stale chunks', () => {
  const desired = buildDesiredChunksForSection({
    sectionId: 'lsec-100',
    chapterNumber: 'Chapter IX',
    sectionNumber: 'Section 100',
    bodyEn: 'Updated English statutory text for Section 100.',
    bodyBn: 'ধারা ১০০ এর সংশোধিত বাংলা আইনি পাঠ্য।',
    verificationStatus: 'Published',
    isDemo: false,
  });

  assert.equal(desired.length, 2);
  assert.equal(desired[0].id, 'chunk-lsec-100-bn');
  assert.equal(desired[0].verificationStatus, 'Published');
  assert.equal(desired[1].id, 'chunk-lsec-100-en');
  assert.equal(desired[1].verificationStatus, 'Published');

  const plan = planChunkSyncOperations({
    existingChunks: [
      {
        id: 'chunk-lsec-100', // legacy single-chunk id that should be cleaned up
        sectionId: 'lsec-100',
        language: 'bn',
        content: 'Old text',
      },
      {
        id: 'chunk-lsec-100-bn',
        sectionId: 'lsec-100',
        language: 'bn',
        content: 'Old Bengali text',
        verificationStatus: 'Pending Verification',
      },
    ],
    desiredChunks: desired,
  });

  assert.equal(plan.toCreate.length, 1);
  assert.equal(plan.toCreate[0].id, 'chunk-lsec-100-en');
  assert.equal(plan.toUpdate.length, 1);
  assert.equal(plan.toUpdate[0].id, 'chunk-lsec-100-bn');
  assert.equal(plan.toUpdate[0].patch.verificationStatus, 'Published');
  assert.equal(
    plan.toUpdate[0].patch.content,
    'ধারা ১০০ এর সংশোধিত বাংলা আইনি পাঠ্য।'
  );
  assert.deepEqual(plan.toDeleteIds, ['chunk-lsec-100']);
});

test('Test F: changing Published to Pending Verification immediately sets all chunks to Pending Verification', () => {
  const desired = buildDesiredChunksForSection({
    sectionId: 'lsec-20',
    chapterNumber: 'Chapter II',
    sectionNumber: 'Section 20',
    bodyEn: 'Retrenchment notice and compensation rules.',
    bodyBn: '',
    verificationStatus: 'Pending Verification',
    isDemo: false,
  });

  const plan = planChunkSyncOperations({
    existingChunks: [
      {
        id: 'chunk-lsec-20-en',
        sectionId: 'lsec-20',
        language: 'en',
        content: 'Retrenchment notice and compensation rules.',
        verificationStatus: 'Published',
      },
    ],
    desiredChunks: desired,
  });

  assert.equal(plan.toUpdate.length, 1);
  assert.equal(plan.toUpdate[0].patch.verificationStatus, 'Pending Verification');
  assert.equal(plan.toCreate.length, 0);
  assert.equal(plan.toDeleteIds.length, 0);
});

test('Test G: deleting a legal section deletes all corresponding chunks leaving zero orphans', () => {
  const plan = planChunkSyncOperations({
    existingChunks: [
      { id: 'chunk-lsec-5-bn', sectionId: 'lsec-5', language: 'bn' },
      { id: 'chunk-lsec-5-en', sectionId: 'lsec-5', language: 'en' },
      { id: 'chunk-lsec-5', sectionId: 'lsec-5', language: 'bn' },
    ],
    desiredChunks: [],
    sectionDeleted: true,
  });

  assert.equal(plan.toCreate.length, 0);
  assert.equal(plan.toUpdate.length, 0);
  assert.deepEqual(plan.toDeleteIds, [
    'chunk-lsec-5-bn',
    'chunk-lsec-5-en',
    'chunk-lsec-5',
  ]);
});

test('Demo content can never resolve to Published chunk verificationStatus', () => {
  assert.equal(
    resolveSafeChunkVerificationStatus('Published', true),
    'Pending Verification'
  );
  const demoChunks = buildDesiredChunksForSection({
    sectionId: 'sec-5',
    chapterNumber: 'Chapter II',
    sectionNumber: 'Section 5',
    bodyEn: 'Demo text for Section 5.',
    bodyBn: '',
    verificationStatus: 'Published',
    isDemo: true,
  });
  assert.equal(demoChunks[0].verificationStatus, 'Pending Verification');
  assert.equal(demoChunks[0].isDemo, true);
});
