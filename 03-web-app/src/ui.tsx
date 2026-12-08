import type { ReactNode } from 'react';
import { CATEGORIES } from '@never-lose-it/recovery-logic';
export const categories = CATEGORIES;
export const categoryLabels = {
  bags: 'Bags',
  phones: 'Phones',
  electronics: 'Electronics',
  accessories: 'Accessories',
  other: 'Other',
};
type IconName =
  | (typeof categories)[number]
  | 'pin'
  | 'plus'
  | 'search'
  | 'layers'
  | 'arrow'
  | 'back'
  | 'close'
  | 'shield'
  | 'store'
  | 'route'
  | 'sparkle'
  | 'check';
const paths: Record<IconName, ReactNode> = {
  pin: (
    <>
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5" />
    </>
  ),
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  back: <path d="M20 12H4m6-6-6 6 6 6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  shield: (
    <>
      <path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  store: (
    <>
      <path d="M4 10v11h16V10M3 3h18l1 7H2l1-7ZM9 21v-7h6v7" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="5" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M9 5h6a4 4 0 0 1 0 8H9a3 3 0 0 0 0 6h6" />
    </>
  ),
  sparkle: <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3ZM20 2v4m-2-2h4" />,
  bags: (
    <>
      <rect x="4" y="7" width="16" height="15" rx="3" />
      <path d="M8 9V6a4 4 0 0 1 8 0v3M8 13h8" />
    </>
  ),
  phones: (
    <>
      <rect x="6" y="2" width="12" height="20" rx="3" />
      <path d="M10 5h4M11 19h2" />
    </>
  ),
  electronics: (
    <>
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8m-4-4v4" />
    </>
  ),
  accessories: (
    <>
      <circle cx="12" cy="12" r="6" />
      <path d="m8 7 1-5h6l1 5m-8 10 1 5h6l1-5M12 9v3l2 1" />
    </>
  ),
  other: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <path d="M17.5 14v7M14 17.5h7" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
};
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

/** Shared loading state: the app mark inside a spinning ring, with a short message for screen readers too. */
export function Loader({ label, fullScreen = true }: { label: string; fullScreen?: boolean }) {
  return (
    <div className="app-loader" data-full={fullScreen} role="status" aria-live="polite">
      <span className="loader-ring" aria-hidden="true">
        <span className="loader-mark">
          <Icon name="pin" />
        </span>
      </span>
      <p>{label}</p>
    </div>
  );
}
