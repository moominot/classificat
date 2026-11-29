import type { PhaseConfig } from '@/db/types';

/**
 * Si una fase aparella amb la classificació heretada de les fases anteriors.
 * Sense opció guardada: Rei del turó, sí; Suís i Suís FIDE, només si tenien
 * alguna fase marcada (llistat antic).
 */
export function inheritsStandings(config: PhaseConfig): boolean {
  if (config.method === 'king_of_the_hill') return config.inheritStandings ?? true;
  if (config.method === 'swiss' || config.method === 'swiss_fide') {
    return config.inheritStandings ?? config.carryStandingsFromPhaseIds.length > 0;
  }
  return false;
}

/**
 * Fases de les quals una fase arrossega la classificació per aparellar: totes
 * les anteriors (per ordre) si hereta, o cap. Els campionats antics que
 * guardaven una llista de fases (sense l'opció nova) la conserven tal qual
 * fins que es torni a desar la fase.
 */
export function carryPhaseIdsFor(
  phase: { id: string; order: number; config: PhaseConfig },
  allPhases: { id: string; order: number }[]
): string[] {
  const config = phase.config;
  if (config.method !== 'swiss' && config.method !== 'swiss_fide' && config.method !== 'king_of_the_hill') return [];

  if (config.inheritStandings === undefined && config.method !== 'king_of_the_hill') {
    return config.carryStandingsFromPhaseIds ?? [];
  }
  if (!inheritsStandings(config)) return [];
  return allPhases.filter((p) => p.order < phase.order).map((p) => p.id);
}
