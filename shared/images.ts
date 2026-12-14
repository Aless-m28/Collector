/** Hosts whose images are fetched through the server proxy (same-origin, cached). */
export const IMAGE_PROXY_HOSTS = [
  's4.anilist.co',
  'upload.wikimedia.org',
  'cdn.myanimelist.net',
  'static.wikia.nocookie.net',
];

export function imageCredit(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host === 's4.anilist.co') return 'AniList';
    if (host.endsWith('wikimedia.org') || host === 'wikipedia.org') return 'Wikimedia Commons';
    if (host.endsWith('openverse.org')) return 'Openverse';
    if (host.endsWith('staticflickr.com') || host === 'flickr.com') return 'Flickr';
    if (host.endsWith('myanimelist.net')) return 'MyAnimeList';
    if (host.endsWith('fandom.com') || host === 'static.wikia.nocookie.net') return 'Fandom';
    return 'Source libre';
  } catch {
    return 'Source externe';
  }
}
