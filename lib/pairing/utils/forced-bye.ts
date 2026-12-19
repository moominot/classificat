import type { PairingContext, PairingEngineResult } from '../types';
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
