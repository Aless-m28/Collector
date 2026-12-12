import { IMAGE_PROXY_HOSTS, imageCredit } from '@shared/images';

const PROXY_HOSTS = new Set(IMAGE_PROXY_HOSTS);

/** Return a same-origin proxy URL for known image hosts, or the original HTTPS URL. */
export function externalImageSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/api/image?')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    if (PROXY_HOSTS.has(parsed.hostname)) {
      return `/api/image?url=${encodeURIComponent(parsed.toString())}`;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export { imageCredit };
