import type { SiteId } from '../index';

// The hosts that have a scraper of their own. Their subdomains count too.
export const siteHosts = {
  se: 'seriouseats.com',
  fn: 'foodnetwork.com',
  ci: 'cooksillustrated.com',
  atk: 'americastestkitchen.com',
  cc: 'cookscountry.com',
} as const satisfies Record<Exclude<SiteId, 'generic'>, string>;

const sites = Object.entries(siteHosts) as [keyof typeof siteHosts, string][];

/**
 * Get the id of the site that a page is on, or `generic` if the site has no scraper
 * of its own. Use it to get the parser that goes with `scraperForUrl`.
 */
export function siteForUrl(url: string): SiteId {
  // The parser gives the host in lowercase. A full domain name can end in a dot.
  const host = URL.parse(url)?.hostname.replace(/\.$/, '') ?? '';
  const known = sites.find(
    ([, siteHost]) => host === siteHost || host.endsWith(`.${siteHost}`),
  );
  return known ? known[0] : 'generic';
}
