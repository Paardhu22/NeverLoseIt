// Start the recovery API:  npm run serve -w @never-lose-it/recovery-logic
//
// Required choices (no unsafe defaults):
//   AUTH_MODE=firebase|demo     real Firebase accounts, or local-demo identities (loopback only)
//   PERSISTENCE=memory|firestore   defaults to memory unless FIREBASE_PROJECT_ID is set AND PERSISTENCE=firestore
import { demoMall } from '../src/demo-data';
import { createMemoryRepository } from '../src/memory-repository';
import { createRepoRecoveryService } from '../src/repo-service';
import type { RecoveryRepository } from '../src/repository';
import { createCoordinator } from './coordinator';
import { createDemoAuthenticator, createFirebaseAuthenticator, resolveAuthMode } from './auth';
import type { Authenticator } from './auth';
import { createEventHub } from './events';
import { initFirebase, usingEmulator } from './firebase';
import { createFirestoreRepository } from './firestore-repository';
import { createGeminiClient } from './gemini';
import { createApiServer } from './http';
import { withCallBudget } from './limits';
import { seedItems, seedPrivateRecords } from './mock-seed';

const env = process.env;
const list = (v: string | undefined, fallback = '') => (v ?? fallback).split(',').map(s => s.trim()).filter(Boolean);

const authMode = resolveAuthMode(env); // throws (and the process exits) on an unsafe or missing configuration
const persistence = (env.PERSISTENCE ?? 'memory').toLowerCase();
if (persistence !== 'memory' && persistence !== 'firestore') throw new Error('PERSISTENCE must be "memory" or "firestore".');

const app = authMode === 'firebase' || persistence === 'firestore' ? initFirebase(env) : undefined;
const auth: Authenticator = authMode === 'firebase' ? createFirebaseAuthenticator(app!, env) : createDemoAuthenticator(env);
const repo: RecoveryRepository = persistence === 'firestore' ? createFirestoreRepository(app!, { databaseId: env.FIRESTORE_DATABASE_ID?.trim() || undefined }) : createMemoryRepository();

const rawClient = createGeminiClient(env);
const budget = Number(env.GEMINI_MAX_CALLS_PER_HOUR) > 0 ? Number(env.GEMINI_MAX_CALLS_PER_HOUR) : 300;
const client = rawClient ? withCallBudget(rawClient, budget) : undefined;
const hub = createEventHub();

// Demo data is inserted once per store (a marker is kept with the data), so restarts never duplicate it.
// Set SEED_DEMO_DATA=false to start a real deployment empty.
const staffIds = authMode === 'demo' ? list(env.STAFF_IDS, 'staff-demo,staff-2') : list(env.STAFF_UIDS);
const svc = await createRepoRecoveryService({ repo, defaultMall: demoMall, staffIds });
if (env.SEED_DEMO_DATA !== 'false') await svc.seedOnce('demo-v1', { items: seedItems, privateRecords: seedPrivateRecords });

const server = createApiServer({ svc, coordinator: createCoordinator({ svc, hub, client }), hub, client, env, auth });
setInterval(() => { svc.sweepExpired().catch(() => undefined); }, 60_000).unref();

const port = Number(env.PORT) || 8787;
const host = env.HOST ?? '127.0.0.1';
server.listen(port, host, () => {
  console.log(`Recovery API on http://${host}:${port}`);
  console.log(client ? `AI: LIVE Gemini (${client.model})` : `AI: MOCK mode (${env.AI_MODE === 'mock' ? 'AI_MODE=mock' : 'no GEMINI_API_KEY'}). Demo data only.`);
  console.log(`Auth: ${authMode}${authMode === 'demo' ? ' (LOCAL DEMO ONLY: identities are not verified)' : ' (Firebase ID tokens verified server-side)'}`);
  console.log(`Storage: ${repo.kind}${repo.kind === 'firestore' ? ` (project ${env.FIREBASE_PROJECT_ID}${usingEmulator(env) ? ', EMULATOR' : ''})` : ' (lost on restart)'}`);
});
