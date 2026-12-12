/**
 * SEASON 2 IDENTITY — change the game's name and look here.
 *
 * NAME: the game's name everywhere (logo, splash, menus, PWA title at build time).
 * Five suggestions, best first:
 *   1. GAINLINE   — the line every attack has to cross. Short, punchy, sounds like a franchise.
 *   2. BLINDSIDE  — the flanker's side of the scrum; also "hit you from nowhere".
 *   3. OFFLOAD    — the most exciting skill in rugby, one bold word.
 *   4. BREAKAWAY  — a clean line-break, pure speed.
 *   5. TRYTIME    — friendly, arcade, easy for anyone to say.
 *
 * THEME: the design system. 'volt' (graphite + electric lime, wide type), 'royal' (midnight
 * + champagne gold, condensed type) or 'signal' (ink + signal red, rounded geometric type).
 */
export const NAME_OPTIONS = ['GAINLINE', 'BLINDSIDE', 'OFFLOAD', 'BREAKAWAY', 'TRYTIME'] as const;

export const BRAND = {
  /** the game's name; one config value */
  name: 'GAINLINE' as string,
  /** shown under the logo */
  edition: 'SEASON 2',
  tagline: 'Rugby, under the lights.',
  theme: 'volt' as Theme,
};

export type Theme = 'volt' | 'royal' | 'signal' | 'classic';
export const THEMES: { id: Theme; name: string; note: string }[] = [
  { id: 'volt', name: 'Volt', note: 'Graphite and electric lime' },
  { id: 'royal', name: 'Royal', note: 'Midnight and champagne gold' },
  { id: 'signal', name: 'Signal', note: 'Ink black and signal red' },
  { id: 'classic', name: 'Classic', note: 'The Season 1 look' },
];

/** "GAINLINE" → ["GAIN", "LINE"]: the logo sets the second half in the accent colour. */
export function nameParts(name = BRAND.name): [string, string] {
  const n = name.toUpperCase();
  const sp = n.indexOf(' ');
  if (sp > 0) return [n.slice(0, sp), n.slice(sp + 1)];
  const known = ['LINE', 'SIDE', 'LOAD', 'AWAY', 'TIME'];
  for (const k of known) if (n.endsWith(k) && n.length > k.length) return [n.slice(0, -k.length), k];
  const h = Math.ceil(n.length / 2);
  return [n.slice(0, h), n.slice(h)];
}

/** Title case for sentences: "Gainline". */
export const brandName = () => BRAND.name.charAt(0) + BRAND.name.slice(1).toLowerCase();

/** The active theme: dev override ?theme=, else the player's menu theme, else the brand default. */
export function applyTheme(chosen?: Theme | null) {
  let t: Theme = chosen ?? BRAND.theme;
  try {
    const q = new URLSearchParams(location.search).get('theme') as Theme | null;
    if (q && THEMES.some((x) => x.id === q)) t = q;
  } catch {
    /* no location */
  }
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#07090c');
}
