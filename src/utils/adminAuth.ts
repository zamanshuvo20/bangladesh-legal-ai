import type { UserRole } from '../types/legal';

export const DESIGNATED_ADMIN_EMAIL = 'ss6170025@gmail.com';

export function isVerifiedDesignatedAdmin(
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    Boolean(emailVerified) &&
    typeof email === 'string' &&
    email.trim().toLowerCase() === DESIGNATED_ADMIN_EMAIL
  );
}

export function resolveEffectiveUserRole(params: {
  email?: string | null;
  emailVerified?: boolean;
  storedRole?: string | null;
}): UserRole {
  if (!params.emailVerified) {
    return 'worker';
  }

  if (isVerifiedDesignatedAdmin(params.email, params.emailVerified)) {
    return 'admin';
  }

  if (
    params.storedRole === 'admin' ||
    params.storedRole === 'legal_professional'
  ) {
    return params.storedRole;
  }

  return 'worker';
}
