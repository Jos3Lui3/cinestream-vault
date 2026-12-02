import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

// Complete any pending Google Sign-In redirect (used inside the Native Android / Fire TV APK)
export const pendingRedirectResultPromise: Promise<{ user: User | null; error: unknown | null }> =
  getRedirectResult(auth)
    .then(result => ({ user: result?.user ?? null, error: null }))
    .catch(error => {
      console.warn('Google redirect sign-in did not complete:', error);
      return { user: null, error };
    });

export function isInsideNativeAndroidApk(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.__CINESTREAM_NATIVE_ANDROID__?.isNativeApp || window.CineStreamNative?.isNativeApp?.()
  );
}

export async function signInWithGoogle(): Promise<User | null> {
  // Inside our standalone Native Android / Fire TV APK (top-level WebView, no parent iframe),
  // use signInWithRedirect so Firebase Auth doesn't stall on cross-origin window.opener popup handshakes.
  // In all Web browsers (including AI Studio preview), keep signInWithPopup.
  if (isInsideNativeAndroidApk()) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithGoogleForTvPairing(): Promise<{
  user: User;
  idToken: string | null;
  accessToken: string | null;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  return {
    user: result.user,
    idToken: credential?.idToken ?? null,
    accessToken: credential?.accessToken ?? null
  };
}

export async function signInWithGoogleTokens(
  idToken: string | null,
  accessToken: string | null
): Promise<User> {
  const credential = GoogleAuthProvider.credential(
    idToken || undefined,
    accessToken || undefined
  );
  const result = await signInWithCredential(auth, credential);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export const FIREBASE_CONSOLE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
