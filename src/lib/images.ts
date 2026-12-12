import { IMAGE_PROXY_HOSTS, imageCredit } from '@shared/images';
import { STATIC_DEMO } from './staticData';

const PROXY_HOSTS = new Set(IMAGE_PROXY_HOSTS);

/** Return a same-origin proxy URL for known image hosts, or the original HTTPS URL. */
export function externalImageSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/api/image?')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    // A static host has no /api/image proxy: let the browser load the source directly.
    if (STATIC_DEMO) return parsed.toString();
    if (PROXY_HOSTS.has(parsed.hostname)) {
      return `/api/image?url=${encodeURIComponent(parsed.toString())}`;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export { imageCredit };
