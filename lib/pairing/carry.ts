import type { PhaseConfig } from '@/db/types';

/**
 * Fases de les quals una fase arrossega la classificació per aparellar.
 *
 * Suís i Suís FIDE: les que l'admin hagi triat. Rei del turó: la classificació
 * general heretada — totes les fases anteriors (per ordre) — més les que
 * l'admin hagi afegit; sense això, la primera ronda de la fase tindria tothom
 * empatat i s'aparellaria a l'atzar.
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
    const previous = allPhases.filter((p) => p.order < phase.order).map((p) => p.id);
    return [...new Set([...previous, ...(config.carryStandingsFromPhaseIds ?? [])])];
  }
  return [];
}
