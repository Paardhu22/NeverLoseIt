// Firebase Admin bootstrap. SERVER-SIDE ONLY. Credentials come from the environment, never from code:
//   * GOOGLE_APPLICATION_CREDENTIALS = path to a service-account JSON kept OUTSIDE the repo, or
//   * Application Default Credentials when running on Google Cloud, or
//   * no credentials at all when FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST point at local emulators.
import { getApps, initializeApp } from 'firebase-admin/app';
import type { App } from 'firebase-admin/app';

type Env = Record<string, string | undefined>;

export function firebaseConfigured(env: Env): boolean {
  return !!env.FIREBASE_PROJECT_ID?.trim();
}

export function initFirebase(env: Env): App {
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is required when PERSISTENCE=firestore or AUTH_MODE=firebase.');
  const existing = getApps().find(a => a.options.projectId === projectId);
  return existing ?? initializeApp({ projectId }, `nli-${projectId}`);
}

export const usingEmulator = (env: Env) => !!(env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST);
