import { lazy, useEffect, useState } from 'react';
import { initializeApp } from '@firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onIdTokenChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from '@firebase/auth';
import { api } from './api';
import type { Mall } from '@never-lose-it/recovery-logic';
import { setTokenProvider } from './session';
import { Icon, Loader } from './ui';
import mallPreview from '../../docs/screenshots/explore-floor3.png';
import './account.css';

const App = lazy(() => import('./App').then((module) => ({ default: module.App })));

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const auth = Object.values(config).every(Boolean) ? getAuth(initializeApp(config)) : undefined;

if (
  auth &&
  import.meta.env.DEV &&
  import.meta.env.VITE_AUTH_EMULATOR_PORT &&
  ['localhost', '127.0.0.1'].includes(location.hostname)
) {
  const port = Number(import.meta.env.VITE_AUTH_EMULATOR_PORT);
  if (Number.isInteger(port) && port > 0 && port <= 65535)
    connectAuthEmulator(auth, 'http://127.0.0.1:' + port);
}

/** Turns Firebase error codes into one short, plain sentence. Returns '' when there is nothing to say. */
function signInMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
  if (code === 'auth/popup-blocked')
    return 'Your browser blocked the Google window. Allow pop-ups and try again.';
  if (code === 'auth/email-already-in-use') return 'That email already has an account. Sign in instead.';
  if (code === 'auth/weak-password') return 'Use a password with at least 6 characters.';
  if (code === 'auth/invalid-email') return 'That email address doesn’t look right.';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation')
    return 'This way of signing in isn’t switched on yet. Try another option.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a minute and try again.';
  if (code === 'auth/network-request-failed') return 'No connection. Check your internet and try again.';
  return 'Couldn’t sign you in. Check your details and try again.';
}

export function AccountGate() {
  const [account, setAccount] = useState<{ uid: string; staff: boolean; mall?: Mall }>();
  const [exploring, setExploring] = useState(false);
  const [pending, setPending] = useState(true);
  // True until Firebase has told us whether someone is already signed in, so returning users don't see the form flash.
  const [restoring, setRestoring] = useState(Boolean(auth));
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  async function attempt(signIn: () => Promise<unknown>) {
    setPending(true);
    setError('');
    try {
      await signIn();
    } catch (failure) {
      setError(signInMessage(failure));
      setPending(false);
    }
  }
  useEffect(() => {
    if (!auth) return;
    let revision = 0;
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      const current = ++revision;
      if (!user) {
        setTokenProvider(undefined);
        setAccount(undefined);
      } else {
        setAccount((previous) => (previous?.uid === user.uid ? previous : undefined));
        setTokenProvider(() => user.getIdToken());
      }
      try {
        if (user) {
          const [profile, layout] = await Promise.all([
            api<{ uid: string; role: string; authMode: string }>('/me'),
            api<{ mall: Mall; published: boolean }>('/mall').catch(() => undefined),
          ]);
          if (profile.uid !== user.uid || profile.authMode !== 'firebase') throw new Error('Invalid profile');
          if (current !== revision) return;

          setAccount({
            uid: user.uid,
            staff: ['staff', 'admin'].includes(profile.role),
            mall: layout?.published ? layout.mall : undefined,
          });
        }
      } catch {
        if (current === revision) {
          setAccount(undefined);
          setTokenProvider(undefined);
          setError('Session verification failed. Sign in again.');
        }
      } finally {
        if (current === revision) {
          setPending(false);
          setRestoring(false);
        }
      }
    });
    return () => {
      revision++;
      unsubscribe();
      setTokenProvider(undefined);
    };
  }, []);
  if (restoring) return <Loader label="Signing you in…" />;
  if (!account && exploring) return <App onSignIn={() => setExploring(false)} />;
  if (account && auth)
    return (
      <App
        key={account.uid}
        publishedMall={account.mall}
        account={account}
        onSignOut={() => {
          void signOut(auth).catch(() => setError('Sign-out failed. Try again.'));
        }}
        accountError={error}
      />
    );

  return (
    <main className="account-page">
      <div className="account-layout">
        <section className="account-card" aria-labelledby="account-title">
          <div className="account-brand">
            <span className="brand-mark">
              <Icon name="pin" />
            </span>
            <span>Never Lose It</span>
          </div>
          <h1 id="account-title">Lost something at the mall?</h1>
          <ol className="account-story">
            <li>
              <strong>Tell us what it looks like.</strong> A photo and a few words.
            </li>
            <li>
              <strong>We search every lost-property desk.</strong> AI reads your photo and finds the closest
              matches.
            </li>
            <li>
              <strong>Prove it’s yours, then walk there.</strong> A private question, then a route to the
              right desk.
            </li>
          </ol>
          <p className="account-intro">
            {auth ? 'Pick any way to get started.' : 'Sign-in is unavailable. You can still look at the map.'}
          </p>
          {auth && (
            <>
              <div className="account-quick">
                <button
                  type="button"
                  className="account-google"
                  disabled={pending}
                  onClick={() => attempt(() => signInWithPopup(auth, new GoogleAuthProvider()))}
                >
                  <span className="google-mark" aria-hidden="true">
                    G
                  </span>
                  Continue with Google
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={pending}
                  onClick={() => attempt(() => signInAnonymously(auth))}
                >
                  Continue as guest
                </button>
                <p className="account-note">
                  Guest is instant. Reports stay with this browser until you sign out.
                </p>
              </div>
              <p className="account-divider">
                <span>or use your email</span>
              </p>
              <form
                className="account-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  const email = String(form.get('email'));
                  const password = String(form.get('password'));
                  void attempt(() =>
                    mode === 'sign-up'
                      ? createUserWithEmailAndPassword(auth, email, password)
                      : signInWithEmailAndPassword(auth, email, password),
                  );
                }}
              >
                <label>
                  Email
                  <input required type="email" autoComplete="username" name="email" />
                </label>
                <label>
                  Password
                  <input
                    required
                    type="password"
                    minLength={mode === 'sign-up' ? 6 : undefined}
                    autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
                    name="password"
                  />
                </label>
                {error && (
                  <p className="account-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="primary-button" disabled={pending}>
                  {pending ? 'Please wait…' : mode === 'sign-up' ? 'Create account' : 'Sign in'}
                </button>
              </form>
              <button
                type="button"
                className="account-switch"
                onClick={() => {
                  setMode(mode === 'sign-up' ? 'sign-in' : 'sign-up');
                  setError('');
                }}
              >
                {mode === 'sign-up' ? 'Already have an account? Sign in' : 'New here? Create an account'}
              </button>
            </>
          )}
          <button className="account-guest" onClick={() => setExploring(true)}>
            Just look at the map <span aria-hidden="true">→</span>
          </button>
        </section>
        <figure className="account-preview">
          <div className="account-preview-image">
            <img src={mallPreview} alt="Pastel 3D floor plan of Lexus Mall" />
          </div>
          <figcaption>
            Lexus Mall <span>Floor 3</span>
          </figcaption>
        </figure>
      </div>
    </main>
  );
}
