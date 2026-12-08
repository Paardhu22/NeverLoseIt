import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';

import './style.css';
import { setDemoVisitor } from './session';
import { visitorReference } from './visitorReference';
import { Loader } from './ui';

if (import.meta.env.MODE === 'demo') setDemoVisitor(visitorReference());

const Entry =
  import.meta.env.MODE === 'demo'
    ? lazy(() => import('./App').then((module) => ({ default: module.App })))
    : lazy(() => import('./AccountGate').then((module) => ({ default: module.AccountGate })));
createRoot(document.getElementById('root')!).render(
  <Suspense fallback={<Loader label="Opening Never Lose It…" />}>
    <Entry />
  </Suspense>,
);
