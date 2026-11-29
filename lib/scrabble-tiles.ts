/**
 * Distribució oficial de fitxes de l'Scrabble en català: 98 fitxes amb lletra
 * i 2 escarrassos (fitxes en blanc), 100 en total. K, W i Y no hi tenen fitxa.
 * Font: https://www.fiscrabble.cat/recursos/distribucio-fitxes/ (coincideix amb
 * el reglament de Mattel: «98 fitxes amb lletres i 2 fitxes en blanc»).
 */
export const BLANK = '?';

export const TILE_DISTRIBUTION: Record<string, number> = {
  A: 12, B: 2, C: 3, 'Ç': 1, D: 3, E: 13, F: 1, G: 2, H: 1, I: 8, J: 1,
  L: 4, 'L·L': 1, M: 3, N: 6, NY: 1, O: 5, P: 2, Q: 1, R: 8, S: 8, T: 5,
  U: 4, V: 1, X: 1, Z: 1,
  [BLANK]: 2,
};

export const TOTAL_TILES = Object.values(TILE_DISTRIBUTION).reduce((a, b) => a + b, 0);

export interface BoardCheck {
  /** El tauler transcrit (15×15, '' = casella buida, '?' = escarràs), si s'ha llegit per quadrícula. */
  grid?: string[][];
  /** Fitxes comptades per lletra (els escarrassos, a `?`). */
  counts: Record<string, number>;
  total: number;
  /** Fitxes que n'hi ha més de les que té el joc. */
  problems: { tile: string; counted: number; max: number }[];
  /** Fitxes del joc que no són al tauler (als faristols, a la bossa o sense llegir), amb quantes en falten. */
  missing: { tile: string; count: number }[];
  /** Lletres fora de la distribució (p. ex. K, W, Y) que Claude ha vist. */
  unknown: string[];
  /** Observació de Claude (fitxes il·legibles, tapades...). */
  note: string | null;
}

/**
 * Compara el recompte d'una foto del tauler amb la distribució oficial. Al
 * tauler només hi ha les fitxes jugades: n'hi pot haver menys que al joc, però
 * mai més d'una lletra del que en té.
 */
export function checkBoardCounts(raw: Record<string, unknown>, note: string | null): BoardCheck {
  const counts: Record<string, number> = {};
  const unknown: string[] = [];
  for (const [rawKey, value] of Object.entries(raw)) {
    const n = Math.max(0, Math.round(Number(value)));
    if (!Number.isFinite(n) || n === 0) continue;
    const key = normalitzaFitxa(rawKey);
    if (key in TILE_DISTRIBUTION) counts[key] = (counts[key] ?? 0) + n;
    else unknown.push(`${rawKey} (${n})`);
  }
  const problems = Object.entries(counts)
    .filter(([tile, counted]) => counted > TILE_DISTRIBUTION[tile])
    .map(([tile, counted]) => ({ tile, counted, max: TILE_DISTRIBUTION[tile] }));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total > TOTAL_TILES) problems.push({ tile: 'Total', counted: total, max: TOTAL_TILES });
  const missing = Object.entries(TILE_DISTRIBUTION)
    .map(([tile, max]) => ({ tile, count: max - (counts[tile] ?? 0) }))
    .filter((m) => m.count > 0);
  return { counts, total, problems, missing, unknown, note };
}

export const GRID_SIZE = 15;

/**
 * Caselles de premi del tauler oficial 15×15, fila per fila (de dalt a baix):
 * T = triple paraula (vermell), D = doble paraula (rosa), t = triple lletra
 * (blau fosc), d = doble lletra (blau clar), * = casella central (doble paraula).
 */
export const BOARD_PREMIUMS: string[] = [
  'T..d...T...d..T',
  '.D...t...t...D.',
  '..D...d.d...D..',
  'd..D...d...D..d',
  '....D.....D....',
  '.t...t...t...t.',
  '..d...d.d...d..',
  'T..d...*...d..T',
  '..d...d.d...d..',
  '.t...t...t...t.',
  '....D.....D....',
  'd..D...d...D..d',
  '..D...d.d...D..',
  '.D...t...t...D.',
  'T..d...T...d..T',
];

/** Ajusta el que torna Claude a una quadrícula 15×15 de fitxes normalitzades ('' = buida). */
export function normalitzaGrid(raw: unknown): string[][] {
  const files = Array.isArray(raw) ? raw : [];
  return Array.from({ length: GRID_SIZE }, (_, r) => {
    const fila = Array.isArray(files[r]) ? (files[r] as unknown[]) : [];
    return Array.from({ length: GRID_SIZE }, (_, c) => {
      const cel = fila[c];
      if (cel == null || cel === 'null' || String(cel).trim() === '' || cel === '.' || cel === '-') return '';
      return normalitzaFitxa(String(cel));
    });
  });
}

/** Recompte i comprovació a partir de la quadrícula: el recompte el fa el codi, no Claude. */
export function checkBoardGrid(grid: string[][], note: string | null): BoardCheck {
  const counts: Record<string, number> = {};
  for (const fila of grid) for (const cel of fila) if (cel) counts[cel] = (counts[cel] ?? 0) + 1;
  return { ...checkBoardCounts(counts, note), grid };
}

function normalitzaFitxa(key: string): string {
  const k = key.trim().toUpperCase().replace(/\./g, '·').replace(/^L[\s.·]?L$/, 'L·L');
  if (k === 'LL' || k === 'L.L' || k === 'L·L') return 'L·L';
  if (k === 'BLANK' || k === 'BLANC' || k === 'ESCARRÀS' || k === 'ESCARRAS' || k === '_') return BLANK;
  return k;
}
