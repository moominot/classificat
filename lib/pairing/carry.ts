import type { PhaseConfig } from '@/db/types';

/**
 * Fases de les quals una fase arrossega la classificació per aparellar.
 *
 * Suís i Suís FIDE: les que l'admin hagi triat. Rei del turó: les triades i,
 * si no n'hi ha cap, la fase immediatament anterior (per ordre) — el rei del
 * turó s'aparella sempre segons la classificació heretada; sense això, la
 * primera ronda de la fase tindria tothom empatat i s'aparellaria a l'atzar.
 */
export function carryPhaseIdsFor(
  phase: { id: string; order: number; config: PhaseConfig },
  allPhases: { id: string; order: number }[]
): string[] {
  const config = phase.config;
  if (config.method === 'swiss' || config.method === 'swiss_fide') {
    return config.carryStandingsFromPhaseIds ?? [];
  }
  if (config.method === 'king_of_the_hill') {
    const chosen = config.carryStandingsFromPhaseIds ?? [];
    if (chosen.length > 0) return chosen;
    const previous = allPhases
      .filter((p) => p.order < phase.order)
      .sort((a, b) => b.order - a.order)[0];
    return previous ? [previous.id] : [];
  }
  return [];
}
