import {
  CABIN_NAV_BY_ID,
  type CabinJobId,
} from '@/components/layout/module-nav';

export const DEFAULT_CABIN_JOB: CabinJobId = 'excavator';

function isCabinJob(value: string | null): value is CabinJobId {
  return value !== null && Object.prototype.hasOwnProperty.call(CABIN_NAV_BY_ID, value);
}

/**
 * Reads `?mode=cabin&job=...` from a location search string.
 * Returns null for admin mode and safely falls back to the excavator cabin
 * when `mode=cabin` is present with a missing or unknown job.
 */
export function parseCabinJob(search: string): CabinJobId | null {
  const params = new URLSearchParams(search);
  if (params.get('mode') !== 'cabin') return null;
  const job = params.get('job');
  return isCabinJob(job) ? job : DEFAULT_CABIN_JOB;
}

export function hasCabinModeParam(search: string): boolean {
  return new URLSearchParams(search).get('mode') === 'cabin';
}

export function buildCabinUrl(job: CabinJobId, base?: string): URL {
  const url = new URL(base ?? window.location.href);
  url.searchParams.set('mode', 'cabin');
  url.searchParams.set('job', job);
  return url;
}

export function buildAdminUrl(base?: string): URL {
  const url = new URL(base ?? window.location.href);
  url.searchParams.delete('mode');
  url.searchParams.delete('job');
  return url;
}

export function writeCabinUrl(job: CabinJobId, replace = false): void {
  const url = buildCabinUrl(job);
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (replace) window.history.replaceState(window.history.state, '', next);
  else window.history.pushState(window.history.state, '', next);
}

export function writeAdminUrl(replace = false): void {
  const url = buildAdminUrl();
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (replace) window.history.replaceState(window.history.state, '', next);
  else window.history.pushState(window.history.state, '', next);
}
