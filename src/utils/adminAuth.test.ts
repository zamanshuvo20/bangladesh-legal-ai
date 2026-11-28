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
      storedRole: 'user',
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
    'user'
  );
});

test('normalizes standard and legacy non-admin accounts to user without admin privileges', () => {
  assert.equal(
    isVerifiedDesignatedAdmin('test-worker@example.com', true),
    false
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'test-worker@example.com',
      emailVerified: true,
      storedRole: 'user',
    }),
    'user'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'legacy-worker@example.com',
      emailVerified: true,
      storedRole: 'worker',
    }),
    'user'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'advocate@example.org',
      emailVerified: true,
      storedRole: 'legal_professional',
    }),
    'user'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'other-admin@example.org',
      emailVerified: true,
      storedRole: 'admin',
    }),
    'admin'
  );
  assert.equal(
    resolveEffectiveUserRole({
      email: 'other-admin@example.org',
      emailVerified: false,
      storedRole: 'admin',
    }),
    'user'
  );
});
