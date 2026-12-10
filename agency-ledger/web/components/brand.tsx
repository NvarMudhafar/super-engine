/**
 * Folio brand pieces: the logo and the folded corner. The logo files come
 * unchanged from brand-kit/logo/svg; their clear space is built in.
 */
import horizontalPositive from '../../brand-kit/logo/svg/folio-horizontal-positive.svg';
import horizontalReverse from '../../brand-kit/logo/svg/folio-horizontal-reverse.svg';
import soraniPositive from '../../brand-kit/logo/svg/folio-sorani-first-positive.svg';
import soraniReverse from '../../brand-kit/logo/svg/folio-sorani-first-reverse.svg';
import stackedPositive from '../../brand-kit/logo/svg/folio-stacked-positive.svg';
import stackedReverse from '../../brand-kit/logo/svg/folio-stacked-reverse.svg';
import { t, useLang } from '../lib/i18n.tsx';
import { DEMO } from '../lib/env.ts';

/** The product's own name. Folio is written فۆلیۆ in Sorani. */
export const PRODUCT = 'Folio';

/** The name to show for the product: Folio in the reader's language, or a
 *  white-label name set with APP_NAME on the server. */
export function productName(appName: string = PRODUCT): string {
  return appName === PRODUCT ? t('Folio') : appName;
}

/** A browser tab title, such as Bookings · Folio. */
export function tabTitle(title: string, appName?: string): string {
  return `${title} · ${productName(appName)}`;
}

const FILES = {
  en: { positive: horizontalPositive, reverse: horizontalReverse },
  // Sorani layouts use the Sorani-first lockup: فۆلیۆ, symbol on the right.
  ckb: { positive: soraniPositive, reverse: soraniReverse },
  stacked: { positive: stackedPositive, reverse: stackedReverse },
};

/**
 * The Folio logo: the horizontal lockup in English, Sorani-first in Kurdish,
 * or the stacked one for square spaces such as the loading screen.
 * - `positive` on white, cloud or mint.
 * - `reverse` on Folio Teal or Deep.
 * - `auto` is positive, and reverse wherever the dark theme is on (see
 *   .logo-auto in styles.css, which follows both the system setting and a
 *   host page's data-theme).
 */
export function Logo({ ink = 'auto', stacked, className }: { ink?: 'positive' | 'reverse' | 'auto'; stacked?: boolean; className?: string }) {
  const lang = useLang();
  // Arabic uses the Latin lockup: the Sorani one spells فۆلیۆ with Kurdish letters.
  const files = stacked ? FILES.stacked : lang === 'ckb' ? FILES.ckb : FILES.en;
  const alt = t('Folio');
  if (ink !== 'auto') return <img className={className} src={files[ink]} alt={alt} />;
  return (
    <span className="logo-auto">
      <img className={`logo-positive ${className ?? ''}`} src={files.positive} alt={alt} />
      <img className={`logo-reverse ${className ?? ''}`} src={files.reverse} alt={alt} />
    </span>
  );
}

/**
 * The folded corner: an apricot flap in the top-right corner of a page whose
 * corner is cut at 45°. It stays top-right in Kurdish too, and appears once
 * per screen or page.
 *
 * Pages and panels cut their corner with clip-path (.print-page, .auth-pitch).
 * A card that can take keyboard focus can't, since clip-path would hide its
 * focus ring, so `cut` paints the cut-away half in the page colour instead.
 */
/** Folio's apricot: the fold, and the highlight on printed documents unless the agency picks its own. */
export const APRICOT = '#F0956A';

export function Fold({ cut, color = APRICOT }: { cut?: boolean; color?: string }) {
  return (
    <svg className="folio-fold" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      {cut && <path className="fold-cut" d="M0 0H1V1z" />}
      <path d="M0 0L1 1H0z" fill={color} />
    </svg>
  );
}

/**
 * Where the Terms of Service and Privacy Policy live (public/terms and
 * public/privacy, made by npm run legal). The in-page demo has no server of
 * its own, so it points at Folio's.
 */
export function legalUrl(page: 'terms' | 'privacy'): string {
  return `${DEMO ? 'https://app.folioiraq.com' : ''}/${page}`;
}

/** Links to the two legal pages; they open in a new tab so nothing typed is lost. */
export function LegalLink({ page }: { page: 'terms' | 'privacy' }) {
  return (
    <a href={legalUrl(page)} target="_blank" rel="noopener">
      {page === 'terms' ? t('Terms of Service') : t('Privacy Policy')}
    </a>
  );
}

export function LegalLinks({ className }: { className?: string }) {
  return (
    <p className={`legal-links ${className ?? ''}`}>
      <LegalLink page="terms" />
      <span aria-hidden="true"> · </span>
      <LegalLink page="privacy" />
    </p>
  );
}
