import { useEffect, useState, type CSSProperties } from 'react';
import { externalImageSrc } from '../lib/images';

/**
 * Show a real image when one exists, and the deterministic original SVG otherwise.
 * A broken or blocked remote image falls back to the SVG instead of an empty box.
 */
export function ArtImage({
  url,
  fallback,
  alt = '',
  className,
  style,
  eager = false,
}: {
  url?: string | null;
  fallback: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  eager?: boolean;
}) {
  const src = externalImageSrc(url);
  const [failed, setFailed] = useState(false);
  const [retried, setRetried] = useState(false);

  useEffect(() => {
    setFailed(false);
    setRetried(false);
  }, [src]);

  const filled: CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', ...style };

  if (!src || failed) {
    return <div className={`art-image-fallback ${className ?? ''}`} style={filled} dangerouslySetInnerHTML={{ __html: fallback }} />;
  }

  // Un 404 Fandom peut être mis en cache par le navigateur : on retente une fois
  // avec un paramètre anti-cache avant d'afficher le visuel de secours.
  const retrySrc = retried ? `${src}${src.includes('?') ? '&' : '?'}_retry=1` : src;

  return (
    <img
      src={retrySrc}
      alt={alt}
      className={className}
      style={filled}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (retried) setFailed(true);
        else setRetried(true);
      }}
    />
  );
}
