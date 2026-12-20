/** Identificadors d'ancoratge: cada element destacat enllaça a la taula o llista d'on surt. */

const net = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '-');

/** Taula d'un desempat (o la fila d'un jugador dins la taula). */
export function ancoraDesempat(key: string, entryId?: string): string {
  return entryId ? `desempat-${net(key)}-${entryId}` : `desempat-${net(key)}`;
}

/** Seccions i files de les llistes d'Estadístiques (millors jugades, bingos). */
export const ANCORES = {
  millorsJugades: 'millors-jugades',
  bingosPartides: 'bingos-partides',
  bingosJugadors: 'bingos-jugadors',
  jugada: (i: number) => `jugada-${i}`,
  bingoPartida: (matchId: string) => `bingos-${matchId}`,
  bingoJugador: (entryId: string) => `bingos-jugador-${entryId}`,
  jugadors: 'jugador-per-jugador',
  // Fitxa del jugador
  bingos: 'bingos',
  jugades: (key: string) => `jugades-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
  partidesJugades: 'partides-jugades',
  partidesPendents: 'partides-pendents',
  jugador: (entryId: string) => `jugador-${entryId}`,
} as const;
