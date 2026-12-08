import { lazy, useEffect, useState } from 'react';
import { initializeApp } from '@firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut,
} from '@firebase/auth';
import { api } from './api';
import type { Mall } from '@never-lose-it/recovery-logic';
import { setTokenProvider } from './session';
import { Icon } from './ui';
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

export function AccountGate() {
  const [account, setAccount] = useState<{ uid: string; staff: boolean; mall?: Mall }>();
  const [exploring, setExploring] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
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
        if (current === revision) setPending(false);
      }
    });
    return () => {
      revision++;
      unsubscribe();
      setTokenProvider(undefined);
    };
  }, []);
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
            {auth ? 'Sign in to start.' : 'Sign-in is unavailable. You can still explore the mall.'}
          </p>
          {auth && (
            <form
              className="account-form"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                setPending(true);
                setError('');
                try {
                  await signInWithEmailAndPassword(
                    auth,
                    String(form.get('email')),
                    String(form.get('password')),
                  );
                } catch {
                  setError('Unable to sign in. Check your details and connection.');
                  setPending(false);
                }
              }}
            >
              <label>
                Email
                <input required type="email" autoComplete="username" name="email" />
              </label>
              <label>
                Password
                <input required type="password" autoComplete="current-password" name="password" />
              </label>
              {error && (
                <p className="account-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button" disabled={pending}>
                {pending ? 'Please wait…' : 'Sign in'}
              </button>
            </form>
          )}
          <button className="account-guest" onClick={() => setExploring(true)}>
            Explore without signing in <span aria-hidden="true">→</span>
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
