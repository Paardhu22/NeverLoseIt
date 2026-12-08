// Authentication and role resolution. SERVER-SIDE ONLY.
//
//   AUTH_MODE=firebase  Real accounts. Clients send a Firebase ID token ("Authorization: Bearer <idToken>"); the server
//                       verifies it with the Firebase Admin SDK. Roles are decided SERVER-SIDE only: the custom claim
//                       `role` ("staff" | "admin", set with the Admin SDK) or the STAFF_UIDS / ADMIN_UIDS allow-lists.
//                       A client can never name itself staff.
//   AUTH_MODE=demo      Local demo only. Refuses to start unless HOST is loopback and NODE_ENV is not "production".
//                       Customers are an opaque visitor id; staff must be in STAFF_IDS (and send STAFF_TOKEN if set).
//
// There is deliberately no default: an unset AUTH_MODE with no Firebase project fails closed at start-up.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { getAuth } from 'firebase-admin/auth';
import type { App } from 'firebase-admin/app';
import { isSafeId } from '../src/repository';
import type { Role } from '../src/repository';

type Env = Record<string, string | undefined>;
export type Principal = { uid: string; role: Role; email?: string; displayName?: string; mode: 'firebase' | 'demo' };
export type AuthFailure = { status: 401 | 403; code: string; message: string };

export interface Authenticator {
  readonly mode: 'firebase' | 'demo';
  /** Resolves the caller, or undefined when no credentials were sent. Throws AuthError for bad credentials. */
  authenticate(req: IncomingMessage, hint?: { visitorId?: unknown }): Promise<Principal | undefined>;
}

export class AuthError extends Error {
  readonly status: 401 | 403;
  readonly code: string;
  constructor(status: 401 | 403, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

const list = (v: string | undefined) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function resolveAuthMode(env: Env): 'firebase' | 'demo' {
  const mode = env.AUTH_MODE?.trim().toLowerCase();
  if (mode === 'demo') {
    if (env.NODE_ENV === 'production') throw new Error('AUTH_MODE=demo is not allowed when NODE_ENV=production.');
    if (!LOOPBACK.has((env.HOST ?? '127.0.0.1').trim())) throw new Error('AUTH_MODE=demo only runs on a loopback HOST (127.0.0.1, localhost or ::1).');
    return 'demo';
  }
  if (mode === 'firebase' || (!mode && env.FIREBASE_PROJECT_ID?.trim())) {
    if (!env.FIREBASE_PROJECT_ID?.trim()) throw new Error('AUTH_MODE=firebase needs FIREBASE_PROJECT_ID.');
    return 'firebase';
  }
  throw new Error('Set AUTH_MODE=firebase (with FIREBASE_PROJECT_ID) for real accounts, or AUTH_MODE=demo for local demos only.');
}

const bearer = (req: IncomingMessage): string | undefined => {
  const h = req.headers.authorization;
  return typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7).trim() || undefined : undefined;
};
const safeEqual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export function createFirebaseAuthenticator(app: App, env: Env): Authenticator {
  const auth = getAuth(app);
  const staff = new Set(list(env.STAFF_UIDS));
  const admins = new Set(list(env.ADMIN_UIDS));
  const allowAnonymous = env.ALLOW_ANONYMOUS_CUSTOMERS === 'true';
  const checkRevoked = env.CHECK_TOKEN_REVOCATION === 'true';
  return {
    mode: 'firebase',
    async authenticate(req) {
      const token = bearer(req);
      if (!token) return undefined;
      let decoded;
      try { decoded = await auth.verifyIdToken(token, checkRevoked); }
      catch { throw new AuthError(401, 'invalid-token', 'Your sign-in has expired or is not valid. Please sign in again.'); }
      const anonymous = (decoded.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider === 'anonymous';
      const claim = decoded['role'];
      const role: Role = admins.has(decoded.uid) || claim === 'admin' ? 'admin' : staff.has(decoded.uid) || claim === 'staff' || decoded['staff'] === true ? 'staff' : 'customer';
      if (anonymous && !allowAnonymous) throw new AuthError(403, 'anonymous-not-allowed', 'Please sign in with an account.');
      if (anonymous && role !== 'customer') throw new AuthError(403, 'anonymous-not-allowed', 'Staff must sign in with an account.');
      if (!isSafeId(decoded.uid)) throw new AuthError(401, 'invalid-token', 'Unsupported account id.');
      const p: Principal = { uid: decoded.uid, role, mode: 'firebase' };
      if (decoded.email) p.email = decoded.email;
      if (typeof decoded['name'] === 'string') p.displayName = decoded['name'].slice(0, 80);
      return p;
    },
  };
}

export function createDemoAuthenticator(env: Env): Authenticator {
  const staffIds = new Set(list(env.STAFF_IDS ?? 'staff-demo,staff-2'));
  const staffToken = env.STAFF_TOKEN?.trim() || undefined;
  return {
    mode: 'demo',
    async authenticate(req, hint) {
      const staffHeader = req.headers['x-staff-id'];
      if (typeof staffHeader === 'string' && staffHeader) {
        if (staffToken && !(bearer(req) && safeEqual(bearer(req)!, staffToken))) throw new AuthError(401, 'unauthorized', 'Staff authorisation required.');
        if (!staffIds.has(staffHeader)) throw new AuthError(403, 'unauthorized', 'Staff access required.');
        return { uid: staffHeader, role: 'staff', mode: 'demo' };
      }
      const raw = req.headers['x-demo-user'] ?? hint?.visitorId;
      const visitor = typeof raw === 'string' && isSafeId(raw) && !staffIds.has(raw) ? raw : undefined;
      return visitor ? { uid: visitor, role: 'customer', mode: 'demo' } : undefined;
    },
  };
}

export const isStaffRole = (p: Principal | undefined): boolean => p?.role === 'staff' || p?.role === 'admin';

/** Short-lived signed ticket that lets a browser EventSource (which cannot send headers) open one run's event stream. */
export function createTicketSigner(secret = randomBytes(32).toString('hex')) {
  const sign = (body: string) => createHmac('sha256', secret).update(body).digest('base64url');
  return {
    issue(runId: string, uid: string, ttlMs = 10 * 60_000, now = Date.now()): string {
      const body = Buffer.from(JSON.stringify({ r: runId, u: uid, e: now + ttlMs })).toString('base64url');
      return `${body}.${sign(body)}`;
    },
    verify(ticket: string, runId: string, now = Date.now()): { uid: string } | undefined {
      const [body, sig] = ticket.split('.');
      if (!body || !sig || !safeEqual(sig, sign(body))) return undefined;
      try {
        const t = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { r?: string; u?: string; e?: number };
        return t.r === runId && typeof t.u === 'string' && typeof t.e === 'number' && t.e > now ? { uid: t.u } : undefined;
      } catch { return undefined; }
    },
  };
}
