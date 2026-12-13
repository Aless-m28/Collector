/**
 * Booster artwork helper.
 * Kept apart from the 3D pack so pages can show the art without loading three.js.
 */

const ART_BASE = `${import.meta.env.BASE_URL}art/`;

const ART_MAP: Record<string, string> = {
  anime: `${ART_BASE}booster-anime.jpg`,
  manga: `${ART_BASE}booster-manga.jpg`,
  gaming: `${ART_BASE}booster-gaming.jpg`,
  character: `${ART_BASE}booster-multiverse.jpg`,
  multiverse: `${ART_BASE}booster-multiverse.jpg`,
  void: `${ART_BASE}booster-multiverse.jpg`,
  eclipse: `${ART_BASE}booster-multiverse.jpg`,
  neon: `${ART_BASE}booster-gaming.jpg`,
  blades: `${ART_BASE}booster-anime.jpg`,
};

export function boosterImage(art: string): string {
  return ART_MAP[art] ?? ART_MAP.multiverse;
}
