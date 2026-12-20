import type { Match, TiebreakerContext, TiebreakerExplanation } from '../types';

/** Les partides amb resultat on hi participa aquesta inscripció. */
export function matchesOf(entryId: string, matches: Match[]): Match[] {
  return matches.filter(
    (m) =>
      m.participants.some((p) => p.entryId === entryId) &&
      m.participants.every((p) => p.rank !== null)
  );
}

/**
 * Els oponents d'una partida: tots els altres participants.
 *
 * Amb taules de més de dos n'hi ha diversos, i és precisament per això que
 * els desempats basats en oponents queden desactivats en aquestes fases
 * (docs/pla-rols.md §12.10) — aquesta funció existeix per als casos on sí
 * que són aplicables, i per a mètriques com l'spread.
 */
export function opponentsIn(match: Match, entryId: string) {
  return match.participants.filter((p) => p.entryId !== entryId);
}

/** Punts acumulats d'una inscripció, 0 si no en tenim. */
export function pointsOf(ctx: TiebreakerContext, entryId: string): number {
  return ctx.points.get(entryId) ?? 0;
}

/** Suma dels punts dels oponents de totes les partides jugades. */
export function opponentPoints(ctx: TiebreakerContext, entryId: string): number[] {
  return matchesOf(entryId, ctx.matches).flatMap((match) =>
    opponentsIn(match, entryId).map((opponent) => pointsOf(ctx, opponent.entryId))
  );
}

export function emptyValues(entryIds: string[]): Map<string, number> {
  return new Map(entryIds.map((id) => [id, 0]));
}

/** Resultat d'aquesta inscripció a la partida: «V», «E», «D» o «Bye». */
export function resultNote(match: Match, entryId: string): string {
  if (match.participants.length === 1) return 'Bye';
  const outcome = match.participants.find((p) => p.entryId === entryId)?.outcome;
  return outcome === 'win' ? 'V' : outcome === 'draw' ? 'E' : outcome === 'loss' ? 'D' : '';
}

/** El valor que surt d'un desglossament: suma o mitjana dels sumands comptats. */
export function valueOfExplanation(e: TiebreakerExplanation): number {
  const counted = e.terms.filter((t) => t.counted);
  const total = counted.reduce((s, t) => s + t.value, 0);
  return e.combine === 'avg' ? (counted.length > 0 ? total / counted.length : 0) : total;
}
