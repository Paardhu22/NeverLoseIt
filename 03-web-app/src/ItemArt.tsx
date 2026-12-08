import { useEffect, useId, useState } from 'react';
import type { FoundItem } from '@never-lose-it/recovery-logic';
import type { DemoItem } from './demo-inventory';

const defaultPhotoById: Record<string, string> = {
  'demo-01': '/mock-items/black-smartphone.webp',
  'demo-02': '/mock-items/brown-leather-handbag.webp',
};

// Renders local WebP product photos when available, with automatic fallback to crisp inline SVG illustrations.
export function ItemArt({ item }: { item: FoundItem }) {
  const product = item as Partial<DemoItem>;
  const photoSrc = item.imageUrl || defaultPhotoById[item.id];
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => {
    setPhotoFailed(false);
  }, [photoSrc]);

  if (photoSrc && !photoFailed) {
    const isFramedPhoto = photoSrc.includes('wallet');
    return (
      <img
        className={`product-photo${isFramedPhoto ? ' is-framed' : ''}`}
        src={photoSrc}
        alt={item.title}
        loading="lazy"
        decoding="async"
        onError={() => setPhotoFailed(true)}
      />
    );
  }

  const kind =
    product.art ??
    (item.category === 'bags'
      ? 'bag'
      : item.category === 'phones'
        ? 'phone'
        : item.category === 'electronics'
          ? 'earbuds'
          : item.category === 'other'
            ? 'keys'
            : 'wallet');
  const id = useId().replaceAll(':', '');
  const palette = {
    tan: ['#bb8766', '#69432f'],
    sand: ['#ded2ba', '#a3947f'],
    lavender: ['#c7b3df', '#897399'],
    slate: ['#626878', '#242732'],
    pearl: ['#faf9f6', '#b9bbc7'],
    blue: ['#90aace', '#455a81'],
  }[product.tone ?? 'slate'] ?? ['#c7b3df', '#897399'];
  return (
    <svg className="product-illustration" viewBox="0 0 180 140" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-body`} x1="40" y1="25" x2="142" y2="122" gradientUnits="userSpaceOnUse">
          <stop stopColor={palette[0]} />
          <stop offset="1" stopColor={palette[1]} />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="60" y1="30" x2="126" y2="120" gradientUnits="userSpaceOnUse">
          <stop stopColor="#a5a0bb" />
          <stop offset=".45" stopColor="#39394d" />
          <stop offset="1" stopColor="#171921" />
        </linearGradient>
        <filter id={`${id}-shadow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      <ellipse cx="93" cy="119" rx="45" ry="6" fill="#050509" opacity=".2" filter={`url(#${id}-shadow)`} />
      {kind === 'bag' && (
        <g transform="rotate(-9 90 78)">
          <path d="M65 53V39c0-30 48-30 48 0v14" stroke={palette[1]} strokeWidth="6" />
          <path d="M65 53V39c0-29 48-29 48 0v14" stroke={palette[0]} strokeWidth="3" />
          <path d="m49 49 79-1 9 62c1 8-8 10-13 10H57c-9 0-13-6-12-13l4-58Z" fill={`url(#${id}-body)`} />
          <path
            d="m53 54 71-1 7 54c1 5-3 7-9 7H59c-5 0-8-2-8-7l2-53Z"
            stroke="#fff"
            strokeOpacity=".15"
            strokeDasharray="2 2"
          />
          <path d="M69 50v18m41-18v18" stroke={palette[1]} strokeWidth="4" />
          <path d="M76 88h30" stroke={palette[1]} strokeWidth="1.4" />
          <rect x="85" y="82" width="12" height="7" rx="1" fill="#d9c292" />
          <path d="m49 49-4 58c-1 7 4 13 12 13l-3-68" fill="#1e1219" opacity=".13" />
        </g>
      )}
      {kind === 'phone' && (
        <g transform="rotate(14 90 70)">
          <rect
            x="59"
            y="13"
            width="65"
            height="111"
            rx="12"
            fill="#15161e"
            stroke="#9395a1"
            strokeWidth="1.5"
          />
          <rect x="63" y="17" width="57" height="103" rx="9" fill={`url(#${id}-glass)`} />
          <path d="M66 102c33-23 14-49 51-69v83H66v-14Z" fill="#b6a6d7" opacity=".26" />
          <path d="M65 108c35-6 28-46 53-50v59H65v-9Z" fill="#bcb1d4" opacity=".18" />
          <rect x="78" y="22" width="27" height="6" rx="3" fill="#16171f" />
          <rect x="83" y="113" width="19" height="2" rx="1" fill="#e4deee" opacity=".65" />
          <path d="M125 39v16m-68-15v10" stroke="#7d7f8c" strokeWidth="2" />
        </g>
      )}
      {kind === 'wallet' && (
        <g transform="rotate(-13 90 74)">
          <path
            d="M40 45c0-5 6-8 12-8h75c8 0 13 5 13 13v53c0 7-5 12-13 12H52c-8 0-12-4-12-12V45Z"
            fill={`url(#${id}-body)`}
          />
          <path
            d="M47 48h78c5 0 7 2 7 7v48c0 4-2 6-7 6H52c-4 0-6-2-6-6V51"
            stroke="#f9d8b5"
            strokeOpacity=".45"
            strokeDasharray="2 2"
          />
          <path d="M41 47h84" stroke={palette[1]} strokeWidth="3" />
          <path d="M114 67h27v24h-27a12 12 0 0 1 0-24Z" fill={palette[1]} />
          <circle cx="123" cy="79" r="4" fill="#c5aa7b" />
          <path d="M55 64h24" stroke="#fff" strokeOpacity=".15" strokeWidth="1.5" />
        </g>
      )}
      {kind === 'earbuds' && (
        <g transform="rotate(-8 90 77)">
          <rect x="45" y="57" width="93" height="62" rx="24" fill={`url(#${id}-body)`} />
          <path d="M47 78h89" stroke="#8a8b9b" strokeWidth="1" />
          <circle cx="91" cy="91" r="2" fill="#9aaa95" />
          <rect x="64" y="30" width="13" height="47" rx="6" fill="#eeedf2" />
          <ellipse cx="70" cy="33" rx="13" ry="17" fill="#fbfafd" />
          <ellipse cx="66" cy="29" rx="5" ry="8" fill="#62636e" />
          <rect x="109" y="25" width="12" height="47" rx="6" fill="#eeedf2" />
          <ellipse cx="115" cy="28" rx="13" ry="17" fill="#fbfafd" />
          <ellipse cx="119" cy="24" rx="5" ry="8" fill="#62636e" />
          <path
            d="M54 86c0 17 6 23 21 24"
            stroke="white"
            strokeOpacity=".5"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      )}
      {kind === 'watch' && (
        <g transform="rotate(24 90 70)">
          <rect x="75" y="6" width="30" height="125" rx="10" fill="#777b85" />
          <path d="M78 12h24m-24 8h24m-24 8h24m-24 85h24m-24 8h24" stroke="#b9bbc2" strokeWidth="2" />
          <circle cx="90" cy="71" r="32" fill="#b7b9c4" stroke="#d7d8df" strokeWidth="2" />
          <circle cx="90" cy="71" r="27" fill="#292d39" />
          <path d="M90 49v4m0 36v4M68 71h4m36 0h4" stroke="#f4f0ed" strokeWidth="2" />
          <path d="M90 56v15l13 8" stroke="#eee7dd" strokeWidth="2" strokeLinecap="round" />
          <circle cx="90" cy="71" r="2" fill="#b9a5df" />
          <rect x="121" y="65" width="6" height="11" rx="2" fill="#9a9da7" />
        </g>
      )}
      {kind === 'glasses' && (
        <g transform="rotate(-13 90 73)">
          <path d="m42 55 14-19 61-4 23 25" stroke="#816047" strokeWidth="5" strokeLinecap="round" />
          <path d="M32 61h116" stroke="#c39b72" strokeWidth="5" strokeLinecap="round" />
          <path
            d="M36 61h41l-3 25c-2 12-29 13-33 1l-5-26Zm61 0h43l-5 26c-3 12-30 11-34-1l-4-25Z"
            fill={`url(#${id}-glass)`}
            stroke="#9e7850"
            strokeWidth="5"
          />
          <path d="M78 67c4-7 14-7 19 0" stroke="#9e7850" strokeWidth="4" />
          <path d="m46 66 21 20m41-20 18 19" stroke="#fff" strokeOpacity=".13" strokeWidth="3" />
        </g>
      )}
      {kind === 'keys' && (
        <g transform="rotate(-20 90 70)">
          <circle cx="82" cy="45" r="19" stroke="#bbbec9" strokeWidth="5" />
          <path d="M72 59v48l7 6 7-7v-8h-6v-9h6V61" fill="#d2d4db" />
          <path d="m91 60 20 40 8 2 5-8-4-8-6 2-5-9 5-4-13-20" fill="#8f929f" />
          <path d="M71 30h-14c-8 0-9 6-8 12l7 47c1 7 8 8 14 5l9-4-8-60Z" fill={`url(#${id}-body)`} />
          <path d="m58 42 6 41" stroke="#d4dfec" strokeWidth="2" strokeOpacity=".5" />
        </g>
      )}
    </svg>
  );
}
