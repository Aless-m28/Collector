import type { Card, Palette, WorkKind } from '@shared/types';

/**
 * Original generative illustration system.
 * Every card, character and universe gets a deterministic, distinct piece of
 * vector art derived from its seed and palette — no third-party imagery.
 */

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function rng(seed: number) {
  let s = seed || 1;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function lighten(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (num & 255) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.replace('#', ''), 16);
  const pb = parseInt(b.replace('#', ''), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

function alpha(hex: string, opacity: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${opacity})`;
}

type Kind = WorkKind | 'event' | 'work';

function sigil(cx: number, cy: number, glyph: string, color: string, rim: string, id: string): string {
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="138" fill="url(#${id}-halo)" opacity=".7"/>
    <path d="M${cx} ${cy - 158}L${cx + 132} ${cy}L${cx} ${cy + 158}L${cx - 132} ${cy}Z" fill="none" stroke="${color}" stroke-opacity=".7" stroke-width="1.4"/>
    <path d="M${cx} ${cy - 118}L${cx + 98} ${cy}L${cx} ${cy + 118}L${cx - 98} ${cy}Z" fill="none" stroke="${rim}" stroke-opacity=".3" stroke-width="1"/>
    <text x="${cx}" y="${cy + 50}" text-anchor="middle" font-family="'Cormorant Garamond', 'Times New Roman', serif" font-size="150" font-weight="700" fill="url(#${id}-glyph)" opacity=".92">${esc(glyph || '◈')}</text>
    <g stroke="${color}" stroke-opacity=".5" stroke-width="1">
      <line x1="${cx}" y1="${cy - 210}" x2="${cx}" y2="${cy - 172}"/>
      <line x1="${cx}" y1="${cy + 172}" x2="${cx}" y2="${cy + 210}"/>
      <line x1="${cx - 210}" y1="${cy}" x2="${cx - 172}" y2="${cy}"/>
      <line x1="${cx + 172}" y1="${cy}" x2="${cx + 210}" y2="${cy}"/>
    </g>
  </g>`;
}

function ornamentalRing(cx: number, cy: number, radius: number, color: string, seed: number): string {
  const random = rng(seed);
  const rotation = Math.floor(random() * 360);
  let ticks = '';
  const count = 36;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const long = i % 6 === 0;
    const r1 = radius + 8;
    const r2 = radius + (long ? 26 : 16);
    ticks += `<line x1="${cx + Math.cos(angle) * r1}" y1="${cy + Math.sin(angle) * r1}" x2="${cx + Math.cos(angle) * r2}" y2="${cy + Math.sin(angle) * r2}" stroke="${color}" stroke-opacity="${long ? 0.45 : 0.2}" stroke-width="${long ? 2 : 1}"/>`;
  }
  return `<g transform="rotate(${rotation} ${cx} ${cy})">
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${color}" stroke-opacity=".28" stroke-width="1.2"/>
    <circle cx="${cx}" cy="${cy}" r="${radius + 34}" fill="none" stroke="${color}" stroke-opacity=".1" stroke-width="1" stroke-dasharray="2 9"/>
    ${ticks}
  </g>`;
}

export interface ArtOptions {
  width?: number;
  height?: number;
  kind?: Kind;
  full?: boolean;
}

