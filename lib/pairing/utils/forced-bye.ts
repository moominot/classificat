import type { PairingContext, PairingEngineResult, PreviousMatch } from '../types';
import { countByes } from './rematch';

/**
 * Bye triat a mà: el jugador es treu del sorteig, la resta (ara en nombre
 * parell) s'aparella amb el mètode de la fase i el bye s'afegeix al final.
 * Si no es pot respectar, s'aparella com sempre i s'avisa.
 */
export function withForcedBye(
  ctx: PairingContext,
  run: (ctx: PairingContext) => PairingEngineResult
): PairingEngineResult {
  const forced = ctx.forcedByeEntryId;
  if (!forced) return run(ctx);

  const { method, participantsPerMatch } = ctx.phase;
  const active = ctx.entrants.filter((e) => e.isActive);
  const skip = (message: string): PairingEngineResult => {
    const result = run(ctx);
    result.warnings.push({ type: 'bye_reassigned', message, affectedEntryIds: [forced] });
    return result;
  };

  if (method === 'manual' || method === 'round_robin') {
    return skip('Aquest mètode no admet triar el bye: s\'ha ignorat.');
  }
  if (participantsPerMatch !== 2 || active.length % 2 !== 1) {
    return skip('Només es pot triar el bye amb taules d\'1 contra 1 i un nombre senar de jugadors: s\'ha ignorat.');
  }
  const chosen = active.find((e) => e.id === forced);
  if (!chosen) return skip('El jugador triat per al bye no participa en aquesta ronda: s\'ha ignorat.');

  const result = run({ ...ctx, entrants: ctx.entrants.filter((e) => e.id !== forced) });
  result.matches.push({ tableNumber: -1, entryIds: [forced] });
  const previous = countByes(forced, ctx.previousMatches);
  if (previous > 0) {
    result.warnings.push({
      type: 'bye_reassigned',
      message: `${chosen.displayName} ja havia tingut ${previous} bye${previous !== 1 ? 's' : ''}.`,
      affectedEntryIds: [forced],
    });
  }
  return result;
}

/** Partides de veritat jugades (amb més d'un participant i resultat) per una inscripció. */
export function gamesPlayed(entryId: string, previousMatches: PreviousMatch[]): number {
  return previousMatches.filter((m) => {
    if (m.entryIds.length < 2) return false;
    const i = m.entryIds.indexOf(entryId);
    return i >= 0 && m.ranks[i] !== null && m.ranks[i] !== undefined;
  }).length;
}

/**
 * Bye triat a mà o bé automàtic **evitant qui encara no ha jugat cap partida**.
 *
 * Primer s'aparella com sempre. Si l'únic bye cau a algú sense cap partida
 * jugada i hi ha jugadors que sí que han jugat, el bye passa al que menys byes
 * ha tingut (a igualtat, el pitjor classificat) i s'aparella de nou. Si ningú
 * ha jugat encara (primera ronda) no s'aplica. Si el director ha triat el bye,
 * mana la seva decisió.
 */
export function withByeRules(
  ctx: PairingContext,
  run: (ctx: PairingContext) => PairingEngineResult
): PairingEngineResult {
  const base = withForcedBye(ctx, run);
  if (!ctx.avoidByeWithoutGames || ctx.forcedByeEntryId) return base;

  const { method, participantsPerMatch } = ctx.phase;
  const active = ctx.entrants.filter((e) => e.isActive);
  if (method === 'manual' || method === 'round_robin') return base;
  if (participantsPerMatch !== 2 || active.length % 2 !== 1) return base;

  const byes = base.matches.filter((m) => m.entryIds.length === 1);
  if (byes.length !== 1) return base;
  const byeId = byes[0].entryIds[0];
  const games = (id: string) => gamesPlayed(id, ctx.previousMatches);
  if (games(byeId) > 0) return base;

  const candidats = active.filter((e) => e.id !== byeId && games(e.id) > 0);
  if (candidats.length === 0) return base; // ningú ha jugat encara: no aplicable

  const rank = new Map(ctx.standings.map((s) => [s.entryId, s.rank]));
  candidats.sort(
    (a, b) =>
      countByes(a.id, ctx.previousMatches) - countByes(b.id, ctx.previousMatches) ||
      (rank.get(b.id) ?? 9999) - (rank.get(a.id) ?? 9999) ||
      a.displayName.localeCompare(b.displayName, 'ca')
  );
  const alternatiu = candidats[0];

  const result = withForcedBye({ ...ctx, forcedByeEntryId: alternatiu.id }, run);
  const original = active.find((e) => e.id === byeId);
  result.warnings.push({
    type: 'bye_reassigned',
    message: `${original?.displayName ?? 'Un jugador'} encara no ha jugat cap partida: el bye passa a ${alternatiu.displayName}.`,
    affectedEntryIds: [byeId, alternatiu.id],
  });
  return result;
}
