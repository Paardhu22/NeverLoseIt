import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';

import './style.css';
import { setDemoVisitor } from './session';
import { visitorReference } from './visitorReference';

if (import.meta.env.MODE === 'demo') setDemoVisitor(visitorReference());

const Entry =
  import.meta.env.MODE === 'demo'
    ? lazy(() => import('./App').then((module) => ({ default: module.App })))
    : lazy(() => import('./AccountGate').then((module) => ({ default: module.AccountGate })));
createRoot(document.getElementById('root')!).render(
  <Suspense fallback={<p role="status">Loading Never Lose It…</p>}>
    <Entry />
  </Suspense>,
);