export function artSvg(
  seed: string,
  palette: Palette,
  glyph: string,
  opts: ArtOptions = {},
): string {
  const { width = 600, height = 800, kind = 'anime', full = false } = opts;
  const h = hashString(seed);
  const random = rng(h);
  const id = `a${h.toString(36)}`;
  const variant = h % 6;
  const primary = palette.primary || '#d4af37';
  const secondary = palette.secondary || '#7c5cff';
  const accent = palette.accent || '#3aa0ff';
  const rim = lighten(accent, 40);
  const cx = 300 + Math.round((random() - 0.5) * 40);
  const cy = full ? 390 : 360;

  const shards: string[] = [];
  const shardCount = 4 + (h % 4);
  for (let i = 0; i < shardCount; i++) {
    const x = random() * width;
    const y = random() * height;
    const size = 90 + random() * 260;
    const rot = random() * 360;
    shards.push(`<path d="M0 ${-size * 0.5}L${size * 0.36} ${size * 0.5}L${-size * 0.38} ${size * 0.32}Z" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)})" fill="url(#${id}-shard)" opacity="${(0.1 + random() * 0.18).toFixed(2)}"/>`);
  }

  const stars: string[] = [];
  for (let i = 0; i < 42; i++) {
    const x = random() * width;
    const y = random() * height;
    const r = random() * 1.8 + 0.2;
    stars.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="${i % 7 === 0 ? rim : '#ffffff'}" opacity="${(0.15 + random() * 0.6).toFixed(2)}"/>`);
  }

  const beams: string[] = [];
  const beamCount = 5 + (h % 5);
  for (let i = 0; i < beamCount; i++) {
    const angle = (i / beamCount) * 360 + random() * 15;
    beams.push(`<rect x="${cx - 2}" y="${cy - 420}" width="${1 + random() * 3}" height="420" fill="url(#${id}-beam)" transform="rotate(${angle.toFixed(1)} ${cx} ${cy})" opacity="${(0.12 + random() * 0.22).toFixed(2)}"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration générative">
  <defs>
    <radialGradient id="${id}-bg" cx="50%" cy="38%" r="78%">
      <stop offset="0%" stop-color="${alpha(primary, 0.34)}"/>
      <stop offset="46%" stop-color="${alpha(secondary, 0.22)}"/>
      <stop offset="100%" stop-color="#050507"/>
    </radialGradient>
    <linearGradient id="${id}-fig" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#14141c"/>
      <stop offset="55%" stop-color="#0a0a10"/>
      <stop offset="100%" stop-color="${alpha(secondary, 0.6)}"/>
    </linearGradient>
    <linearGradient id="${id}-shard" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${primary}"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="${id}-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${alpha(primary, 0.9)}"/>
      <stop offset="45%" stop-color="${alpha(primary, 0.22)}"/>
      <stop offset="100%" stop-color="${alpha(primary, 0)}"/>
    </radialGradient>
    <linearGradient id="${id}-beam" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="${rim}" stop-opacity=".8"/>
      <stop offset="100%" stop-color="${rim}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${id}-vignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#040407" stop-opacity=".66"/>
      <stop offset="30%" stop-color="#040407" stop-opacity="0"/>
      <stop offset="72%" stop-color="#040407" stop-opacity="0"/>
      <stop offset="100%" stop-color="#040407" stop-opacity=".92"/>
    </linearGradient>
    <linearGradient id="${id}-glyph" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${lighten(primary, 60)}"/>
      <stop offset="100%" stop-color="${primary}" stop-opacity=".1"/>
    </linearGradient>
  </defs>
  <rect width="600" height="800" fill="#06060a"/>
  <rect width="600" height="800" fill="url(#${id}-bg)"/>
  <g>${shards.join('')}</g>
  <g opacity=".85">${beams.join('')}</g>
  <circle cx="${cx}" cy="${cy}" r="${240 + (h % 60)}" fill="url(#${id}-halo)" opacity=".9"/>
  ${ornamentalRing(cx, cy, 168 + (h % 50), primary, h + 11)}
  ${variant % 2 === 0 ? `<circle cx="${cx}" cy="${cy - 24}" r="${120 + (h % 40)}" fill="none" stroke="${accent}" stroke-opacity=".16" stroke-width="26"/>` : ''}
  <g opacity=".95">${sigil(cx, cy, glyph, primary, rim, id)}</g>
  <g>${stars.join('')}</g>
  <rect width="600" height="800" fill="url(#${id}-vignette)"/>
  <rect x="14" y="14" width="572" height="772" fill="none" stroke="${alpha(primary, 0.35)}" stroke-width="1"/>
  <path d="M14 58V14h44M542 14h44v44M586 742v44h-44M58 786H14v-44" fill="none" stroke="${alpha(lighten(primary, 40), 0.55)}" stroke-width="2"/>
</svg>`;
}

export function cardArtSvg(card: Pick<Card, 'artSeed' | 'palette' | 'glyph' | 'workKind' | 'variant' | 'rarity'>, full = false): string {
  return portraitSvg(card.artSeed, card.palette, card.glyph, { kind: card.workKind, full });
}

export function cardArtDataUri(card: Pick<Card, 'artSeed' | 'palette' | 'glyph' | 'workKind' | 'variant' | 'rarity'>, full = false): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cardArtSvg(card, full))}`;
}

export function workArtSvg(slug: string, palette: Palette, glyph: string, kind: WorkKind): string {
  return artSvg(`universe:${slug}`, palette, glyph, { kind, width: 600, height: 400 });
}

export function characterArtSvg(slug: string, palette: Palette, glyph: string, kind: WorkKind): string {
  return portraitSvg(`character:${slug}`, palette, glyph, { kind, width: 480, height: 480 });
}

/* -------------------------------------------------------------------------
 * Procedural character portraits — original stylised anime/game illustrations.
 * Every seed yields a stable, distinct character: face, hair, eyes, outfit,
 * accessory, weapon and signature backdrop all derive from the seed.
 * ---------------------------------------------------------------------- */

const SKIN_TONES = ['#f6d7bf', '#efc5a8', '#e5b28b', '#d39a70', '#b87c55', '#96603f', '#7a4a30', '#5d3823', '#f0d5c1', '#c98e6a'];
const HAIR_TONES = ['#17141d', '#241c2b', '#3a2430', '#4b2e2a', '#6e3b2f', '#a13c3c', '#d8c9b4', '#eae3d6', '#b9c4d6', '#8ea7c9', '#4f6fa8', '#5c4a8f', '#7a4fa0', '#2f6f6a', '#5f8f5a', '#c9a24a', '#b56a3f', '#d47a94', '#6c7f8c', '#8b3a52'];
const EYE_TONES = ['#d4af37', '#7cc4ff', '#8b6bff', '#59d6a7', '#ff6b6b', '#f2b34b', '#f0ebdd', '#4fa8ff', '#b06bff', '#ff92c2', '#a3ffcf'];

export interface PortraitOptions {
  width?: number;
  height?: number;
  full?: boolean;
  kind?: Kind;
}

export function portraitSvg(seed: string, palette: Palette, glyph: string, opts: PortraitOptions = {}): string {
  const { width = 600, height = 800, kind = 'anime', full = false } = opts;
  const h = hashString(seed);
  const rand = rng(h);

  const primary = palette.primary || '#d4af37';
  const secondary = palette.secondary || '#7c5cff';
  const accent = palette.accent || '#3aa0ff';
  const rim = lighten(accent, 46);
  const id = `p${h.toString(36)}`;

  const skin = SKIN_TONES[h % SKIN_TONES.length];
  const hair = HAIR_TONES[Math.floor(h / 11) % HAIR_TONES.length];
  const eyeColor = EYE_TONES[Math.floor(h / 131) % EYE_TONES.length];
  const hairLight = lighten(hair, 40);
  const hairDark = lighten(hair, -32);
  const skinShade = lighten(skin, -30);
  const cloth = mix(secondary, '#0a0a10', 0.52);
  const clothDark = lighten(cloth, -26);
  const inner = mix(primary, '#0c0b10', 0.6);

  const featureSeed = hashString(`${seed}:features`);
  const hairStyle = featureSeed % 6;
  const bangsStyle = Math.floor(featureSeed / 6) % 6;
  const outfitStyle = Math.floor(featureSeed / 36) % 6;
  const weaponStyle = Math.floor(featureSeed / 216) % 7;
  const expression = Math.floor(featureSeed / 1512) % 5;
  const accessory = Math.floor(featureSeed / 7560) % 9;
  const hasEarring = Math.floor(featureSeed / 68040) % 3 === 0;

  /* ---------- backdrop ---------- */
  const stars: string[] = [];
  for (let i = 0; i < 30; i++) {
    stars.push(`<circle cx="${(rand() * 600).toFixed(1)}" cy="${(rand() * 800).toFixed(1)}" r="${(rand() * 1.8 + 0.3).toFixed(2)}" fill="${i % 6 === 0 ? rim : '#ffffff'}" opacity="${(0.12 + rand() * 0.45).toFixed(2)}"/>`);
  }
  const rays: string[] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * 360 + rand() * 8;
    rays.push(`<rect x="298" y="${210 - 440}" width="${1 + rand() * 3}" height="440" fill="url(#${id}-beam)" transform="rotate(${angle.toFixed(1)} 300 360)" opacity="${(0.1 + rand() * 0.2).toFixed(2)}"/>`);
  }
  const particles: string[] = [];
  for (let i = 0; i < 16; i++) {
    const px = 40 + rand() * 520;
    const py = 160 + rand() * 560;
    if (kind === 'game') {
      particles.push(`<rect x="${px.toFixed(0)}" y="${py.toFixed(0)}" width="${(2 + rand() * 4).toFixed(1)}" height="${(2 + rand() * 4).toFixed(1)}" fill="${i % 3 === 0 ? rim : accent}" opacity="${(0.2 + rand() * 0.5).toFixed(2)}" transform="rotate(${(rand() * 45).toFixed(0)} ${px.toFixed(0)} ${py.toFixed(0)})"/>`);
    } else if (kind === 'manga') {
      particles.push(`<path d="M${px.toFixed(0)} ${py.toFixed(0)} l${(3 + rand() * 6).toFixed(0)} ${(3 + rand() * 10).toFixed(0)}" stroke="${i % 2 === 0 ? rim : '#101018'}" stroke-width="2" opacity="${(0.2 + rand() * 0.4).toFixed(2)}"/>`);
    } else {
      particles.push(`<ellipse cx="${px.toFixed(0)}" cy="${py.toFixed(0)}" rx="${(3 + rand() * 4).toFixed(1)}" ry="${(1.4 + rand() * 2).toFixed(1)}" fill="${i % 4 === 0 ? '#ffd9e6' : i % 3 === 0 ? rim : primary}" opacity="${(0.2 + rand() * 0.5).toFixed(2)}" transform="rotate(${(rand() * 160 - 80).toFixed(0)} ${px.toFixed(0)} ${py.toFixed(0)})"/>`);
    }
  }

  let scene = `<circle cx="300" cy="330" r="${full ? 232 : 222}" fill="url(#${id}-halo)" opacity=".85"/>`;
  scene += `<g opacity=".55"><circle cx="300" cy="330" r="244" fill="none" stroke="${alpha(primary, 0.4)}" stroke-width="1" stroke-dasharray="3 12"/><circle cx="300" cy="330" r="268" fill="none" stroke="${alpha(accent, 0.22)}" stroke-width="1"/></g>`;

  if (kind === 'game') {
    scene += `<g opacity=".5" stroke="${alpha(accent, 0.4)}" stroke-width="1">`;
    for (let i = -5; i <= 5; i++) scene += `<line x1="300" y1="540" x2="${300 + i * 96}" y2="800"/>`;
    [556, 580, 620, 676, 748].forEach((y) => { scene += `<line x1="0" y1="${y}" x2="600" y2="${y}"/>`; });
    scene += '</g>';
    scene += `<g fill="#08080e" opacity=".9"><rect x="20" y="520" width="46" height="120"/><rect x="74" y="548" width="34" height="92"/><rect x="500" y="510" width="58" height="130"/><rect x="468" y="556" width="26" height="84"/></g>`;
    scene += `<g fill="${alpha(accent, 0.8)}" opacity=".5">${[36, 52, 86, 512, 532, 566].map((x, i) => `<rect x="${x}" y="${530 + (i % 3) * 11}" width="2" height="2"/>`).join('')}</g>`;
  } else if (kind === 'manga') {
    scene += `<rect width="600" height="800" fill="url(#${id}-dots)" opacity=".5"/>`;
    scene += `<g stroke="#07070a" stroke-opacity=".55" stroke-width="22"><line x1="-40" y1="640" x2="240" y2="360"/><line x1="360" y1="800" x2="640" y2="470"/><line x1="-30" y1="300" x2="150" y2="120"/></g>`;
    scene += `<g stroke="${alpha(rim, 0.35)}" stroke-width="1.5"><line x1="-40" y1="660" x2="240" y2="380"/><line x1="360" y1="820" x2="660" y2="464"/></g>`;
  } else {
    scene += `<circle cx="300" cy="320" r="${178 + (h % 30)}" fill="url(#${id}-moon)" opacity=".9"/>`;
    scene += `<g fill="#08070c" opacity=".75"><path d="M0 700 L90 560 L150 640 L232 540 L310 690 L400 600 L480 700 L600 590 L600 800 L0 800 Z"/></g>`;
  }
  scene += `<g>${rays.join('')}</g><g>${stars.join('')}</g>`;

  /* ---------- weapon behind the character ---------- */
  let weapon = '';
  if (weaponStyle === 1 || weaponStyle === 5) {
    weapon = `<g transform="rotate(${weaponStyle === 1 ? -26 : 24} ${weaponStyle === 1 ? 470 : 140} 500)">
      <rect x="${weaponStyle === 1 ? 468 : 132}" y="110" width="11" height="360" rx="2" fill="url(#${id}-steel)"/>
      <rect x="${weaponStyle === 1 ? 471 : 135}" y="112" width="2.5" height="356" fill="#ffffff" opacity=".35"/>
      <rect x="${weaponStyle === 1 ? 452 : 118}" y="466" width="43" height="7" rx="3" fill="${primary}" opacity=".85"/>
      <rect x="${weaponStyle === 1 ? 468 : 134}" y="473" width="8" height="92" rx="4" fill="#16121d"/>
      <rect x="${weaponStyle === 1 ? 468 : 134}" y="500" width="8" height="34" fill="${primary}" opacity=".25"/>
    </g>`;
  } else if (weaponStyle === 2) {
    weapon = `<g><rect x="130" y="160" width="7" height="640" fill="#241f2d"/><rect x="132" y="160" width="2" height="640" fill="${primary}" opacity=".5"/><circle cx="133" cy="152" r="30" fill="url(#${id}-halo)" stroke="${primary}" stroke-opacity=".6"/><circle cx="133" cy="152" r="14" fill="${glowColor(primary)}" opacity=".8"/></g>`;
  } else if (weaponStyle === 3) {
    weapon = `<g><path d="M150 780 L164 240" stroke="#241f2d" stroke-width="9" stroke-linecap="round"/><path d="M164 248 C260 190 380 214 418 300 C350 268 264 284 186 344 Z" fill="url(#${id}-steel)" opacity=".9"/><path d="M164 248 C250 210 350 226 396 284" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.5"/></g>`;
  } else if (weaponStyle === 4) {
    weapon = `<g transform="rotate(18 430 520)"><path d="M416 180 L454 180 L444 520 L426 520 Z" fill="url(#${id}-steel)" opacity=".92"/><path d="M436 184 L438 516" stroke="#fff" stroke-opacity=".35" stroke-width="2"/><rect x="414" y="514" width="44" height="9" rx="4" fill="${primary}" opacity=".8"/><rect x="428" y="521" width="12" height="96" rx="5" fill="#16121d"/></g>`;
  } else if (weaponStyle === 6) {
    weapon = `<g opacity=".75"><path d="M238 640 C130 560 96 420 150 336 C188 430 236 492 306 548 Z" fill="url(#${id}-wing)"/><path d="M362 640 C470 560 504 420 450 336 C412 430 364 492 294 548 Z" fill="url(#${id}-wing)"/></g>`;
  }

  /* ---------- back hair ---------- */
  const hairFill = `url(#${id}-hair)`;
  let backHair = '';
  if (hairStyle === 0) {
    backHair = `<path d="M178 800 C158 662 168 500 186 398 C196 288 238 206 300 206 C362 206 404 288 414 398 C432 500 442 662 422 800 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".6" stroke-width="2"/>`;
  } else if (hairStyle === 1) {
    backHair = `<path d="M194 470 C184 296 236 208 300 208 C364 208 416 296 406 470 C400 518 360 542 300 542 C240 542 200 518 194 470 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".6" stroke-width="2"/><path d="M396 300 C468 292 504 366 488 462 C476 536 438 596 408 636 C432 548 444 438 390 386 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".5" stroke-width="2"/>`;
  } else if (hairStyle === 2) {
    backHair = `<path d="M194 470 C184 296 236 208 300 208 C364 208 416 296 406 470 C400 518 360 542 300 542 C240 542 200 518 194 470 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".6" stroke-width="2"/><path d="M206 372 C150 424 132 520 162 596 C178 638 208 654 226 632 C184 556 194 466 236 426 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".5" stroke-width="2"/><path d="M394 372 C450 424 468 520 438 596 C422 638 392 654 374 632 C416 556 406 466 364 426 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".5" stroke-width="2"/>`;
  } else if (hairStyle === 3) {
    backHair = `<path d="M184 484 C176 300 232 208 300 208 C368 208 424 300 416 484 C396 526 350 542 300 542 C250 542 204 526 184 484 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".6" stroke-width="2"/>`;
  } else if (hairStyle === 4) {
    backHair = `<path d="M300 190 L350 214 L394 198 L414 252 L446 262 L430 318 L452 354 L410 376 L408 430 L362 420 L340 468 L300 436 L260 468 L238 420 L192 430 L190 376 L148 354 L170 318 L154 262 L186 252 L206 198 L250 214 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".55" stroke-width="2"/>`;
  } else {
    backHair = `<path d="M176 800 C154 664 164 506 184 400 C194 288 236 206 300 206 C364 206 406 288 416 400 C436 506 446 664 424 800 C404 754 392 786 366 756 C344 790 324 768 300 800 C276 768 256 790 234 756 C208 786 196 754 176 800 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".6" stroke-width="2"/>`;
  }
  backHair += `<path d="M206 300 C238 250 268 232 302 228" fill="none" stroke="${hairLight}" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/><path d="M398 330 C404 396 404 470 394 528" fill="none" stroke="${hairLight}" stroke-opacity=".28" stroke-width="2" stroke-linecap="round"/>`;

  /* ---------- outfit ---------- */
  let outfit = `<path d="M78 800 C92 696 156 628 238 604 L300 664 L362 604 C444 628 508 696 522 800 Z" fill="url(#${id}-cloth)" stroke="${lighten(cloth, 14)}" stroke-opacity=".4" stroke-width="1.5"/>`;
  if (outfitStyle === 0) {
    outfit += `<path d="M238 604 L300 664 L262 800 L198 800 Z" fill="${clothDark}"/><path d="M362 604 L300 664 L338 800 L402 800 Z" fill="${clothDark}"/><path d="M238 604 C248 552 352 552 362 604 L340 620 C330 586 270 586 260 620 Z" fill="${lighten(cloth, 8)}" stroke="${primary}" stroke-opacity=".5" stroke-width="1.5"/><path d="M260 620 L300 664 L340 620 L356 640 L300 716 L244 640 Z" fill="${inner}"/><path d="M300 716 L300 800" stroke="${primary}" stroke-opacity=".4" stroke-width="1.5"/>`;
  } else if (outfitStyle === 1) {
    outfit += `<path d="M240 606 L300 690 L360 606 L386 626 L300 780 L214 626 Z" fill="${inner}" stroke="${primary}" stroke-opacity=".35"/><path d="M300 690 L300 800" stroke="${primary}" stroke-opacity=".25"/><path d="M240 606 C252 562 348 562 360 606" fill="none" stroke="${primary}" stroke-opacity=".55" stroke-width="3"/>`;
  } else if (outfitStyle === 2) {
    outfit += `<path d="M220 622 C204 540 396 540 380 622 C356 574 244 574 220 622 Z" fill="${lighten(cloth, 10)}" stroke="${primary}" stroke-opacity=".35"/><path d="M300 664 L300 800" stroke="${clothDark}" stroke-width="2"/><path d="M254 640 L300 664 L346 640 L370 672 L300 760 L230 672 Z" fill="${inner}" opacity=".9"/>`;
  } else if (outfitStyle === 3) {
    outfit += `<path d="M228 604 C244 574 356 574 372 604 L390 626 L300 700 L210 626 Z" fill="${clothDark}"/><path d="M300 700 L300 800" stroke="${rim}" stroke-opacity=".55" stroke-width="2"/><path d="M244 660 L272 700 M356 660 L328 700" stroke="${primary}" stroke-opacity=".55" stroke-width="2"/><circle cx="300" cy="700" r="5" fill="${primary}" opacity=".8"/><path d="M198 720 C218 682 254 662 276 654" fill="none" stroke="${rim}" stroke-opacity=".3" stroke-width="1.5"/>`;
  } else if (outfitStyle === 4) {
    outfit += `<path d="M214 640 C212 596 242 574 266 566 L300 700 L238 706 Z" fill="url(#${id}-steel)" opacity=".85"/><path d="M386 640 C388 596 358 574 334 566 L300 700 L362 706 Z" fill="url(#${id}-steel)" opacity=".85"/><path d="M240 606 C256 578 344 578 360 606 L348 636 L300 682 L252 636 Z" fill="${inner}"/><circle cx="300" cy="654" r="8" fill="none" stroke="${primary}" stroke-opacity=".7" stroke-width="2"/>`;
  } else {
    outfit += `<path d="M244 604 C258 576 342 576 356 604 L366 626 L300 690 L234 626 Z" fill="${lighten(cloth, 12)}"/><path d="M278 626 L300 690 L322 626" fill="none" stroke="${primary}" stroke-opacity=".45" stroke-width="2"/><path d="M266 646 L266 800 M334 646 L334 800" stroke="${clothDark}" stroke-opacity=".7"/><path d="M212 640 C232 622 254 612 272 608" fill="none" stroke="${primary}" stroke-opacity=".3" stroke-width="2"/>`;
  }

  /* ---------- facial features ---------- */
  const eyeY = 396;
  const eyeX = 252;
  const fierce = expression === 2 || expression === 4;
  const soft = expression === 1;
  const smirk = expression === 3;

  function eye(cx: number, mirror: 1 | -1): string {
    const rot = fierce ? 6 * mirror : 0;
    const lid = soft ? `<path d="M${cx - 32} ${eyeY - 12} Q${cx} ${eyeY - 30} ${cx + 32} ${eyeY - 12} L${cx + 32} ${eyeY + 2} Q${cx} ${eyeY - 10} ${cx - 32} ${eyeY + 2} Z" fill="${skin}" opacity=".95"/>` : '';
    const squint = smirk && mirror === -1 ? ` transform="translate(0 ${eyeY}) scale(1 .62) translate(0 ${-eyeY})"` : '';
    return `<g transform="rotate(${rot} ${cx} ${eyeY})"><g${squint}>
      <ellipse cx="${cx}" cy="${eyeY}" rx="31" ry="22" fill="#f5f0e6"/>
      <ellipse cx="${cx}" cy="${eyeY + 1}" rx="17" ry="19" fill="url(#${id}-iris)"/>
      <ellipse cx="${cx}" cy="${eyeY + 1}" rx="7" ry="11" fill="#0a0910"/>
      <circle cx="${cx + 7}" cy="${eyeY - 8}" r="5.5" fill="#ffffff" opacity=".92"/>
      <circle cx="${cx - 6}" cy="${eyeY + 9}" r="2.6" fill="#ffffff" opacity=".55"/>
      <circle cx="${cx + 12}" cy="${eyeY + 6}" r="2" fill="${rim}" opacity=".7"/>
      <path d="M${cx - 34} ${eyeY - 3} Q${cx} ${eyeY - 28} ${cx + 34} ${eyeY - 6}" fill="none" stroke="#15101a" stroke-width="6.5" stroke-linecap="round"/>
      <path d="M${cx - 20} ${eyeY + 18} Q${cx} ${eyeY + 24} ${cx + 20} ${eyeY + 17}" fill="none" stroke="${skinShade}" stroke-width="2" opacity=".8"/>
      ${lid}
    </g></g>
    <path d="M${cx - 30} ${eyeY - 44} Q${cx - (fierce ? 0 : 4)} ${eyeY - (fierce ? 54 : 58)} ${cx + 28} ${eyeY - (fierce ? 46 : 50)}" fill="none" stroke="${hairDark}" stroke-width="5" stroke-linecap="round" opacity=".9"/>`;
  }

  const mouth = expression === 3
    ? `<path d="M282 486 Q302 478 320 482" fill="none" stroke="#7c4a45" stroke-width="3" stroke-linecap="round"/><path d="M314 480 L322 477" stroke="#7c4a45" stroke-width="2" stroke-linecap="round"/>`
    : expression === 4
      ? `<path d="M286 480 Q300 472 314 480 Q314 496 300 498 Q286 496 286 480 Z" fill="#4b2429"/><path d="M290 482 Q300 478 310 482" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/>`
      : expression === 1
        ? `<path d="M284 482 Q300 496 316 482" fill="none" stroke="#8a554d" stroke-width="2.6" stroke-linecap="round"/>`
        : `<path d="M284 484 Q300 490 316 484" fill="none" stroke="#8a554d" stroke-width="2.4" stroke-linecap="round"/>`;

  const scar = accessory === 4 ? `<path d="M330 348 L356 462" stroke="#7f3f3f" stroke-width="3" opacity=".8"/><path d="M338 390 L356 386 M334 420 L352 416" stroke="#b96a5f" stroke-width="2" opacity=".7"/>` : '';

  /* ---------- bangs ---------- */
  let bangs = '';
  const fringe = `<path d="M198 352 C200 262 244 210 300 210 C356 210 400 262 402 352 C388 316 376 292 356 274 L348 336 L324 278 L302 340 L280 282 L258 338 L246 278 C228 296 210 320 198 352 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".55" stroke-width="2"/>`;
  if (bangsStyle === 0) bangs = fringe;
  else if (bangsStyle === 1) bangs = `<path d="M198 352 C200 268 240 210 300 210 C360 210 400 268 402 352 C392 308 372 280 344 264 C334 304 320 330 300 348 C280 330 266 304 256 264 C228 280 208 308 198 352 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".55" stroke-width="2"/>`;
  else if (bangsStyle === 2) bangs = `<path d="M198 350 C200 258 244 208 300 208 C356 208 400 258 402 350 L396 330 L300 346 L204 330 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".55" stroke-width="2"/><path d="M196 330 C188 420 194 500 208 548 L232 536 C216 464 216 394 222 336 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".45" stroke-width="2"/><path d="M404 330 C412 420 406 500 392 548 L368 536 C384 464 384 394 378 336 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".45" stroke-width="2"/>`;
  else if (bangsStyle === 3) bangs = `<path d="M198 354 C200 262 244 210 300 210 C356 210 398 258 402 342 C380 278 338 288 310 322 C284 354 246 372 198 354 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".55" stroke-width="2"/><path d="M300 220 C324 256 326 310 308 350" fill="none" stroke="${hairLight}" stroke-opacity=".4" stroke-width="2.5"/>`;
  else if (bangsStyle === 4) bangs = `<path d="M198 348 L212 300 L238 322 L250 264 L282 302 L300 238 L322 300 L354 260 L368 320 L396 296 L402 352 C380 330 360 318 338 314 L330 356 L306 318 L282 360 L258 316 C232 322 212 332 198 348 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".55" stroke-width="2"/>`;
  else bangs = `<path d="M198 352 C200 260 244 210 300 210 C356 210 400 260 402 352 C390 298 370 274 350 264 L342 332 L318 272 L300 338 L278 274 L256 332 L242 266 C222 286 206 316 198 352 Z" fill="${hairFill}" stroke="${hairDark}" stroke-opacity=".55" stroke-width="2"/><path d="M250 300 C260 350 258 400 248 440" fill="none" stroke="${hairLight}" stroke-opacity=".35" stroke-width="2"/>`;
  bangs += `<path d="M226 264 C250 232 274 218 300 216" fill="none" stroke="${hairLight}" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/><path d="M344 228 C368 242 382 266 388 292" fill="none" stroke="${hairLight}" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"/>`;

  /* ---------- accessories ---------- */
  let preAccessory = '';
  let postAccessory = '';
  let faceMask = '';
  if (accessory === 5) preAccessory = `<path d="M224 250 C210 212 218 174 240 156 C250 190 254 218 252 248 Z" fill="url(#${id}-horn)" stroke="${lighten(primary, 20)}" stroke-opacity=".5"/><path d="M376 250 C390 212 382 174 360 156 C350 190 346 218 348 248 Z" fill="url(#${id}-horn)" stroke="${lighten(primary, 20)}" stroke-opacity=".5"/>`;
  else if (accessory === 6) preAccessory = `<g><ellipse cx="300" cy="152" rx="96" ry="20" fill="none" stroke="${primary}" stroke-opacity=".8" stroke-width="4"/><ellipse cx="300" cy="152" rx="112" ry="26" fill="none" stroke="${rim}" stroke-opacity=".35" stroke-width="1.5"/><circle cx="300" cy="152" r="4" fill="#fff" opacity=".8"/></g>`;
  else if (accessory === 1) postAccessory = `<path d="M198 322 C246 302 354 302 402 322 L400 348 C352 328 248 328 200 348 Z" fill="${mix(primary, '#0b0b10', 0.35)}" stroke="${lighten(primary, 30)}" stroke-opacity=".5"/><path d="M208 336 L150 380 L158 400 L212 360 Z" fill="${mix(primary, '#0b0b10', 0.5)}"/><path d="M392 336 L452 376 L444 398 L388 360 Z" fill="${mix(primary, '#0b0b10', 0.5)}"/>`;
  else if (accessory === 2) postAccessory = `<path d="M208 372 C252 356 348 356 392 372 L392 402 C348 386 252 386 208 402 Z" fill="${alpha(accent, 0.35)}" stroke="${rim}" stroke-opacity=".7" stroke-width="2"/><path d="M216 386 C260 374 340 374 384 386" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>`;
  else if (accessory === 3) faceMask = `<path d="M232 446 C266 462 334 462 368 446 L356 506 C334 526 266 526 244 506 Z" fill="${clothDark}" stroke="${lighten(cloth, 18)}" stroke-opacity=".5"/><path d="M244 470 C280 480 320 480 356 470" fill="none" stroke="${primary}" stroke-opacity=".4" stroke-width="1.5"/><path d="M268 500 C288 508 312 508 332 500" fill="none" stroke="${lighten(cloth, 20)}" stroke-opacity=".4"/>`;
  else if (accessory === 7) postAccessory = `<g fill="none" stroke="${rim}" stroke-opacity=".75" stroke-width="2"><rect x="218" y="374" width="64" height="44" rx="8"/><rect x="318" y="374" width="64" height="44" rx="8"/><path d="M282 392 Q300 384 318 392"/></g>`;
  else if (accessory === 8) faceMask = `<path d="M232 350 L356 344 L360 450 L238 458 Z" fill="${alpha(primary, 0.16)}" opacity=".9"/>`;

  const earrings = hasEarring ? `<g fill="${primary}"><path d="M196 430 l7 12 l-7 12 l-7 -12 Z"/><path d="M404 430 l7 12 l-7 12 l-7 -12 Z"/></g>` : '';

  /* ---------- aura foreground ---------- */
  const aura = `<g fill="none" stroke-linecap="round">
    <path d="M74 764 C150 664 126 556 198 492" stroke="${alpha(primary, 0.5)}" stroke-width="2"/>
    <path d="M526 764 C450 664 474 556 402 492" stroke="${alpha(accent, 0.45)}" stroke-width="2"/>
    <path d="M104 700 C160 620 150 540 196 500" stroke="${alpha(rim, 0.3)}" stroke-width="4" opacity=".6"/>
    <path d="M496 700 C440 620 450 540 404 500" stroke="${alpha(rim, 0.3)}" stroke-width="4" opacity=".6"/>
  </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration originale de personnage">
  <defs>
    <radialGradient id="${id}-bg" cx="50%" cy="40%" r="80%">
      <stop offset="0%" stop-color="${alpha(primary, 0.3)}"/>
      <stop offset="48%" stop-color="${alpha(secondary, 0.24)}"/>
      <stop offset="100%" stop-color="#050509"/>
    </radialGradient>
    <radialGradient id="${id}-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${alpha(primary, 0.75)}"/>
      <stop offset="46%" stop-color="${alpha(primary, 0.2)}"/>
      <stop offset="100%" stop-color="${alpha(primary, 0)}"/>
    </radialGradient>
    <radialGradient id="${id}-moon" cx="45%" cy="42%" r="58%">
      <stop offset="0%" stop-color="${lighten(primary, 40)}" stop-opacity=".5"/>
      <stop offset="70%" stop-color="${alpha(secondary, 0.18)}"/>
      <stop offset="100%" stop-color="${alpha(secondary, 0)}"/>
    </radialGradient>
    <linearGradient id="${id}-beam" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="${rim}" stop-opacity=".7"/>
      <stop offset="100%" stop-color="${rim}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${id}-skin" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="${lighten(skin, 16)}"/>
      <stop offset="55%" stop-color="${skin}"/>
      <stop offset="100%" stop-color="${skinShade}"/>
    </linearGradient>
    <linearGradient id="${id}-hair" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stop-color="${lighten(hair, 26)}"/>
      <stop offset="40%" stop-color="${hair}"/>
      <stop offset="100%" stop-color="${hairDark}"/>
    </linearGradient>
    <radialGradient id="${id}-iris" cx="45%" cy="38%" r="65%">
      <stop offset="0%" stop-color="${lighten(eyeColor, 50)}"/>
      <stop offset="55%" stop-color="${eyeColor}"/>
      <stop offset="100%" stop-color="${lighten(eyeColor, -60)}"/>
    </radialGradient>
    <linearGradient id="${id}-cloth" x1="0" y1="0" x2="0.5" y2="1">
      <stop offset="0%" stop-color="${lighten(cloth, 16)}"/>
      <stop offset="55%" stop-color="${cloth}"/>
      <stop offset="100%" stop-color="${clothDark}"/>
    </linearGradient>
    <linearGradient id="${id}-steel" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#3d3a4b"/>
      <stop offset="35%" stop-color="#cfd6e4"/>
      <stop offset="55%" stop-color="#838ba0"/>
      <stop offset="100%" stop-color="#24202e"/>
    </linearGradient>
    <linearGradient id="${id}-horn" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="${mix(primary, '#0b0b10', 0.45)}"/>
      <stop offset="100%" stop-color="${lighten(primary, 40)}"/>
    </linearGradient>
    <linearGradient id="${id}-wing" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="${alpha(accent, 0.15)}"/>
      <stop offset="55%" stop-color="${alpha(primary, 0.4)}"/>
      <stop offset="100%" stop-color="${alpha(rim, 0.05)}"/>
    </linearGradient>
    <linearGradient id="${id}-vignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#040407" stop-opacity=".45"/>
      <stop offset="24%" stop-color="#040407" stop-opacity="0"/>
      <stop offset="70%" stop-color="#040407" stop-opacity="0"/>
      <stop offset="100%" stop-color="#040407" stop-opacity=".95"/>
    </linearGradient>
    <pattern id="${id}-dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.7" fill="${accent}" opacity=".28"/><circle cx="12" cy="12" r="1" fill="#ffffff" opacity=".12"/></pattern>
  </defs>
  <rect width="600" height="800" fill="#06060a"/>
  <rect width="600" height="800" fill="url(#${id}-bg)"/>
  ${scene}
  <g opacity=".9">${particles.join('')}</g>
  ${weapon}
  ${backHair}
  <ellipse cx="300" cy="786" rx="240" ry="26" fill="${alpha(primary, 0.18)}"/>
  ${outfit}
  <path d="M262 500 L338 500 L346 600 C322 616 278 616 254 600 Z" fill="url(#${id}-skin)"/>
  <path d="M262 500 C282 520 318 520 338 500 L338 526 C318 544 282 544 262 526 Z" fill="${alpha(skinShade, 0.55)}"/>
  <path d="M300 236 C238 236 199 284 200 362 C201 438 232 500 300 538 C368 500 399 438 400 362 C401 284 362 236 300 236 Z" fill="url(#${id}-skin)" stroke="${alpha(skinShade, 0.6)}" stroke-width="1.5"/>
  <ellipse cx="362" cy="398" rx="34" ry="78" fill="${alpha(skinShade, 0.16)}"/>
  <ellipse cx="236" cy="380" rx="26" ry="58" fill="${alpha(lighten(skin, 26), 0.14)}"/>
  <path d="M200 380 c-16 -12 -30 2 -26 22 c4 22 16 34 30 30" fill="url(#${id}-skin)" stroke="${alpha(skinShade, 0.5)}"/>
  <path d="M400 380 c16 -12 30 2 26 22 c-4 22 -16 34 -30 30" fill="url(#${id}-skin)" stroke="${alpha(skinShade, 0.5)}"/>
  <path d="M372 396 c8 4 10 14 6 22 M228 396 c-8 4 -10 14 -6 22" fill="none" stroke="${alpha(skinShade, 0.7)}" stroke-width="1.5"/>
  <path d="M200 362 C201 438 232 500 300 538" fill="none" stroke="${rim}" stroke-opacity=".22" stroke-width="3"/>
  <path d="M228 322 C254 300 286 292 316 296" fill="none" stroke="${lighten(skin, 20)}" stroke-opacity=".35" stroke-width="2"/>
  <ellipse cx="238" cy="442" rx="20" ry="8" fill="${alpha('#e07a72', 0.16)}"/>
  <ellipse cx="362" cy="442" rx="20" ry="8" fill="${alpha('#e07a72', 0.16)}"/>
  <path d="M292 442 Q304 452 296 460" fill="none" stroke="${alpha(skinShade, 0.75)}" stroke-width="2" stroke-linecap="round"/>
  <text x="150" y="770" text-anchor="middle" font-family="'Cormorant Garamond', 'Times New Roman', serif" font-size="64" font-weight="700" fill="${alpha(primary, 0.16)}">${esc(glyph || '◈')}</text>
  <path d="M120 754 C160 722 214 700 252 690" fill="none" stroke="${alpha(primary, 0.22)}" stroke-width="1.5"/>
  ${eye(eyeX, 1)}
  ${eye(600 - eyeX, -1)}
  ${earrings}
  ${scar}
  ${mouth}
  ${faceMask}
  ${bangs}
  ${preAccessory}
  ${postAccessory}
  <text x="548" y="766" text-anchor="end" font-family="'Cormorant Garamond', 'Times New Roman', serif" font-size="150" font-weight="700" fill="url(#${id}-halo)" opacity=".12">${esc(glyph || '◈')}</text>
  ${aura}
  <rect width="600" height="800" fill="url(#${id}-vignette)"/>
  <path d="M12 54V12h42M546 12h42v42M588 746v42h-42M54 788H12v-42" fill="none" stroke="${alpha(lighten(primary, 30), 0.4)}" stroke-width="2"/>
</svg>`;
}

function glowColor(hex: string): string {
  return lighten(hex, 50);
}
