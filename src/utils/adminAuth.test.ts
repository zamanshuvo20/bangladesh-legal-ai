import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESIGNATED_ADMIN_EMAIL,
  isVerifiedDesignatedAdmin,
  resolveEffectiveUserRole,
} from './adminAuth';

test('grants admin role only when designated admin email is verified', () => {
  assert.equal(
    isVerifiedDesignatedAdmin(DESIGNATED_ADMIN_EMAIL, true),
    true
  );
  assert.equal(
    isVerifiedDesignatedAdmin('SS6170025@gmail.com', true),
    true
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: DESIGNATED_ADMIN_EMAIL,
      emailVerified: true,
      storedRole: 'worker',
    }),
    'admin'
  );
});

test('denies admin role when designated admin email is unverified', () => {
  assert.equal(
    isVerifiedDesignatedAdmin(DESIGNATED_ADMIN_EMAIL, false),
    false
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: DESIGNATED_ADMIN_EMAIL,
      emailVerified: false,
      storedRole: 'admin',
    }),
    'worker'
  );
});

test('never grants admin privileges to worker or other accounts automatically', () => {
  assert.equal(
    isVerifiedDesignatedAdmin('test-worker@example.com', true),
    false
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'test-worker@example.com',
      emailVerified: true,
      storedRole: 'worker',
    }),
    'worker'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'advocate@example.org',
      emailVerified: true,
      storedRole: 'legal_professional',
    }),
    'legal_professional'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'advocate@example.org',
      emailVerified: false,
      storedRole: 'legal_professional',
    }),
    'worker'
  );
});
