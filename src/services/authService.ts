import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { ensureUserProfile } from './firestoreService';
import type { UserProfile } from '../types/legal';
import {
  beginRegistrationBarrier,
  clearPendingRegistration,
  setPendingRegistration,
} from '../utils/userProfileSync';

function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in the Firebase Console. Open Firebase Console > Authentication > Sign-in method and enable Email/Password, or use Google Sign-In.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This preview domain is not yet authorized in Firebase Console > Authentication > Settings > Authorized domains.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  return error instanceof Error ? error.message : 'Authentication failed.';
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<{ user: User; profile: UserProfile }> {
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const profile = await ensureUserProfile(credential.user);
    return { user: credential.user, profile };
  } catch (error) {
    throw new Error(mapAuthError(error));
  }
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string,
  occupation?: string
): Promise<{ user: User; profile: UserProfile; verificationSent: boolean }> {
  const cleanDisplayName = displayName?.trim() || undefined;
  const cleanOccupation = occupation?.trim() || undefined;
  setPendingRegistration(email, {
    displayName: cleanDisplayName,
    occupation: cleanOccupation,
  });
  const releaseBarrier = beginRegistrationBarrier(email);

  try {
    const credential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );
    if (cleanDisplayName) {
      await updateProfile(credential.user, {
        displayName: cleanDisplayName.slice(0, 120),
      });
    }
    const profile = await ensureUserProfile(credential.user, {
      displayName: cleanDisplayName,
      occupation: cleanOccupation,
    });
    releaseBarrier();
    clearPendingRegistration(email);

    let verificationSent = false;
    try {
      await sendEmailVerification(credential.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
    return { user: credential.user, profile, verificationSent };
  } catch (error) {
    releaseBarrier();
    clearPendingRegistration(email);
    throw new Error(mapAuthError(error));
  }
}

export async function signInWithGoogle(): Promise<{
  user: User;
  profile: UserProfile;
}> {
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    const profile = await ensureUserProfile(credential.user);
    return { user: credential.user, profile };
  } catch (error) {
    throw new Error(mapAuthError(error));
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No signed-in user found.');
  }
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (error) {
    throw new Error(mapAuthError(error));
  }
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}
